-- Piket kebersihan: izin, aturan keras, penggantian, dan catatan perubahan.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);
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
create function pg_temp.sid(p_n int) returns uuid language sql as $$
  select id from public.students where nickname = 'Santri ' || lpad(p_n::text, 2, '0');
$$;
create function pg_temp.pid(p_name text) returns uuid language sql as $$
  select id from public.chore_places where name = p_name;
$$;
-- Tempat 1..3 diisi Santri p_from, p_from+1, p_from+2.
create function pg_temp.slots(p_from int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('place_id', pg_temp.pid('Tempat ' || n), 'student_id', pg_temp.sid(p_from + n - 1)))
  from generate_series(1, 3) n;
$$;
create function pg_temp.draft(p_in int, p_slots jsonb, p_base uuid default null) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('starts_on', public.today_wib() + p_in, 'base_revision', p_base,
    'seed', 1, 'algorithm_version', 'test', 'slots', p_slots));
$$;
create function pg_temp.rid(p_in int) returns uuid language sql as $$
  select id from public.chore_rounds where starts_on = public.today_wib() + p_in;
$$;
create function pg_temp.rev(p_in int) returns uuid language sql as $$
  select revision from public.chore_rounds where starts_on = public.today_wib() + p_in;
$$;
create function pg_temp.who(p_in int) returns text language sql as $$
  select string_agg(right(s.nickname, 2), ' ' order by p.name)
  from public.chore_assignments a join public.students s on s.id = a.student_id join public.chore_places p on p.id = a.place_id
  where a.round_id = pg_temp.rid(p_in);
$$;

-- --------------------------------------------------------------------------- tempat dan pengaturan
select pg_temp.operator();
select throws_ok($$insert into public.chore_places (kind, name) values ('bathroom', 'X')$$, '42501', null, 'operator tidak menambah tempat');
select pg_temp.admin();
select lives_ok($$insert into public.chore_places (kind, name) values ('bathroom', 'Tempat 1'), ('bathroom', 'Tempat 2'), ('bathroom', 'Tempat 3')$$, 'admin menambah tempat');
select throws_ok($$insert into public.chore_places (kind, name) values ('bathroom', ' tempat 1')$$, '23505', null, 'nama tempat aktif tidak ganda');
select lives_ok($$update public.chore_settings set start_weekday = 2, due_days = 2, due_time = '03:00'$$, 'admin mengatur hari dan batas waktu');
select throws_ok($$delete from public.chore_places$$, '42501', null, 'tempat tidak bisa dihapus, hanya dinonaktifkan');

-- --------------------------------------------------------------------------- rancangan
select pg_temp.operator();
select lives_ok($$select public.save_chore_drafts('bathroom', pg_temp.draft(3, pg_temp.slots(1)))$$, 'operator membuat rancangan');
select is((select due_on - starts_on || ' ' || due_time from public.chore_rounds), '2 03:00:00', 'batas waktu mengikuti pengaturan');
select throws_ok($$select public.save_chore_drafts('bathroom', pg_temp.draft(3, pg_temp.slots(4)))$$, 'PT409', null, 'rancangan tidak tertimpa tanpa sengaja');
select throws_like($$select public.save_chore_drafts('bathroom', pg_temp.draft(-1, pg_temp.slots(4)))$$, '%sudah lewat%', 'tanggal lampau ditolak');
select throws_like($$select public.save_chore_drafts('bathroom', pg_temp.draft(10, '[]'))$$, '%Belum ada yang dibagi%', 'jadwal kosong ditolak');
select throws_like($$select public.save_chore_drafts('bathroom', pg_temp.draft(10, pg_temp.slots(4) || jsonb_build_array(jsonb_build_object('place_id', pg_temp.pid('Tempat 1'), 'student_id', pg_temp.sid(9)))))$$,
  '%satu tempat%', 'tempat ganda ditolak');
select throws_like($$select public.save_chore_drafts('bathroom', pg_temp.draft(10, jsonb_build_array(jsonb_build_object('place_id', gen_random_uuid(), 'student_id', pg_temp.sid(9)))))$$,
  '%Daftar tempat%', 'tempat tak dikenal ditolak');
select throws_ok($$insert into public.chore_rounds (kind, starts_on, due_on, due_time, algorithm_version) values ('bathroom', current_date, current_date, '03:00', 'x')$$,
  '42501', null, 'tabel jadwal tidak bisa ditulis langsung');

-- --------------------------------------------------------------------------- izin
insert into public.unavailabilities (student_id, kind, starts_on, ends_on)
values (pg_temp.sid(2), 'sakit', public.today_wib() + 5, public.today_wib() + 5);
select throws_like($$select public.publish_chore_rounds(array[pg_temp.rid(3)], array[pg_temp.rev(3)])$$, '%Santri 02%', 'izin sampai hari batas waktu mencegah pengesahan');
select throws_like($$select public.save_chore_drafts('bathroom', pg_temp.draft(3, pg_temp.slots(1), pg_temp.rev(3)))$$, '%Santri 02%', 'yang izin tidak bisa dijadwalkan');

-- --------------------------------------------------------------------------- mengganti
select throws_like($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 1'), pg_temp.sid(1), '', pg_temp.rev(3))$$, '%yang lain%', 'mengganti dengan orang yang sama ditolak');
select lives_ok($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 2'), pg_temp.sid(7), '', pg_temp.rev(3))$$, 'rancangan diganti tanpa alasan');
select is(pg_temp.who(3), '01 07 03', 'orangnya berganti');
select lives_ok($$select public.publish_chore_rounds(array[pg_temp.rid(3)], array[pg_temp.rev(3)])$$, 'setelah diganti bisa disahkan');
select throws_like($$select public.save_chore_drafts('bathroom', pg_temp.draft(3, pg_temp.slots(4), pg_temp.rev(3)))$$, '%sudah disahkan%', 'jadwal sah tidak tertimpa');
select throws_ok($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 1'), pg_temp.sid(8), '', pg_temp.rev(3))$$, '22023', null, 'jadwal sah diganti wajib beralasan');
select throws_like($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 1'), pg_temp.sid(2), 'Berhalangan', pg_temp.rev(3))$$, '%Santri 02%', 'pengganti yang izin ditolak');
select throws_ok($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 1'), pg_temp.sid(8), 'Berhalangan', gen_random_uuid())$$, 'PT409', null, 'layar usang ditolak');
select lives_ok($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 1'), pg_temp.sid(3), 'Tukar', pg_temp.rev(3))$$, 'dua orang bertukar tempat');
select is(pg_temp.who(3), '03 07 01', 'keduanya bertukar');

-- CR-03: yang berhalangan bertukar giliran dengan orang di jadwal berikutnya.
select public.save_chore_drafts('bathroom', pg_temp.draft(10, pg_temp.slots(11)));
select throws_like($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 2'), pg_temp.sid(20), 'Berhalangan', pg_temp.rev(3), pg_temp.rid(10), pg_temp.rev(10))$$,
  '%tidak terjadwal%', 'pengganti harus ada di jadwal berikutnya');
select throws_like($$select public.replace_in_chore(pg_temp.rid(10), pg_temp.pid('Tempat 1'), pg_temp.sid(7), 'Berhalangan', pg_temp.rev(10), pg_temp.rid(3), pg_temp.rev(3))$$,
  '%jadwal berikutnya%', 'giliran tidak bisa ditukar ke jadwal sebelumnya');
select lives_ok($$select public.replace_in_chore(pg_temp.rid(3), pg_temp.pid('Tempat 2'), pg_temp.sid(12), 'Berhalangan', pg_temp.rev(3), pg_temp.rid(10), pg_temp.rev(10))$$,
  'giliran ditukar');
select is(pg_temp.who(3), '03 12 01', 'pengganti maju ke jadwal ini');
select is(pg_temp.who(10), '11 07 13', 'yang berhalangan mengisi jadwal berikutnya');

-- --------------------------------------------------------------------------- piket lampau
select throws_ok($$select public.record_past_chore('bathroom', public.today_wib() - 7, pg_temp.slots(10))$$, '42501', null, 'operator tidak mencatat piket lampau');
select throws_ok($$select public.delete_chore_round(pg_temp.rid(3), 'Salah', pg_temp.rev(3))$$, '42501', null, 'operator tidak menghapus jadwal sah');
select pg_temp.admin();
select lives_ok($$select public.record_past_chore('bathroom', public.today_wib() - 7, pg_temp.slots(10) - 2)$$, 'admin mencatat piket lampau, boleh sebagian');
select throws_like($$select public.record_past_chore('bathroom', public.today_wib(), pg_temp.slots(10))$$, '%sudah lewat%', 'hari ini bukan piket lampau');
select throws_like($$select public.record_past_chore('bathroom', public.today_wib() - 7, pg_temp.slots(10))$$, '%sudah punya jadwal%', 'tanggal yang sama tidak dicatat dua kali');
select pg_temp.operator();
select throws_ok($$select public.replace_in_chore(pg_temp.rid(-7), pg_temp.pid('Tempat 1'), pg_temp.sid(20), 'Salah catat', pg_temp.rev(-7))$$, '42501', null, 'operator tidak mengoreksi yang lewat');
select pg_temp.admin();
select lives_ok($$select public.replace_in_chore(pg_temp.rid(-7), pg_temp.pid('Tempat 1'), pg_temp.sid(20), 'Salah catat', pg_temp.rev(-7))$$, 'admin mengoreksi yang lewat');
select throws_ok($$select public.delete_chore_round(pg_temp.rid(-7), ' ', pg_temp.rev(-7))$$, '22023', null, 'menghapus wajib beralasan');
select lives_ok($$select public.delete_chore_round(pg_temp.rid(-7), 'Salah tanggal', pg_temp.rev(-7))$$, 'admin menghapus catatan');
select is((select string_agg(action, ' ' order by id) from public.audit_log where table_name = 'chore_rounds'),
  'PUBLISH REPLACE REPLACE RECORD CORRECT DELETE', 'semua perubahan jadwal sah tercatat');

-- --------------------------------------------------------------------------- sie lain
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*) from public.chore_rounds) + (select count(*) from public.chore_assignments)
  + (select count(*) from public.chore_places) + (select count(*) from public.chore_settings)
  + (select count(*) from public.audit_log where table_name like 'chore%'), 0::bigint, 'sie ketertiban tidak melihat apa pun');
select throws_ok($$select public.save_chore_drafts('bathroom', '[]')$$, '42501', null, 'sie ketertiban tidak bisa membuat jadwal kebersihan');

reset role;
select * from finish();
rollback;
