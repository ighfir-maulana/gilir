-- AC-1, AC-2, SEC-2..SEC-4: hak akses.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- Pengguna auth yang BUKAN pengurus.
insert into auth.users (id, aud, role, email) values
  ('33333333-3333-3333-3333-333333333333', 'authenticated', 'authenticated', 'orang.luar@gilir.test');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- anon
set local role anon;
select throws_ok($$select * from public.students$$, '42501', null, 'anon tidak bisa membaca santri');
select throws_ok($$select * from public.wa_template$$, '42501', null, 'anon tidak bisa membaca template');
select throws_ok($$select public.publish_nights(array[current_date])$$, '42501', null, 'anon tidak bisa memanggil RPC');
reset role;

-- authenticated tetapi bukan pengurus
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select is((select count(*) from public.students), 0::bigint, 'non-pengurus tidak melihat santri');
select is((select count(*) from public.wa_template), 0::bigint, 'non-pengurus tidak melihat template');
select throws_ok($$insert into public.students (nickname) values ('Penyusup')$$, '42501', null,
  'non-pengurus tidak bisa menambah santri');
select throws_ok($$select public.save_drafts('[]'::jsonb)$$, '42501', null, 'non-pengurus tidak bisa menyimpan draf');
reset role;

-- operator
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select is((select count(*) from public.students), 38::bigint, 'operator melihat santri');
select throws_ok($$select public.save_wa_template('diubah operator', null)$$, '42501', null,
  'operator tidak bisa mengubah template');
select is((select count(*) from public.audit_log), 0::bigint, 'operator tidak bisa membaca audit log');
select throws_ok($$insert into public.nights (night_date, random_mode, algorithm_version) values (current_date, false, 'x')$$,
  '42501', null, 'klien tidak bisa menulis nights langsung');
reset role;

-- admin membaca audit log
select pg_temp.login('11111111-1111-1111-1111-111111111111');
select ok((select count(*) from public.audit_log) > 0, 'admin membaca audit log');
reset role;

select * from finish();
rollback;
