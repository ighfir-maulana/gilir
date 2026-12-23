-- Batasan piket per orang (CR-13).
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);
delete from public.chore_duties;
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
insert into public.chore_places (kind, name, people) values ('weekly', 'Area A', 2), ('weekly', 'Area B', 2), ('bathroom', 'KM 1', 1);
create function pg_temp.sid(p_n int) returns uuid language sql as $$
  select id from public.students where nickname = 'Santri ' || lpad(p_n::text, 2, '0');
$$;
create function pg_temp.pid(p_name text) returns uuid language sql as $$
  select id from public.chore_places where name = p_name;
$$;
create function pg_temp.seen(p_n int) returns timestamptz language sql as $$
  select updated_at from public.chore_limits where student_id = pg_temp.sid(p_n);
$$;
create function pg_temp.slot(p_place text, p_n int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('place_id', pg_temp.pid(p_place), 'student_id', pg_temp.sid(p_n)));
$$;
create function pg_temp.save(p_kind text, p_in int, p_slots jsonb) returns void language sql as $$
  select public.save_chore_drafts(p_kind::public.chore_kind, jsonb_build_array(jsonb_build_object('starts_on', public.today_wib() + p_in,
    'base_revision', null, 'seed', 1, 'algorithm_version', 'test', 'slots', p_slots)));
$$;
create function pg_temp.rid(p_in int) returns uuid language sql as $$
  select id from public.chore_rounds where kind = 'weekly' and starts_on = public.today_wib() + p_in;
$$;
create function pg_temp.rev(p_in int) returns uuid language sql as $$
  select revision from public.chore_rounds where id = pg_temp.rid(p_in);
$$;

-- Siapa yang boleh
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$select public.save_chore_limits(pg_temp.sid(1), '{weekly}', '{}', null)$$, '42501', null, 'sie lain ditolak');
select pg_temp.login('55555555-5555-5555-5555-555555555555');
select throws_ok($$select public.save_chore_limits(pg_temp.sid(1), '{weekly}', '{}', null)$$, '42501', null, 'operator ditolak');
select pg_temp.admin();
select throws_ok($$insert into public.chore_limits (student_id, skip_kinds) values (pg_temp.sid(1), '{weekly}')$$, '42501', null, 'tabel tidak bisa ditulis langsung');
select lives_ok($$select pg_temp.save('weekly', 3, pg_temp.slot('Area A', 1) || pg_temp.slot('Area A', 2) || pg_temp.slot('Area B', 3))$$, 'rancangan sebelum ada batasan');

-- Mengatur
select lives_ok($$select public.save_chore_limits(pg_temp.sid(1), '{weekly,weekly}', '{}', null)$$, 'pengawas tidak ikut mingguan');
select lives_ok($$select public.save_chore_limits(pg_temp.sid(2), '{}', array[pg_temp.pid('Area B')], null)$$, 'area yang tidak boleh');
select is((select skip_kinds from public.chore_limits where student_id = pg_temp.sid(1)), '{weekly}'::public.chore_kind[], 'pilihan ganda disatukan');
select throws_ok($$select public.save_chore_limits(pg_temp.sid(1), '{tank}', '{}', null)$$, 'PT409', null, 'layar usang ditolak');
select throws_like($$select public.save_chore_limits(pg_temp.sid(4), '{}', array[pg_temp.pid('KM 1')], null)$$, '%Daftar area%', 'hanya area mingguan');

-- Berlaku di jadwal
select throws_like($$select public.publish_chore_rounds(array[pg_temp.rid(3)], array[pg_temp.rev(3)])$$, '%Tidak ikut%Santri 01%', 'rancangan lama tidak bisa disahkan');
select throws_like($$select pg_temp.save('weekly', 10, pg_temp.slot('Area A', 1))$$, '%Santri 01%', 'pengawas tidak bisa dijadwalkan');
select throws_like($$select pg_temp.save('weekly', 10, pg_temp.slot('Area B', 2))$$, '%Santri 02%', 'area terlarang ditolak');
select lives_ok($$select pg_temp.save('bathroom', 10, pg_temp.slot('KM 1', 1))$$, 'piket lain tetap ikut');
select lives_ok($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slot('Area A', 2) || pg_temp.slot('Area B', 3), null, pg_temp.rev(3))$$, 'disesuaikan');
select throws_like($$select public.revise_chore_round(pg_temp.rid(3), pg_temp.slot('Area B', 2) || pg_temp.slot('Area A', 3), null, pg_temp.rev(3))$$, '%Santri 02%', 'pindah ke area terlarang ditolak');
select lives_ok($$select public.publish_chore_rounds(array[pg_temp.rid(3)], array[pg_temp.rev(3)])$$, 'disahkan setelah disesuaikan');
select lives_ok($$select public.record_past_chore('weekly', public.today_wib() - 7, pg_temp.slot('Area B', 1))$$, 'yang sudah terjadi tetap bisa dicatat');

-- Mencabut
select lives_ok($$select public.save_chore_limits(pg_temp.sid(1), '{}', '{}', pg_temp.seen(1))$$, 'batasan dicabut');
select is((select count(*) from public.chore_limits), 1::bigint, 'barisnya hilang');
select is((select array_agg(action order by id) from public.audit_log where table_name = 'chore_limits'), array['INSERT', 'INSERT', 'DELETE'], 'perubahan tercatat');
select pg_temp.login('55555555-5555-5555-5555-555555555555');
select is((select count(*) from public.chore_limits), 1::bigint, 'operator membacanya untuk menyusun jadwal');
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*) from public.chore_limits) + (select count(*) from public.audit_log where table_name = 'chore_limits'), 0::bigint, 'sie lain tidak melihatnya');

reset role;
update public.students set status = 'alumni', left_on = public.today_wib() where nickname = 'Santri 02';
select lives_ok($$select public.apply_retention_policy()$$, 'retensi berjalan');
select is((select count(*) from public.chore_limits), 0::bigint, 'dihapus setelah keluar');

select * from finish();
rollback;
