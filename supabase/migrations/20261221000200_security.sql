-- Hak akses (PRD v2 §11): anon tanpa akses; hanya pengurus aktif di tabel staff.

-- ---------------------------------------------------------------------------
-- Fungsi peran. SECURITY DEFINER agar bisa membaca staff tanpa rekursi RLS.
-- ---------------------------------------------------------------------------
create function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.staff where user_id = auth.uid() and is_active;
$$;

create function public.is_staff()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.current_staff_role() is not null;
$$;

create function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.current_staff_role() = 'admin';
$$;

-- SEC-6: admin wajib login dengan MFA (assurance level aal2).
create function public.is_admin_mfa()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.is_admin() and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

-- ---------------------------------------------------------------------------
-- SEC-2: cabut semua hak bawaan; beri hak eksplisit seminimal mungkin.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant execute on function public.today_wib(), public.current_staff_role(), public.is_staff(),
  public.is_admin(), public.is_admin_mfa() to authenticated;

-- Tabel yang ditulis langsung oleh klien (dibatasi RLS).
grant select, insert, update on public.students to authenticated;
grant select, insert, update, delete on public.unavailabilities to authenticated;
grant select, update on public.wa_template to authenticated;
grant select on public.staff to authenticated;
grant update (full_name, role, is_active) on public.staff to authenticated;
-- Jadwal hanya ditulis lewat fungsi RPC (SEC-5); klien cukup membaca.
grant select on public.nights, public.assignments, public.shift_definitions, public.student_stats to authenticated;
grant select on public.audit_log to authenticated;

-- ---------------------------------------------------------------------------
-- RLS (SEC-3)
-- ---------------------------------------------------------------------------
alter table public.staff enable row level security;
alter table public.students enable row level security;
alter table public.unavailabilities enable row level security;
alter table public.shift_definitions enable row level security;
alter table public.nights enable row level security;
alter table public.assignments enable row level security;
alter table public.wa_template enable row level security;
alter table public.audit_log enable row level security;

create policy staff_read on public.staff for select to authenticated
  using ((select public.is_staff()));
create policy staff_admin_update on public.staff for update to authenticated
  using ((select public.is_admin_mfa()))
  with check ((select public.is_admin_mfa()) and user_id <> (select auth.uid()));

create policy students_read on public.students for select to authenticated
  using ((select public.is_staff()));
create policy students_insert on public.students for insert to authenticated
  with check ((select public.is_staff()));
create policy students_update on public.students for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

create policy unavail_read on public.unavailabilities for select to authenticated
  using ((select public.is_staff()));
create policy unavail_insert on public.unavailabilities for insert to authenticated
  with check ((select public.is_staff()) and created_by = (select auth.uid()));
create policy unavail_update on public.unavailabilities for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy unavail_delete on public.unavailabilities for delete to authenticated
  using ((select public.is_staff()));

create policy shifts_read on public.shift_definitions for select to authenticated
  using ((select public.is_staff()));
create policy nights_read on public.nights for select to authenticated
  using ((select public.is_staff()));
create policy assignments_read on public.assignments for select to authenticated
  using ((select public.is_staff()));

create policy template_read on public.wa_template for select to authenticated
  using ((select public.is_staff()));
create policy template_admin_update on public.wa_template for update to authenticated
  using ((select public.is_admin_mfa())) with check ((select public.is_admin_mfa()));

-- SEC-4: audit hanya dibaca admin; tidak ada hak tulis dari klien sama sekali.
create policy audit_admin_read on public.audit_log for select to authenticated
  using ((select public.is_admin_mfa()));
