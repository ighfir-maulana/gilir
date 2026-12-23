-- Bersih-bersih mingguan: area, PJ, penyesuaian, dan hak akses.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);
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
create function pg_temp.admin() returns void language sql as $$ select pg_temp.login('44444444-4444-4444-4444-444444444444') $$;
create function pg_temp.operator() returns void language sql as $$ select pg_temp.login('55555555-5555-5555-5555-555555555555') $$;
-- "A:1*,2 B:3*" = Santri 01 (PJ) dan 02 di Area A, Santri 03 (PJ) di Area B.
create function pg_temp.slots(p_text text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('place_id', p.id, 'student_id', s.id, 'is_lead', person like '%*'))
  from regexp_split_to_table(p_text, ' ') part,
    regexp_split_to_table(split_part(part, ':', 2), ',') person,
    public.chore_places p, public.students s
  where p.name = 'Area ' || split_part(part, ':', 1)
    and s.nickname = 'Santri ' || lpad(rtrim(person, '*'), 2, '0');
$$;
create function pg_temp.draft(p_in int, p_slots jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('starts_on', public.today_wib() + p_in, 'base_revision', null,
    'seed', 1, 'algorithm_version', 'test', 'slots', p_slots));
$$;
create function pg_temp.rid(p_in int) returns uuid language sql as $$
  select id from public.chore_rounds where kind = 'weekly' and starts_on = public.today_wib() + p_in;
$$;
create function pg_temp.rev(p_in int) returns uuid language sql as $$
  select revision from public.chore_rounds where kind = 'weekly' and starts_on = public.today_wib() + p_in;
$$;
create function pg_temp.who(p_in int) returns text language sql as $$
  select string_agg(right(p.name, 1) || right(s.nickname, 2) || case when a.is_lead then '*' else '' end, ' ' order by p.name, a.is_lead desc, s.nickname)
  from public.chore_assignments a join public.students s on s.id = a.student_id join public.chore_places p on p.id = a.place_id
  where a.round_id = pg_temp.rid(p_in);
$$;

select pg_temp.operator();
select throws_ok($$insert into public.chore_places (kind, name, people) values ('weekly', 'X', 3)$$, '42501', null, 'operator tidak menambah area');
select pg_temp.admin();
select lives_ok($$insert into public.chore_places (kind, name, people, note) values ('weekly', 'Area A', 2, 'Bawa ember'), ('weekly', 'Area B', 1, null), ('weekly', 'Area C', 1, null)$$, 'admin menambah area');
select throws_ok($$insert into public.chore_places (kind, name, people) values ('bathroom', 'KM', 2)$$, '23514', null, 'kuras tetap satu orang per tempat');
select throws_ok($$update public.chore_places set people = 0$$, '23514', null, 'area minimal satu orang');

select pg_temp.operator();
select throws_like($$select public.save_chore_drafts('weekly', pg_temp.draft(3, pg_temp.slots('A:1,2 B:3*')))$$, '%satu PJ%', 'area tanpa PJ ditolak');
select throws_like($$select public.save_chore_drafts('weekly', pg_temp.draft(3, pg_temp.slots('A:1*,2* B:3*')))$$, '%satu PJ%', 'dua PJ di satu area ditolak');
select throws_like($$select public.save_chore_drafts('weekly', pg_temp.draft(3, pg_temp.slots('A:1*,2 B:2*')))$$, '%satu tempat%', 'satu orang di dua area ditolak');
select lives_ok($$select public.save_chore_drafts('weekly', pg_temp.draft(3, pg_temp.slots('A:1*,2 B:3*')))$$, 'rancangan beberapa orang per area');
select is(pg_temp.who(3), 'A01* A02 B03*', 'PJ tersimpan');
select is((select due_on = starts_on from public.chore_rounds where id = pg_temp.rid(3)), true, 'selesai di hari yang sama');
select lives_ok($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slots('A:2*,1 B:3*'), null, pg_temp.rev(3))$$, 'rancangan diubah tanpa alasan');
select lives_ok($$select public.publish_chore_rounds(array[pg_temp.rid(3)], array[pg_temp.rev(3)])$$, 'disahkan');

insert into public.unavailabilities (student_id, kind, starts_on)
select id, 'sakit', public.today_wib() from public.students where nickname in ('Santri 03', 'Santri 09');
select throws_ok($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slots('A:2*,1 B:4*'), '', pg_temp.rev(3))$$, '22023', null, 'jadwal sah wajib beralasan');
select throws_ok($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slots('A:2*,1 B:4*'), 'Berhalangan', gen_random_uuid())$$, 'PT409', null, 'layar usang ditolak');
select throws_like($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slots('A:2*,1 B:3*,9'), 'Tambahan', pg_temp.rev(3))$$, '%Santri 09%', 'yang izin tidak bisa dimasukkan');
select lives_ok($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slots('A:1*,2 B:3*'), 'Ganti PJ', pg_temp.rev(3))$$, 'yang sudah tercantum tidak menghalangi perbaikan lain');
select lives_ok($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slots('A:1* B:2*,4'), 'Berhalangan', pg_temp.rev(3))$$, 'disesuaikan');
select is(pg_temp.who(3), 'A01* B02* B04', 'susunan baru tersimpan');
select throws_ok($$select public.replace_in_chore(pg_temp.rid(3), (select id from public.chore_places where name = 'Area A'), (select id from public.students where nickname = 'Santri 05'), 'Tukar', pg_temp.rev(3))$$,
  '22023', null, 'penggantian kuras tidak berlaku untuk mingguan');

select pg_temp.admin();
update public.chore_places set is_active = false where name = 'Area B';
select throws_like($$select public.save_chore_drafts('weekly', pg_temp.draft(10, pg_temp.slots('A:1* B:2*')))$$, '%Daftar tempat%', 'area nonaktif tidak dipakai di jadwal baru');
select lives_ok($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slots('A:4* B:2*,1'), 'Tukar', pg_temp.rev(3))$$, 'jadwal lama dengan area nonaktif tetap bisa diubah');
select lives_ok($$select public.record_past_chore('weekly', public.today_wib() - 7, pg_temp.slots('A:1*,3 C:2*'))$$, 'piket lampau dicatat');
select pg_temp.operator();
select throws_ok($$select public.revise_chore_round(pg_temp.rid(-7), pg_temp.slots('A:1* C:2*'), 'Salah catat', pg_temp.rev(-7))$$, '42501', null, 'operator tidak mengoreksi yang lewat');
select pg_temp.admin();
select lives_ok($$select public.revise_chore_round(pg_temp.rid(-7), pg_temp.slots('A:1* C:2*'), 'Salah catat', pg_temp.rev(-7))$$, 'admin mengoreksi');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$select public.revise_chore_round(gen_random_uuid(), '[]', 'Coba', gen_random_uuid())$$, '42501', null, 'sie lain ditolak');

reset role;
select * from finish();
rollback;
