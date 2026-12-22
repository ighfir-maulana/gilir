-- SEC-5, BR-02, BR-09, BR-10, FR-4: fungsi jadwal.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Tes berdiri sendiri: mulai dari jadwal kosong (di-rollback di akhir).
delete from public.nights;

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- Membuat payload draf satu malam dari 6 santri mulai urutan ke-p_offset.
create function pg_temp.draft(p_night date, p_offset int) returns jsonb language sql as $$
  select jsonb_build_object(
    'night', p_night, 'random_mode', false, 'seed', null, 'algorithm_version', 'test',
    'slots', jsonb_agg(jsonb_build_object('shift', (rn - 1) / 2 + 1, 'slot', (rn - 1) % 2 + 1, 'student_id', id)))
  from (
    select id, row_number() over (order by nickname) as rn
    from (select id, nickname from public.students order by nickname offset p_offset limit 6) picked
  ) s;
$$;

grant execute on function pg_temp.draft(date, int) to authenticated;

select pg_temp.login('22222222-2222-2222-2222-222222222222');

select lives_ok(
  format($$select public.save_drafts(jsonb_build_array(pg_temp.draft(%L, 0), pg_temp.draft(%L, 6)))$$,
         public.today_wib(), public.today_wib() + 1),
  'operator menyimpan draf 2 malam');

select throws_like(
  format($$select public.save_drafts(jsonb_build_array(pg_temp.draft(%L, 6)))$$, public.today_wib() + 2),
  '%berturut-turut%', 'BR-02: santri yang sama di malam berurutan ditolak');

select throws_like(
  format($$select public.save_drafts(jsonb_build_array(pg_temp.draft(%L, 12)))$$, public.today_wib() - 1),
  '%terkunci%', 'BR-09: malam lampau tidak bisa diubah');

select throws_ok(
  format($$select public.save_drafts(jsonb_build_array(jsonb_set(pg_temp.draft(%L, 12), '{slots}',
           (pg_temp.draft(%L, 12) -> 'slots') - 0)))$$, public.today_wib() + 4, public.today_wib() + 4),
  '23514', null, 'malam dengan kurang dari 6 santri ditolak');

select lives_ok(format($$select public.publish_nights(array[%L::date, %L::date])$$, public.today_wib(), public.today_wib() + 1),
  'publikasi 2 malam sekaligus');

select is((select count(*) from public.nights where status = 'published'), 2::bigint, 'kedua malam terpublikasi');

select is((select total_duties from public.student_stats st join public.students s on s.id = st.student_id
           where s.nickname = 'Santri 01'), 1, 'statistik hanya menghitung jadwal terpublikasi');

select throws_like(
  format($$select public.save_drafts(jsonb_build_array(pg_temp.draft(%L, 12)))$$, public.today_wib()),
  '%sudah dipublikasikan%', 'draf tidak bisa menimpa malam terpublikasi');

select throws_ok(format($$select public.unpublish_night(%L, '')$$, public.today_wib()),
  '22023', null, 'batal publikasi tanpa alasan ditolak');

select throws_ok(
  format($$select public.correct_past_night(%L, '[]'::jsonb, 'koreksi')$$, public.today_wib() - 3),
  '42501', null, 'operator tidak bisa mengoreksi malam lampau');

-- FR-4.6: ganti santri di malam terpublikasi tanpa mencabut publikasi.
create function pg_temp.with_slot1(p_night date, p_nickname text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('shift', a.shift, 'slot', a.slot, 'student_id',
    case when a.shift = 1 and a.slot = 1
         then (select id from public.students where nickname = p_nickname) else a.student_id end))
  from public.assignments a where a.night_date = p_night;
$$;

select lives_ok(
  format($$select public.replace_in_night(%L, pg_temp.with_slot1(%L, 'Santri 20'), 'Berhalangan')$$,
         public.today_wib(), public.today_wib()),
  'operator mengganti santri di malam terpublikasi');

select is((select n.status::text || ' ' || s.nickname from public.nights n
           join public.assignments a using (night_date) join public.students s on s.id = a.student_id
           where n.night_date = public.today_wib() and a.shift = 1 and a.slot = 1),
  'published Santri 20', 'tetap terpublikasi dengan santri pengganti');

select throws_like(
  format($$select public.replace_in_night(%L, pg_temp.with_slot1(%L, 'Santri 07'), 'Berhalangan')$$,
         public.today_wib(), public.today_wib()),
  '%Santri 07%', 'BR-02: pengganti yang jaga besok malam ditolak');

select throws_ok(
  format($$select public.replace_in_night(%L, pg_temp.with_slot1(%L, 'Santri 21') - 0, 'Berhalangan')$$,
         public.today_wib(), public.today_wib()),
  '23514', null, 'penggantian yang menyisakan slot kosong ditolak');

select throws_like(
  format($$select public.replace_in_night(%L, '[]'::jsonb, 'Berhalangan')$$, public.today_wib() - 1),
  '%terkunci%', 'BR-09: malam lampau tidak bisa diganti lewat fungsi ini');

reset role;
select is((select count(*) from public.audit_log where action = 'REPLACE' and reason = 'Berhalangan'),
  1::bigint, 'penggantian tercatat di audit log');

select * from finish();
rollback;
