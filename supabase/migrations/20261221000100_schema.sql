-- Skema inti sistem rotasi jaga malam (PRD v2 §10).
-- Identifier berbahasa Inggris; label UI berbahasa Indonesia.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tipe
-- ---------------------------------------------------------------------------
create type public.member_status as enum ('active', 'alumni');
create type public.unavail_kind as enum ('izin', 'cuti', 'sakit');
create type public.schedule_status as enum ('draft', 'published');
create type public.staff_role as enum ('admin', 'operator');

-- ---------------------------------------------------------------------------
-- Utilitas
-- ---------------------------------------------------------------------------

-- "Hari ini" selalu dihitung dalam WIB (NFR-10), bukan zona server (UTC).
create function public.today_wib()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Jakarta')::date;
$$;

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------
create table public.staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null check (length(trim(full_name)) between 1 and 100),
  role       public.staff_role not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.staff is 'Pengurus yang boleh memakai aplikasi. Pengguna auth tanpa baris di sini tidak punya akses apa pun.';

create table public.students (
  id         uuid primary key default gen_random_uuid(),
  nickname   text not null check (length(trim(nickname)) between 1 and 40),
  full_name  text check (full_name is null or length(full_name) <= 100),
  status     public.member_status not null default 'active',
  joined_on  date not null default public.today_wib(),
  left_on    date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint students_left_on_alumni check ((left_on is null) = (status = 'active'))
);
comment on table public.students is 'Santri. Tidak pernah dihapus; santri keluar berstatus alumni (BR-12).';
create unique index students_active_nickname_uq on public.students (lower(trim(nickname))) where status = 'active';

create table public.unavailabilities (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id),
  kind       public.unavail_kind not null,
  starts_on  date not null,
  ends_on    date,
  created_by uuid not null default auth.uid() references public.staff (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint unavailabilities_range check (ends_on is null or ends_on >= starts_on)
);
comment on table public.unavailabilities is 'Periode izin/cuti/sakit. ends_on null = sampai dibatalkan. Tanpa keterangan penyakit (PRV-2).';
create index unavailabilities_student_idx on public.unavailabilities (student_id, starts_on);

create table public.shift_definitions (
  shift      smallint primary key check (shift between 1 and 3),
  label      text not null,
  time_range text not null
);

insert into public.shift_definitions (shift, label, time_range) values
  (1, 'Shift 1', '21.00 - 23.30'),
  (2, 'Shift 2', '23.30 - 02.00'),
  (3, 'Shift 3', '02.00 - Subuh');

create table public.nights (
  night_date        date primary key,
  status            public.schedule_status not null default 'draft',
  random_mode       boolean not null,
  seed              bigint,
  algorithm_version text not null,
  published_at      timestamptz,
  published_by      uuid references public.staff (user_id),
  created_by        uuid not null default auth.uid() references public.staff (user_id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint nights_published_consistent check ((status = 'published') = (published_at is not null)),
  constraint nights_seed_when_random check (not random_mode or seed is not null)
);
comment on column public.nights.night_date is 'Malam H: dimulai 21.00 tanggal H, berakhir Subuh H+1 (WIB).';

create table public.assignments (
  night_date date not null references public.nights (night_date) on delete cascade,
  shift      smallint not null references public.shift_definitions (shift),
  slot       smallint not null check (slot in (1, 2)),
  student_id uuid not null references public.students (id),
  primary key (night_date, shift, slot),
  constraint assignments_one_per_night unique (night_date, student_id)
);
create index assignments_student_idx on public.assignments (student_id, night_date desc);

create table public.wa_template (
  id         smallint primary key default 1 check (id = 1),
  body       text not null check (length(body) <= 10000),
  updated_by uuid references public.staff (user_id),
  updated_at timestamptz not null default now()
);
comment on table public.wa_template is 'Template pengumuman WA (singleton). Isi asli dimuat dari seed lokal yang tidak di-commit.';

create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,
  table_name text not null,
  row_key    text,
  old_data   jsonb,
  new_data   jsonb,
  reason     text,
  created_at timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);

-- ---------------------------------------------------------------------------
-- Trigger updated_at
-- ---------------------------------------------------------------------------
create trigger staff_touch before update on public.staff
  for each row execute function public.touch_updated_at();
create trigger students_touch before update on public.students
  for each row execute function public.touch_updated_at();
create trigger unavailabilities_touch before update on public.unavailabilities
  for each row execute function public.touch_updated_at();
create trigger nights_touch before update on public.nights
  for each row execute function public.touch_updated_at();
create trigger wa_template_touch before update on public.wa_template
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Statistik diturunkan dari riwayat TERPUBLIKASI (BR-08) — sumber kebenaran tunggal.
-- ---------------------------------------------------------------------------
create view public.student_stats with (security_invoker = true) as
with published as (
  select a.student_id, a.night_date, a.shift
  from public.assignments a
  join public.nights n on n.night_date = a.night_date
  where n.status = 'published'
)
select
  s.id                                                     as student_id,
  count(p.night_date)::int                                 as total_duties,
  max(p.night_date)                                        as last_duty_date,
  (array_agg(p.shift order by p.night_date desc)
     filter (where p.night_date is not null))[1]::smallint as last_shift,
  count(*) filter (where p.shift = 1)::int                 as shift1_count,
  count(*) filter (where p.shift = 2)::int                 as shift2_count,
  count(*) filter (where p.shift = 3)::int                 as shift3_count
from public.students s
left join published p on p.student_id = s.id
group by s.id;
