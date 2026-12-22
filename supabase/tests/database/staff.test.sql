-- FR-1.3, FR-1.4: serah terima pengurus.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- Keadaan awal yang pasti: admin sudah pernah masuk; calon admin punya akun tetapi belum pernah masuk.
update auth.users set last_sign_in_at = now() where id = '11111111-1111-1111-1111-111111111111';
insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'baru@gilir.test');

-- Operator tidak punya kuasa atas pengurus.
select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok($$select * from public.list_staff()$$, '42501', null, 'operator tidak bisa melihat email pengurus');
select throws_ok($$select public.request_access_link('11111111-1111-1111-1111-111111111111')$$,
  '42501', null, 'operator tidak bisa membuat tautan masuk admin');
select throws_ok($$select public.add_staff('baru@gilir.test', 'Baru', 'admin')$$,
  '42501', null, 'operator tidak bisa menambah admin');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$select public.add_staff('BARU@gilir.test', 'Admin Baru', 'admin')$$, 'admin menambah admin baru');
select throws_like($$select public.add_staff('baru@gilir.test', 'Admin Baru', 'operator')$$,
  '%sudah terdaftar%', 'pengurus aktif tidak bisa didaftarkan ulang');
select is(public.request_access_link('33333333-3333-3333-3333-333333333333'), 'baru@gilir.test',
  'admin membuat tautan masuk');

-- Admin baru belum pernah masuk: admin lama belum boleh dilepas.
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_like($$update public.staff set is_active = false where user_id = '11111111-1111-1111-1111-111111111111'$$,
  '%Harus ada admin lain%', 'admin lama tidak bisa dilepas sebelum admin baru pernah masuk');

reset role;
update auth.users set last_sign_in_at = now() where id = '33333333-3333-3333-3333-333333333333';
select pg_temp.login('33333333-3333-3333-3333-333333333333');
select throws_ok($$update public.staff set is_active = false where user_id = '33333333-3333-3333-3333-333333333333'$$,
  '42501', null, 'admin tidak bisa mengakhiri tugasnya sendiri');
select lives_ok($$update public.staff set is_active = false where user_id = '11111111-1111-1111-1111-111111111111'$$,
  'setelah masuk, admin baru mengakhiri tugas admin lama');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select is(public.current_staff_role(), null, 'admin lama langsung kehilangan akses');

reset role;
select throws_like($$update public.staff set role = 'operator' where user_id = '33333333-3333-3333-3333-333333333333'$$,
  '%Harus ada admin lain%', 'admin terakhir tidak bisa diturunkan, bahkan lewat SQL');
select is((select count(*) from public.audit_log where action = 'ACCESS_LINK'
           and actor_id = '11111111-1111-1111-1111-111111111111'), 1::bigint, 'pembuatan tautan tercatat');

select pg_temp.login('33333333-3333-3333-3333-333333333333');
select lives_ok($$select public.add_staff('admin@gilir.test', 'Admin Lama', 'operator')$$,
  'pengurus lama bisa diaktifkan kembali');

reset role;
select * from finish();
rollback;
