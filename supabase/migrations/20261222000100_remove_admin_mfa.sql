-- D-13: login admin tanpa verifikasi dua langkah (MFA).
-- is_admin_mfa() dipertahankan namanya (dipakai policy & fungsi lain) tetapi kini cukup
-- memeriksa peran admin. Migrasi lama tidak diubah karena mungkin sudah diterapkan.

create or replace function public.is_admin_mfa()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.is_admin();
$$;

comment on function public.is_admin_mfa() is 'Sejak D-13 setara dengan is_admin(); MFA tidak diwajibkan.';

create or replace function public.correct_past_night(p_night date, p_slots jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
begin
  if not public.is_admin_mfa() then
    raise exception 'Hanya admin yang boleh mengoreksi jadwal lampau.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  perform public._lock_schedule();

  v_old := public._night_snapshot(p_night);
  if v_old is null or v_old ->> 'status' <> 'published' then
    raise exception 'Malam % bukan jadwal terpublikasi.', p_night using errcode = 'no_data_found';
  end if;
  perform public._write_slots(p_night, p_slots);
  perform public._assert_valid(p_night);
  perform public._audit_schedule('CORRECT', p_night, v_old, trim(p_reason));
end;
$$;

create or replace function public.add_staff(p_email text, p_full_name text, p_role public.staff_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if not public.is_admin_mfa() then
    raise exception 'Hanya admin yang boleh menambah pengurus.' using errcode = 'insufficient_privilege';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Akun dengan email tersebut belum diundang.' using errcode = 'no_data_found';
  end if;
  insert into public.staff (user_id, full_name, role) values (v_user, trim(p_full_name), p_role);
  return v_user;
end;
$$;
