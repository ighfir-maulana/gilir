-- ADR 0005: jadwal tiap sie tertutup bagi sie lain; santri dan izin dipakai bersama.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.security() returns void language sql as $$ select pg_temp.login('11111111-1111-1111-1111-111111111111') $$;
create function pg_temp.cleaning() returns void language sql as $$ select pg_temp.login('44444444-4444-4444-4444-444444444444') $$;
create function pg_temp.slots(p_offset int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('shift', (rn - 1) / 2 + 1, 'slot', (rn - 1) % 2 + 1, 'student_id', id))
  from (select id, row_number() over (order by nickname) rn
        from (select id, nickname from public.students order by nickname offset p_offset limit 6) p) s;
$$;

-- Keadaan awal: ada jadwal, catatan manual, dan teks; admin kebersihan belum pernah masuk.
delete from public.nights;
delete from public.manual_duties;
update auth.users set last_sign_in_at = now() where id = '11111111-1111-1111-1111-111111111111';
update auth.users set last_sign_in_at = null where id = '44444444-4444-4444-4444-444444444444';
insert into auth.users (id, email) values
  ('55555555-5555-5555-5555-555555555555', 'bersih2@gilir.test'),
  ('66666666-6666-6666-6666-666666666666', 'aman2@gilir.test');

select pg_temp.security();
select public.save_drafts(jsonb_build_array(jsonb_build_object('night', public.today_wib() + 1, 'random_mode', false,
  'seed', null, 'algorithm_version', 'test', 'slots', pg_temp.slots(0))));
select public.save_manual_duty(null, (select id from public.students where nickname = 'Santri 20'),
  public.today_wib() - 5, 1::smallint, '', null);
select is((select count(*) from public.nights), 1::bigint, 'sie ketertiban melihat jadwalnya');
select is((select count(*) from public.manual_duties), 1::bigint, 'sie ketertiban melihat catatan jaga');

-- --------------------------------------------------------------------------- membaca
select pg_temp.cleaning();
select is(public.current_staff_section(), 'cleaning', 'sie dikenali dari akun');
select is_empty('select * from public.nights', 'kebersihan tidak melihat malam');
select is_empty('select * from public.assignments', 'kebersihan tidak melihat siapa yang jaga');
select is_empty('select * from public.manual_duties', 'kebersihan tidak melihat catatan jaga');
select is_empty('select * from public.wa_template', 'kebersihan tidak melihat teks jaga malam');
select is_empty('select * from public.shift_definitions', 'kebersihan tidak melihat jam shift');
select is((select coalesce(sum(total_duties), 0) from public.student_stats), 0::bigint, 'statistik tidak membocorkan jaga');
select ok(array_to_string(public.night_hard_violations(public.today_wib() + 1), ' ') like '%sekarang 0%',
  'pemeriksa aturan tidak membocorkan isi malam');
select is((select count(*) from public.students), 38::bigint, 'kebersihan melihat santri');

-- --------------------------------------------------------------------------- menulis
select throws_ok($$select public.save_drafts('[]')$$, '42501', null, 'tidak bisa membuat jadwal');
select throws_ok($$select public.delete_draft(public.today_wib() + 1)$$, '42501', null, 'tidak bisa menghapus rancangan');
select throws_ok($$select public.publish_nights(array[public.today_wib() + 1])$$, '42501', null, 'tidak bisa mengesahkan');
select throws_ok($$select public.unpublish_night(public.today_wib() + 1, 'coba')$$, '42501', null, 'tidak bisa membatalkan');
select throws_ok($$select public.replace_in_night(public.today_wib() + 1, '[]', 'coba')$$, '42501', null, 'tidak bisa mengganti');
select throws_ok($$select public.correct_past_night(public.today_wib() - 1, '[]', 'coba')$$, '42501', null, 'tidak bisa mengoreksi');
select throws_ok($$select public.save_manual_duty(null, null, public.today_wib() - 1, 1::smallint, '', null)$$,
  '42501', null, 'tidak bisa mencatat jaga');
select throws_ok($$select public.delete_manual_duty(gen_random_uuid(), 'coba', now())$$, '42501', null, 'tidak bisa menghapus catatan jaga');
select throws_ok($$select public.save_wa_template('coba', null)$$, '42501', null, 'tidak bisa mengubah teks jaga malam');
select throws_ok($$insert into public.students (nickname) values ('Baru')$$, '42501', null, 'tidak bisa menambah santri');
update public.students set nickname = 'Diubah' where nickname = 'Santri 01';
select is((select count(*) from public.students where nickname = 'Diubah'), 0::bigint, 'tidak bisa mengubah santri');

-- --------------------------------------------------------------------------- izin bersama
select lives_ok($$insert into public.unavailabilities (student_id, kind, starts_on)
  select id, 'izin', public.today_wib() from public.students where nickname = 'Santri 01'$$, 'kebersihan mencatat izin');
select pg_temp.security();
select is((select count(*) from public.unavailabilities where created_by = '44444444-4444-4444-4444-444444444444'),
  1::bigint, 'izin itu terlihat sie ketertiban');
select throws_like($$select public.publish_nights(array[public.today_wib() + 1])$$, '%izin%', 'izin itu berlaku untuk jaga malam');
select lives_ok($$update public.unavailabilities set ends_on = public.today_wib()
  where created_by = '44444444-4444-4444-4444-444444444444'$$, 'sie ketertiban bisa mengubahnya');

-- --------------------------------------------------------------------------- pengurus
-- Admin kebersihan belum pernah masuk: admin lain masih boleh menyiapkan sie itu.
select set_eq('select * from public.manageable_sections()', array['security', 'cleaning']::public.staff_section[], 'sie yang belum berjalan bisa disiapkan');
select is(public.request_access_link('44444444-4444-4444-4444-444444444444'), 'kebersihan@gilir.test', 'tautan pertama bisa dibuat ulang');
reset role;
update auth.users set last_sign_in_at = now() where id = '44444444-4444-4444-4444-444444444444';
select pg_temp.security();
select set_eq('select * from public.manageable_sections()', array['security']::public.staff_section[], 'setelah berjalan, sie itu mandiri');
select is((select count(*) from public.list_staff() where section = 'cleaning'), 0::bigint, 'email sie lain tidak terlihat');
select is((select count(*) from public.staff where section = 'cleaning'), 0::bigint, 'pengurus sie lain tidak terlihat');
select throws_ok($$select public.request_access_link('44444444-4444-4444-4444-444444444444')$$, 'P0002', null, 'tidak bisa membuat tautan masuk sie lain');
select throws_ok($$select public.add_staff('bersih2@gilir.test', 'X', 'admin', 'cleaning')$$, '42501', null, 'tidak bisa menambah pengurus sie lain');

select pg_temp.cleaning();
select throws_ok($$select public.add_staff('aman2@gilir.test', 'X', 'admin', 'security')$$, '42501', null, 'kebersihan tidak bisa menjadikan orang admin ketertiban');
select lives_ok($$select public.add_staff('bersih2@gilir.test', 'Bersih Dua', 'admin')$$, 'tanpa menyebut sie = sie sendiri');
select is((select section from public.staff where user_id = '55555555-5555-5555-5555-555555555555'), 'cleaning', 'masuk ke sie pemanggil');
select throws_ok($$update public.staff set section = 'security' where user_id = '55555555-5555-5555-5555-555555555555'$$,
  '42501', null, 'sie tidak bisa dipindah langsung');
update public.staff set is_active = false where user_id = '11111111-1111-1111-1111-111111111111';
reset role;
select ok((select is_active from public.staff where user_id = '11111111-1111-1111-1111-111111111111'), 'admin sie lain tidak bisa diakhiri');
select throws_like($$update public.staff set is_active = false where user_id = '44444444-4444-4444-4444-444444444444'$$,
  '%Harus ada admin lain%', 'admin sie lain tidak dihitung sebagai pengganti');
select lives_ok($$update public.staff set is_active = false where user_id = '55555555-5555-5555-5555-555555555555'$$,
  'undangan yang belum pernah dipakai bisa dibatalkan');

-- --------------------------------------------------------------------------- catatan perubahan
select pg_temp.cleaning();
-- Perubahan data santri milik bersama; ada tidaknya bergantung pada data contoh.
select set_eq($$select distinct table_name from public.audit_log where table_name <> 'students'$$,
  array['unavailabilities', 'staff'], 'kebersihan hanya melihat perubahan izin dan pengurusnya');
reset role;
select throws_like($$insert into public.audit_log (action, table_name) values ('INSERT', 'tabel_baru')$$,
  '%belum ditentukan%', 'tabel tanpa pemilik ditolak');

select * from finish();
rollback;
