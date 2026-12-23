-- Seed KHUSUS PENGEMBANGAN LOKAL (`supabase db reset`). Jangan dijalankan di produksi.
-- Semua nama dan akun di bawah adalah fiktif.

-- Akun admin & operator lokal. Kata sandi: lihat .env.example (hanya untuk lokal).
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated',
   'authenticated', 'admin@gilir.test', extensions.crypt('AdminLokal123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated',
   'authenticated', 'operator@gilir.test', extensions.crypt('OperatorLokal123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '44444444-4444-4444-4444-444444444444', 'authenticated',
   'authenticated', 'kebersihan@gilir.test', extensions.crypt('AdminLokal123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now()
from auth.users where email like '%@gilir.test';

insert into public.staff (user_id, full_name, role, section) values
  ('11111111-1111-1111-1111-111111111111', 'Admin Lokal', 'admin', 'security'),
  ('22222222-2222-2222-2222-222222222222', 'Operator Lokal', 'operator', 'security'),
  ('44444444-4444-4444-4444-444444444444', 'Admin Kebersihan Lokal', 'admin', 'cleaning');

insert into public.students (nickname)
select 'Santri ' || lpad(n::text, 2, '0') from generate_series(1, 38) n;

insert into public.wa_template (body) values (
$tpl$السلام عليكم ورحمة الله وبركاته

*PIKET JAGA MALAM DAN PIKET JAGA PARKIR*

*{{hari_tanggal}}*
"Contoh kutipan untuk pengembangan lokal."

Shift 1 : {{shift1}}
Shift 2 : {{shift2}}
Shift 3 : {{shift3}}
NB :
1. Contoh catatan operasional.

Atas amal sholihnya disyukuri

الحمد لله جزاكم الله خيرا$tpl$
);
