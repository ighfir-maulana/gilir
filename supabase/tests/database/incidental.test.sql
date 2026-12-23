-- Piket sesuai keadaan: tandon dan rosok.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);
delete from public.chore_rounds;
delete from public.chore_places;

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
insert into auth.users (id, email) values ('55555555-5555-5555-5555-555555555555', 'petugas@gilir.test');
insert into public.staff (user_id, full_name, role, section)
values ('55555555-5555-5555-5555-555555555555', 'Petugas', 'operator', 'cleaning');
create function pg_temp.sid(p_n int) returns uuid language sql as $$
  select id from public.students where nickname = 'Santri ' || lpad(p_n::text, 2, '0');
$$;
create function pg_temp.slots(p_place text, variadic p_people int[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('place_name', p_place, 'student_id', pg_temp.sid(n)) order by i)
  from unnest(p_people) with ordinality u (n, i);
$$;
-- Rosok tidak memakai tempat.
create function pg_temp.people(variadic p_people int[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('student_id', pg_temp.sid(n))) from unnest(p_people) n;
$$;
create function pg_temp.draft(p_in int, p_slots jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('starts_on', public.today_wib() + p_in, 'base_revision', null,
    'seed', 1, 'algorithm_version', 'test', 'slots', p_slots));
$$;
create function pg_temp.rid(p_kind text, p_in int) returns uuid language sql as $$
  select id from public.chore_rounds where kind = p_kind::public.chore_kind and starts_on = public.today_wib() + p_in;
$$;
create function pg_temp.rev(p_kind text, p_in int) returns uuid language sql as $$
  select revision from public.chore_rounds where id = pg_temp.rid(p_kind, p_in);
$$;
create function pg_temp.publish(p_kind text, p_in int) returns void language sql as $$
  select public.publish_chore_rounds(array[pg_temp.rid(p_kind, p_in)], array[pg_temp.rev(p_kind, p_in)]);
$$;

select pg_temp.login('55555555-5555-5555-5555-555555555555');
select lives_ok($$select public.save_chore_drafts('tank', pg_temp.draft(1, pg_temp.slots('Tandon Atas', 1, 2, 3)))$$, 'operator membuat piket dengan tempat baru');
select is((select string_agg(kind || ':' || name, ' ') from public.chore_places), 'tank:Tandon Atas', 'tempatnya didaftarkan sekali');
select lives_ok($$select public.save_chore_drafts('tank', pg_temp.draft(8, pg_temp.slots(' tandon atas ', 4) || pg_temp.slots('Tandon Bawah', 5, 6)))$$, 'dua tempat di satu tanggal');
select is((select count(*) from public.chore_places), 2::bigint, 'nama yang sama tidak menjadi tempat ganda');
select throws_like($$select public.save_chore_drafts('tank', pg_temp.draft(15, pg_temp.slots('  ', 4)))$$, '%Daftar tempat%', 'nama kosong ditolak');
select throws_like($$select public.save_chore_drafts('weekly', pg_temp.draft(15, pg_temp.slots('Area Baru', 4)))$$, '%Daftar tempat%', 'area mingguan tidak bisa dibuat lewat nama');
select is((select due_on = starts_on from public.chore_rounds where id = pg_temp.rid('tank', 1)), true, 'selesai di hari yang sama');
select lives_ok($$select pg_temp.publish('tank', 1)$$, 'disahkan');

-- CR-04
select lives_ok($$select public.save_chore_drafts('scrap', pg_temp.draft(2, pg_temp.people(1, 7)))$$, 'piket lain di hari berbeda boleh');
select throws_like($$select public.save_chore_drafts('scrap', pg_temp.draft(1, pg_temp.people(1, 8)))$$, '%piket lain%Santri 01%', 'dua piket bergiliran di hari yang sama ditolak');
select lives_ok($$select public.save_chore_drafts('scrap', pg_temp.draft(1, pg_temp.people(8, 9)))$$, 'orang lain boleh');
select is((select count(*) from public.chore_assignments where round_id = pg_temp.rid('scrap', 1) and place_id is null), 2::bigint, 'rosok tersimpan tanpa tempat');
select throws_like($$select public.revise_chore_round(pg_temp.rid('tank', 8), pg_temp.slots('Tandon Baru', 4), null, pg_temp.rev('tank', 8))$$, '%Daftar tempat%', 'perubahan memakai tempat yang terdaftar');
select throws_like($$select public.revise_chore_round(pg_temp.rid('scrap', 1), pg_temp.people(2, 9), null, pg_temp.rev('scrap', 1))$$,
  '%piket lain%Santri 02%', 'penggantinya juga diperiksa');
select lives_ok($$select public.revise_chore_round(pg_temp.rid('scrap', 1), pg_temp.people(10, 9), null, pg_temp.rev('scrap', 1))$$, 'diganti orang lain');

select throws_ok($$select public.record_past_chore('tank', public.today_wib() - 3, pg_temp.slots('Tandon Atas', 9))$$, '42501', null, 'operator tidak mencatat yang lalu');
select pg_temp.login('44444444-4444-4444-4444-444444444444');
select lives_ok($$select public.record_past_chore('tank', public.today_wib() - 3, pg_temp.slots('Tandon Lama', 9, 10))$$, 'admin mencatat yang lalu dengan tempat baru');
select lives_ok($$insert into public.chore_places (kind, name, people, is_scrap) values ('weekly', 'Area rosok', 5, true)$$, 'area mingguan bisa ditandai rosok');
select throws_ok($$insert into public.chore_places (kind, name, is_scrap) values ('tank', 'X', true)$$, '23514', null, 'hanya area mingguan yang ditandai rosok');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$select public.save_chore_drafts('tank', '[]')$$, '42501', null, 'sie lain ditolak');
select is((select count(*) from public.chore_rounds), 0::bigint, 'sie lain tidak melihat jadwalnya');

reset role;
select * from finish();
rollback;
