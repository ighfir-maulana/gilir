-- FR-1.3, FR-1.4: serah terima pengurus tanpa dashboard Supabase dan tanpa SQL.

-- Tidak boleh ada keadaan tanpa admin. Admin yang belum pernah masuk tidak dihitung, karena belum
-- terbukti bisa memakai akunnya. Kunci mencegah dua admin saling melepas pada saat bersamaan.
create function public.keep_one_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.is_active) then
    perform pg_advisory_xact_lock(hashtext('gilir.staff'));
    if not exists (
      select 1
      from public.staff s
      join auth.users u on u.id = s.user_id
      where s.user_id <> old.user_id
        and s.role = 'admin' and s.is_active
        and u.last_sign_in_at is not null
    ) then
      raise exception 'Harus ada admin lain yang sudah pernah masuk sebelum tugas admin ini diakhiri.'
        using errcode = 'check_violation';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke execute on function public.keep_one_admin() from public, anon, authenticated;

create trigger staff_keep_one_admin before update or delete on public.staff
  for each row execute function public.keep_one_admin();

-- Mendaftarkan pengurus baru, atau mengaktifkan kembali pengurus lama dengan email yang sama.
create or replace function public.add_staff(p_email text, p_full_name text, p_role public.staff_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Hanya admin yang boleh menambah pengurus.' using errcode = 'insufficient_privilege';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Akun dengan email tersebut belum dibuat.' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.staff where user_id = v_user and is_active) then
    raise exception 'Email itu sudah terdaftar sebagai pengurus.' using errcode = 'unique_violation';
  end if;
  insert into public.staff (user_id, full_name, role) values (v_user, trim(p_full_name), p_role)
  on conflict (user_id) do update
    set full_name = excluded.full_name, role = excluded.role, is_active = true;
  return v_user;
end;
$$;

-- Daftar pengurus beserta email dan apakah sudah pernah masuk. Email hanya untuk admin.
create function public.list_staff()
returns table (
  user_id uuid, full_name text, role public.staff_role, is_active boolean,
  email text, last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Hanya admin yang boleh melihat daftar pengurus.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select s.user_id, s.full_name, s.role, s.is_active, u.email::text, u.last_sign_in_at
    from public.staff s join auth.users u on u.id = s.user_id
    order by s.is_active desc, s.role, s.full_name;
end;
$$;

-- Izin membuat tautan masuk untuk pengurus aktif; selalu tercatat siapa yang membuatnya.
create function public.request_access_link(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Hanya admin yang boleh membuat tautan masuk.' using errcode = 'insufficient_privilege';
  end if;
  select u.email into v_email
  from public.staff s join auth.users u on u.id = s.user_id
  where s.user_id = p_user and s.is_active;
  if v_email is null then
    raise exception 'Pengurus aktif tidak ditemukan.' using errcode = 'no_data_found';
  end if;
  insert into public.audit_log (actor_id, action, table_name, row_key, new_data)
  select auth.uid(), 'ACCESS_LINK', 'staff', p_user::text, jsonb_build_object('full_name', s.full_name)
  from public.staff s where s.user_id = p_user;
  return v_email;
end;
$$;

revoke all on function public.list_staff(), public.request_access_link(uuid) from public, anon;
grant execute on function public.list_staff(), public.request_access_link(uuid) to authenticated;
