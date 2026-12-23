-- Catatan piket kebersihan per orang.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);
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
insert into public.chore_places (kind, name, sort_order) values
  ('bathroom', 'KM 1', 1), ('bathroom', 'KM 2', 2), ('weekly', 'Area 1', 1), ('weekly', 'Area 2', 2);
create function pg_temp.sid(p_n int) returns uuid language sql as $$
  select id from public.students where nickname = 'Santri ' || lpad(p_n::text, 2, '0');
$$;
create function pg_temp.pid(p_name text) returns uuid language sql as $$
  select id from public.chore_places where name = p_name;
$$;
create function pg_temp.add(p_kind text, p_n int, p_ago int, p_place text default null)
returns void language sql as $$
  select public.save_chore_duty(null, p_kind::public.chore_kind, pg_temp.sid(p_n), public.today_wib() - p_ago,
    pg_temp.pid(p_place), null, null, null);
$$;
create function pg_temp.duty(p_n int) returns public.chore_duties language sql as $$
  select d from public.chore_duties d where student_id = pg_temp.sid(p_n);
$$;

-- Siapa yang boleh
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$select pg_temp.add('bathroom', 1, 7)$$, '42501', null, 'sie lain ditolak');
select pg_temp.login('55555555-5555-5555-5555-555555555555');
select throws_ok($$select pg_temp.add('bathroom', 1, 7)$$, '42501', null, 'operator ditolak');
select pg_temp.login('44444444-4444-4444-4444-444444444444');
select throws_ok($$insert into public.chore_duties (kind, student_id, done_on) values ('tank', pg_temp.sid(1), '2026-01-01')$$,
  '42501', null, 'tabel tidak bisa ditulis langsung');

-- Tambah
select lives_ok($$select pg_temp.add('bathroom', 1, 7, 'KM 1')$$, 'admin mencatat kuras');
select lives_ok($$select pg_temp.add('bathroom', 2, 7)$$, 'tempat boleh tidak diingat');
select throws_like($$select pg_temp.add('bathroom', 1, 7, 'KM 2')$$, '%sudah tercatat%', 'satu orang satu catatan per tanggal');
select throws_like($$select pg_temp.add('bathroom', 3, 7, 'KM 1')$$, '%santri lain%', 'satu kamar mandi satu orang');
select throws_like($$select pg_temp.add('bathroom', 3, 7, 'Area 1')$$, '%tidak ada di jenis%', 'tempat jenis lain ditolak');
select throws_like($$select pg_temp.add('bathroom', 3, 0)$$, '%sudah lewat%', 'hari ini ditolak');
select throws_like($$select pg_temp.add('bathroom', 3, 800)$$, '%terlalu lama%', 'lebih dari dua tahun ditolak');
select lives_ok($$select pg_temp.add('weekly', 4, 7, 'Area 1')$$, 'area mingguan dicatat');
select lives_ok($$select pg_temp.add('weekly', 5, 7, 'Area 1')$$, 'satu area boleh beberapa orang');
select lives_ok($$select public.save_chore_duty(null, 'scrap', pg_temp.sid(6), public.today_wib() - 7, pg_temp.pid('Area 1'), 'Gudang', null, null)$$, 'rosok dicatat');
select is((pg_temp.duty(6)).place_id, null, 'rosok selalu tanpa tempat');
select lives_ok($$select public.save_chore_duty(null, 'tank', pg_temp.sid(7), public.today_wib() - 3, null, ' Tandon Lama ', null, null)$$,
  'tandon dengan tempat baru');
select is((select p.name from public.chore_duties d join public.chore_places p on p.id = d.place_id
  where d.kind = 'tank'), 'Tandon Lama', 'tempat didaftarkan');

-- Ubah dan hapus
select throws_like($$select public.save_chore_duty((pg_temp.duty(1)).id, 'bathroom', pg_temp.sid(1), public.today_wib() - 8, null, null, '', (pg_temp.duty(1)).updated_at)$$,
  '%Alasan%', 'mengubah wajib beralasan');
select throws_ok($$select public.save_chore_duty((pg_temp.duty(1)).id, 'bathroom', pg_temp.sid(1), public.today_wib() - 8, null, null, 'Salah tanggal', '2020-01-01')$$,
  'PT409', null, 'layar usang ditolak');
select lives_ok($$select public.save_chore_duty((pg_temp.duty(1)).id, 'bathroom', pg_temp.sid(1), public.today_wib() - 8, pg_temp.pid('KM 2'), null, 'Salah tanggal', (pg_temp.duty(1)).updated_at)$$, 'diubah');
select is((pg_temp.duty(1)).done_on, public.today_wib() - 8, 'tanggalnya berubah');
select throws_like($$select public.delete_chore_duty((pg_temp.duty(2)).id, ' ', (pg_temp.duty(2)).updated_at)$$, '%Alasan%', 'menghapus wajib beralasan');
select lives_ok($$select public.delete_chore_duty((pg_temp.duty(2)).id, 'Salah orang', (pg_temp.duty(2)).updated_at)$$, 'dihapus');
select is((select array_agg(action || ':' || reason order by id) from public.audit_log
  where table_name = 'chore_duties' and reason is not null),
  array['UPDATE:Salah tanggal', 'DELETE:Salah orang'], 'perubahan tercatat beserta alasannya');

-- Tidak terhitung dua kali
select throws_like($$select public.record_past_chore('tank', public.today_wib() - 3,
  jsonb_build_array(jsonb_build_object('place_name', 'Tandon Lama', 'student_id', pg_temp.sid(7))))$$, '%Santri 07%', 'yang sudah tercatat tidak masuk catatan kelompok');
select lives_ok($$select public.record_past_chore('tank', public.today_wib() - 3,
  jsonb_build_array(jsonb_build_object('place_name', 'Tandon Lama', 'student_id', pg_temp.sid(8))))$$, 'orang lain di tanggal yang sama boleh');
select throws_like($$select public.save_chore_duty(null, 'tank', pg_temp.sid(8), public.today_wib() - 3, null, null, null, null)$$, '%menu Riwayat%', 'yang ada di jadwal diperbaiki lewat Riwayat');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is((select count(*) from public.chore_duties) + (select count(*) from public.audit_log where table_name = 'chore_duties'),
  0::bigint, 'sie lain tidak melihatnya');

reset role;
update public.chore_duties set done_on = public.today_wib() - 900 where student_id = pg_temp.sid(1);
select public.apply_retention_policy();
select is((select count(*) from public.chore_duties where student_id = pg_temp.sid(1)), 0::bigint, 'dihapus setelah 24 bulan');

select * from finish();
rollback;
