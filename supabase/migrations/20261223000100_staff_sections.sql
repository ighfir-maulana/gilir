-- Hak akses per sie (docs/adr/0005): jadwal tiap sie tertutup bagi sie lain; santri dan izin bersama.
-- Pengurus yang sudah ada menjadi sie ketertiban & keamanan (security).

create type public.staff_section as enum ('security', 'cleaning');

alter table public.staff add column section public.staff_section not null default 'security';
alter table public.staff alter column section drop default;

create function public.current_staff_section()
returns public.staff_section
language sql
stable
security definer
set search_path = ''
as $$
  select section from public.staff where user_id = auth.uid() and is_active;
$$;

create function public.in_section(p_section public.staff_section)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(public.current_staff_section() = p_section, false);
$$;

create function public.is_section_admin(p_section public.staff_section)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.in_section(p_section) and coalesce(public.is_admin(), false);
$$;

-- Sie yang pengurusnya boleh diatur pemanggil: sie sendiri, dan sie yang belum punya admin yang
-- pernah masuk (supaya admin pertamanya bisa didaftarkan tanpa SQL).
create function public.manageable_sections()
returns setof public.staff_section
language sql
stable
security definer
set search_path = ''
as $$
  select sec
  from unnest(enum_range(null::public.staff_section)) sec
  where coalesce(public.is_admin(), false)
    and (public.in_section(sec) or not exists (
      select 1 from public.staff s join auth.users u on u.id = s.user_id
      where s.section = sec and s.role = 'admin' and s.is_active and u.last_sign_in_at is not null
    ));
$$;

-- ---------------------------------------------------------------------------
-- Jadwal jaga malam: hanya sie ketertiban & keamanan
-- ---------------------------------------------------------------------------
drop policy shifts_read on public.shift_definitions;
create policy shifts_read on public.shift_definitions for select to authenticated
  using ((select public.in_section('security')));
drop policy nights_read on public.nights;
create policy nights_read on public.nights for select to authenticated
  using ((select public.in_section('security')));
drop policy assignments_read on public.assignments;
create policy assignments_read on public.assignments for select to authenticated
  using ((select public.in_section('security')));
drop policy manual_duties_read on public.manual_duties;
create policy manual_duties_read on public.manual_duties for select to authenticated
  using ((select public.in_section('security')));
drop policy template_read on public.wa_template;
create policy template_read on public.wa_template for select to authenticated
  using ((select public.in_section('security')));

-- Semua fungsi jadwal jaga malam memanggil pembantu ini.
create or replace function public._require_staff()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.in_section('security') then
    raise exception 'Akses ditolak' using errcode = 'insufficient_privilege';
  end if;
end;
$$;
comment on function public._require_staff() is 'Hanya untuk fungsi jaga malam: pemanggil harus sie security.';

-- ---------------------------------------------------------------------------
-- Santri: semua pengurus membaca, hanya sie ketertiban yang mengubah
-- ---------------------------------------------------------------------------
drop policy students_insert on public.students;
create policy students_insert on public.students for insert to authenticated
  with check ((select public.in_section('security')));
drop policy students_update on public.students;
create policy students_update on public.students for update to authenticated
  using ((select public.in_section('security'))) with check ((select public.in_section('security')));

-- ---------------------------------------------------------------------------
-- Fungsi khusus admin jaga malam. Isinya sama dengan versi sebelumnya; hanya pemeriksaan izinnya
-- yang kini menyebut sie.
-- ---------------------------------------------------------------------------
create or replace function public.correct_past_night(p_night date, p_slots jsonb, p_reason text, p_revision uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
begin
  if not public.is_section_admin('security') then
    raise exception 'Hanya admin yang boleh mengoreksi jadwal lampau.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  perform public._lock_schedule();

  if p_night >= public.today_wib() then
    raise exception 'Malam % belum lewat; pakai Ganti santri.', p_night using errcode = 'check_violation';
  end if;

  v_old := public._night_snapshot(p_night);
  if v_old is null or v_old ->> 'status' <> 'published' then
    raise exception 'Malam % bukan jadwal terpublikasi.', p_night using errcode = 'no_data_found';
  end if;
  perform public._assert_revision(p_night, p_revision);
  perform public._write_slots(p_night, p_slots);

  -- Kunci utama dan batasan kolom menjamin shift/slot sah dan tidak ganda; 6 baris = lengkap.
  if (select count(*) from public.assignments where night_date = p_night) <> 6 then
    raise exception 'Setiap shift harus diisi tepat 2 santri.' using errcode = 'check_violation';
  end if;
  perform public._assert_incoming(p_night, v_old);

  perform public._audit_schedule('CORRECT', p_night, v_old, trim(p_reason));
end;
$$;

create or replace function public.save_manual_duty(
  p_id uuid, p_student uuid, p_night date, p_shift smallint, p_reason text, p_seen timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_section_admin('security') then
    raise exception 'Hanya admin yang boleh mencatat jaga.' using errcode = 'insufficient_privilege';
  end if;
  perform public._lock_schedule();
  if p_id is not null and coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  if p_night is null or p_night >= public.today_wib() then
    raise exception 'Hanya malam yang sudah lewat yang bisa dicatat.' using errcode = 'check_violation';
  end if;
  if p_night < public.today_wib() - interval '24 months' then
    raise exception 'Tanggalnya terlalu lama. Catatan disimpan paling lama 2 tahun.' using errcode = 'check_violation';
  end if;
  if p_shift is null or p_shift not between 1 and 3 then
    raise exception 'Pilih Shift 1, 2, atau 3.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.nights where night_date = p_night and status = 'published') then
    raise exception 'Malam % sudah punya jadwal di aplikasi. Perbaiki lewat menu Riwayat.', p_night
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.manual_duties
             where student_id = p_student and night_date = p_night and id is distinct from p_id) then
    raise exception 'Jaga santri ini pada malam % sudah tercatat.', p_night using errcode = 'unique_violation';
  end if;
  if (select count(*) from public.manual_duties
      where night_date = p_night and shift = p_shift and id is distinct from p_id) >= 2 then
    raise exception 'Shift % pada malam % sudah terisi 2 santri.', p_shift, p_night using errcode = 'check_violation';
  end if;

  perform set_config('gilir.reason', coalesce(trim(p_reason), ''), true);
  if p_id is null then
    insert into public.manual_duties (student_id, night_date, shift) values (p_student, p_night, p_shift);
  else
    update public.manual_duties set night_date = p_night, shift = p_shift
      where id = p_id and student_id = p_student and updated_at = p_seen;
    if not found then
      raise exception 'Catatan ini baru saja diubah admin lain. Periksa yang terbaru, lalu ulangi kalau masih perlu.'
        using errcode = 'PT409';
    end if;
  end if;
  perform set_config('gilir.reason', '', true);
end;
$$;

create or replace function public.delete_manual_duty(p_id uuid, p_reason text, p_seen timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_section_admin('security') then
    raise exception 'Hanya admin yang boleh menghapus catatan jaga.' using errcode = 'insufficient_privilege';
  end if;
  perform public._lock_schedule();
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  perform set_config('gilir.reason', trim(p_reason), true);
  delete from public.manual_duties where id = p_id and updated_at = p_seen;
  if not found then
    raise exception 'Catatan ini baru saja diubah admin lain. Periksa yang terbaru, lalu ulangi kalau masih perlu.'
      using errcode = 'PT409';
  end if;
  perform set_config('gilir.reason', '', true);
end;
$$;

create or replace function public.save_wa_template(p_body text, p_seen timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_section_admin('security') then
    raise exception 'Hanya admin yang boleh mengubah teks pengumuman.' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('gilir.template'));
  if coalesce(trim(p_body), '') = '' then
    raise exception 'Teks pengumuman masih kosong.' using errcode = 'check_violation';
  end if;
  if length(p_body) > 10000 then
    raise exception 'Teks terlalu panjang. Paling banyak 10.000 huruf.' using errcode = 'check_violation';
  end if;
  if (select updated_at from public.wa_template where id = 1) is distinct from p_seen then
    raise exception 'Teks ini baru saja diubah admin lain. Salin dulu tulisan Anda, tekan "Tidak jadi", lalu periksa yang terbaru.'
      using errcode = 'PT409';
  end if;
  insert into public.wa_template (id, body, updated_by) values (1, p_body, auth.uid())
  on conflict (id) do update set body = excluded.body;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pengurus: tiap admin mengatur sie-nya sendiri
-- ---------------------------------------------------------------------------
drop policy staff_read on public.staff;
create policy staff_read on public.staff for select to authenticated
  using (section = (select public.current_staff_section()) or section in (select public.manageable_sections()));
drop policy staff_admin_update on public.staff;
create policy staff_admin_update on public.staff for update to authenticated
  using (section in (select public.manageable_sections()))
  with check (section in (select public.manageable_sections()) and user_id <> (select auth.uid()));

-- Setiap sie yang sudah berjalan harus selalu punya admin. Melepas admin yang belum pernah masuk
-- tidak mengurangi apa pun, jadi undangan yang salah alamat bisa dibatalkan.
create or replace function public.keep_one_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.is_active or new.section <> old.section) then
    perform pg_advisory_xact_lock(hashtext('gilir.staff'));
    if exists (select 1 from auth.users where id = old.user_id and last_sign_in_at is not null)
       and not exists (
      select 1
      from public.staff s
      join auth.users u on u.id = s.user_id
      where s.user_id <> old.user_id
        and s.section = old.section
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

-- p_section null = sie pemanggil.
drop function public.add_staff(text, text, public.staff_role);
create function public.add_staff(
  p_email text, p_full_name text, p_role public.staff_role, p_section public.staff_section default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid;
  v_section public.staff_section := coalesce(p_section, public.current_staff_section());
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Hanya admin yang boleh menambah pengurus.' using errcode = 'insufficient_privilege';
  end if;
  if v_section not in (select public.manageable_sections()) then
    raise exception 'Pengurus sie lain ditambahkan oleh admin sie itu sendiri.' using errcode = 'insufficient_privilege';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Akun dengan email tersebut belum dibuat.' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.staff where user_id = v_user and is_active) then
    raise exception 'Email itu sudah terdaftar sebagai pengurus.' using errcode = 'unique_violation';
  end if;
  insert into public.staff (user_id, full_name, role, section)
  values (v_user, trim(p_full_name), p_role, v_section)
  on conflict (user_id) do update
    set full_name = excluded.full_name, role = excluded.role, section = excluded.section, is_active = true;
  return v_user;
end;
$$;

drop function public.list_staff();
create function public.list_staff()
returns table (
  user_id uuid, full_name text, role public.staff_role, section public.staff_section, is_active boolean,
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
    select s.user_id, s.full_name, s.role, s.section, s.is_active, u.email::text, u.last_sign_in_at
    from public.staff s join auth.users u on u.id = s.user_id
    where s.section in (select public.manageable_sections())
    order by s.is_active desc, s.section, s.role, s.full_name;
end;
$$;

create or replace function public.request_access_link(p_user uuid)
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
  where s.user_id = p_user and s.is_active and s.section in (select public.manageable_sections());
  if v_email is null then
    raise exception 'Pengurus aktif tidak ditemukan.' using errcode = 'no_data_found';
  end if;
  insert into public.audit_log (actor_id, action, table_name, row_key, new_data)
  select auth.uid(), 'ACCESS_LINK', 'staff', p_user::text,
    jsonb_build_object('full_name', s.full_name, 'section', s.section)
  from public.staff s where s.user_id = p_user;
  return v_email;
end;
$$;

-- ---------------------------------------------------------------------------
-- Catatan perubahan: setiap baris milik satu sie, atau milik bersama (null)
-- ---------------------------------------------------------------------------
-- Baris lama seluruhnya dibuat sie ketertiban, jadi tetap hanya terlihat oleh mereka.
alter table public.audit_log add column section public.staff_section default 'security';
alter table public.audit_log alter column section drop default;

create function public.set_audit_section()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  case
    when new.table_name in ('nights', 'manual_duties', 'wa_template') then
      new.section := 'security';
    when new.table_name in ('students', 'unavailabilities') then
      new.section := null;
    when new.table_name = 'staff' then
      new.section := (coalesce(new.new_data, new.old_data) ->> 'section')::public.staff_section;
    else
      -- Tabel baru wajib ditentukan pemiliknya, supaya isinya tidak terbuka tanpa sengaja.
      raise exception 'Tabel % belum ditentukan sie-nya di catatan perubahan.', new.table_name;
  end case;
  return new;
end;
$$;
create trigger audit_log_section before insert on public.audit_log
  for each row execute function public.set_audit_section();

drop policy audit_admin_read on public.audit_log;
create policy audit_admin_read on public.audit_log for select to authenticated
  using ((select public.is_admin()) and (section is null or section = (select public.current_staff_section())));

-- Tidak ada lagi yang memakainya (D-13).
drop function public.is_admin_mfa();

-- ---------------------------------------------------------------------------
-- Hak eksekusi
-- ---------------------------------------------------------------------------
revoke all on function
  public.current_staff_section(), public.in_section(public.staff_section),
  public.is_section_admin(public.staff_section), public.manageable_sections(), public.set_audit_section(),
  public.add_staff(text, text, public.staff_role, public.staff_section), public.list_staff()
from public, anon, authenticated;
grant execute on function
  public.current_staff_section(), public.in_section(public.staff_section),
  public.is_section_admin(public.staff_section), public.manageable_sections(),
  public.add_staff(text, text, public.staff_role, public.staff_section), public.list_staff()
to authenticated;
