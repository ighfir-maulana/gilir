-- FR-2.4 dan FR-5.1: catatan jaga manual, koreksi malam lampau, dan teks pengumuman pertama.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);
delete from public.nights;
delete from public.wa_template;

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.sid(p_n text) returns uuid language sql as $$
  select id from public.students where nickname = 'Santri ' || p_n;
$$;
create function pg_temp.add(p_n text, p_ago int, p_shift int) returns void language sql as $$
  select public.save_manual_duty(null, pg_temp.sid(p_n), public.today_wib() - p_ago, p_shift::smallint, '', null);
$$;
create function pg_temp.stat(p_n text) returns text language sql as $$
  select total_duties || ' ' || (public.today_wib() - last_duty_date) || ' ' || last_shift
  from public.student_stats where student_id = pg_temp.sid(p_n);
$$;

-- Satu jadwal sah kemarin lusa (Santri 31-36), dibuat langsung karena malam lampau terkunci.
insert into public.nights (night_date, status, random_mode, algorithm_version, published_at, created_by)
values (public.today_wib() - 5, 'published', false, 'test', now(), '11111111-1111-1111-1111-111111111111');
insert into public.assignments (night_date, shift, slot, student_id)
select public.today_wib() - 5, (rn - 1) / 2 + 1, (rn - 1) % 2 + 1, id
from (select id, row_number() over (order by nickname) rn from public.students where nickname between 'Santri 31' and 'Santri 36') s;

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok($$select pg_temp.add('01', 3, 2)$$, '42501', null, 'operator tidak bisa mencatat jaga');
select throws_ok($$insert into public.manual_duties (student_id, night_date, shift) values (pg_temp.sid('01'), '2026-01-01', 1)$$,
  '42501', null, 'tabel tidak bisa ditulis langsung');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_ok($$insert into public.manual_duties (student_id, night_date, shift) values (pg_temp.sid('01'), '2026-01-01', 1)$$,
  '42501', null, 'admin pun harus lewat fungsi');
select lives_ok($$select pg_temp.add('01', 3, 2)$$, 'admin mencatat jaga lampau');
select is(pg_temp.stat('01'), '1 3 2', 'jaga terakhir dihitung dari catatan');
select throws_like($$select pg_temp.add('01', 3, 1)$$, '%sudah tercatat%', 'santri tidak bisa tercatat dua kali semalam');
select throws_like($$select pg_temp.add('02', 0, 1)$$, '%sudah lewat%', 'malam ini dan mendatang ditolak');
select throws_like($$select pg_temp.add('02', 800, 1)$$, '%2 tahun%', 'lebih lama dari masa simpan ditolak');
select throws_like($$select pg_temp.add('02', 5, 1)$$, '%sudah punya jadwal%', 'tidak bisa menumpuk jadwal sah');
select throws_like($$select pg_temp.add('02', 2, 4)$$, '%Shift 1, 2, atau 3%', 'shift di luar 1-3 ditolak');
select pg_temp.add('02', 3, 2);
select throws_like($$select pg_temp.add('03', 3, 2)$$, '%terisi 2 santri%', 'satu shift paling banyak 2 santri');

select throws_ok($$select public.save_manual_duty(id, student_id, night_date, 3::smallint, '', updated_at)
  from public.manual_duties where student_id = pg_temp.sid('01')$$, '22023', null, 'mengubah wajib beralasan');
select throws_ok($$select public.save_manual_duty(id, student_id, night_date, 3::smallint, 'Salah shift', updated_at - interval '1 s')
  from public.manual_duties where student_id = pg_temp.sid('01')$$, 'PT409', null, 'layar usang ditolak');
select lives_ok($$select public.save_manual_duty(id, student_id, night_date, 3::smallint, 'Salah shift', updated_at)
  from public.manual_duties where student_id = pg_temp.sid('01')$$, 'admin mengubah catatan');
select is(pg_temp.stat('01'), '1 3 3', 'hasil hitungan ikut berubah');
select lives_ok($$select public.delete_manual_duty(id, 'Salah orang', updated_at)
  from public.manual_duties where student_id = pg_temp.sid('01')$$, 'admin menghapus catatan');
select is((select string_agg(action || ':' || coalesce(reason, '-'), ' ' order by id) from public.audit_log
  where table_name = 'manual_duties' and coalesce(new_data, old_data) ->> 'student_id' = pg_temp.sid('01')::text),
  'INSERT:- UPDATE:Salah shift DELETE:Salah orang', 'semua perubahan tercatat beserta alasannya');

-- BR-02: jaga tadi malam (manual) lalu dijadwalkan malam ini.
select pg_temp.add('04', 1, 1);
select throws_like($$select public.save_drafts(jsonb_build_array(jsonb_build_object('night', public.today_wib(),
  'random_mode', false, 'seed', null, 'algorithm_version', 'test', 'slots',
  (select jsonb_agg(jsonb_build_object('shift', (rn - 1) / 2 + 1, 'slot', (rn - 1) % 2 + 1, 'student_id', id))
   from (select id, row_number() over (order by nickname) rn from public.students where nickname between 'Santri 04' and 'Santri 09') s))))$$,
  '%berturut-turut%', 'catatan manual ikut mencegah jaga dua malam beruntun');

-- Koreksi malam lampau tetap bisa walau ada santri di malam itu yang sekarang sudah keluar.
update public.students set status = 'alumni', left_on = public.today_wib() where nickname = 'Santri 36';
select lives_ok($$select public.correct_past_night(public.today_wib() - 5,
  (select jsonb_agg(jsonb_build_object('shift', shift, 'slot', slot, 'student_id',
     case when student_id = pg_temp.sid('31') then pg_temp.sid('10') else student_id end))
   from public.assignments where night_date = public.today_wib() - 5), 'Yang jaga orang lain',
  (select revision from public.nights where night_date = public.today_wib() - 5))$$, 'admin mengoreksi malam lampau');
select is(pg_temp.stat('10'), '1 5 1', 'koreksi masuk hitungan');

select lives_ok($$select public.save_wa_template('Teks pertama', null)$$, 'teks pengumuman pertama tersimpan');
select throws_ok($$select public.save_wa_template('Menimpa', null)$$, 'PT409', null, 'teks tidak ditimpa dari layar usang');
select lives_ok($$select public.save_wa_template('Teks kedua', (select updated_at from public.wa_template))$$, 'teks bisa diubah');

reset role;
select * from finish();
rollback;
