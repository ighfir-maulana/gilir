-- Revisi sie kebersihan (docs/product/prd-cleaning.md 0.2):
-- - PJ dihapus dari bersih-bersih mingguan (CR-07 dicabut);
-- - rosok tidak memakai tempat;
-- - batasan per orang: jenis piket yang tidak ia ikuti dan area yang tidak boleh diberikan (CR-13).

-- ---------------------------------------------------------------------------
-- PJ. Kolom is_lead dibiarkan supaya catatan lama tidak hilang, tetapi tidak dipakai lagi.
-- ---------------------------------------------------------------------------
drop index public.chore_assignments_one_lead;
alter table public.chore_assignments alter column is_lead set default false;
comment on column public.chore_assignments.is_lead is 'Tidak dipakai lagi; hanya catatan lama sebelum PJ dihapus.';
comment on column public.chore_duties.is_lead is 'Tidak dipakai lagi; hanya catatan lama sebelum PJ dihapus.';

-- ---------------------------------------------------------------------------
-- Rosok tanpa tempat
-- ---------------------------------------------------------------------------
alter table public.chore_assignments alter column place_id drop not null;
comment on column public.chore_assignments.place_id is 'Null hanya untuk rosok, yang tidak memakai tempat.';
update public.chore_assignments a set place_id = null
  from public.chore_rounds r where r.id = a.round_id and r.kind = 'scrap';
update public.chore_duties set place_id = null where kind = 'scrap' and place_id is not null;
update public.chore_places set is_active = false where kind = 'scrap' and is_active;

-- ---------------------------------------------------------------------------
-- Batasan per orang (CR-13)
-- ---------------------------------------------------------------------------
create table public.chore_limits (
  student_id   uuid primary key references public.students (id) on delete cascade,
  skip_kinds   public.chore_kind[] not null default '{}',
  avoid_places uuid[] not null default '{}',
  updated_at   timestamptz not null default clock_timestamp(),
  constraint chore_limits_not_empty check (cardinality(skip_kinds) + cardinality(avoid_places) > 0)
);
comment on table public.chore_limits is 'Santri yang tidak ikut jenis piket tertentu atau tidak boleh di area tertentu. Alasannya sengaja tidak disimpan, karena bisa berupa data kesehatan (PRV-3).';
comment on column public.chore_limits.avoid_places is 'Hanya area mingguan; isinya diperiksa save_chore_limits().';

create trigger chore_limits_audit after insert or update or delete on public.chore_limits
  for each row execute function public.audit_row_change('student_id');

create or replace function public.set_audit_section()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  case
    when new.table_name in ('nights', 'manual_duties', 'wa_template') then
      new.section := 'security';
    when new.table_name in ('chore_settings', 'chore_places', 'chore_rounds', 'chore_duties', 'chore_limits') then
      new.section := 'cleaning';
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

alter table public.chore_limits enable row level security;
revoke all on public.chore_limits from anon, authenticated;
grant select on public.chore_limits to authenticated;
create policy chore_limits_read on public.chore_limits for select to authenticated
  using ((select public.in_section('cleaning')));

-- p_seen = updated_at yang dilihat admin (null = belum ada), untuk menolak layar usang.
create function public.save_chore_limits(
  p_student uuid, p_skip_kinds public.chore_kind[], p_avoid_places uuid[], p_seen timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seen  timestamptz;
  v_skip  public.chore_kind[];
  v_avoid uuid[];
begin
  perform public._begin_chore_change(true);
  select updated_at into v_seen from public.chore_limits where student_id = p_student;
  if v_seen is distinct from p_seen then
    raise exception 'Pengaturan santri ini baru saja diubah admin lain. Periksa yang terbaru, lalu ulangi kalau masih perlu.'
      using errcode = 'PT409';
  end if;
  select coalesce(array_agg(distinct k), '{}') into v_skip from unnest(p_skip_kinds) k where k is not null;
  select coalesce(array_agg(distinct a), '{}') into v_avoid from unnest(p_avoid_places) a where a is not null;
  if exists (select 1 from unnest(v_avoid) a
             where not exists (select 1 from public.chore_places p where p.id = a and p.kind = 'weekly')) then
    raise exception 'Daftar area baru saja berubah. Muat ulang, lalu ulangi.' using errcode = 'check_violation';
  end if;
  if cardinality(v_skip) + cardinality(v_avoid) = 0 then
    delete from public.chore_limits where student_id = p_student;
    return;
  end if;
  insert into public.chore_limits (student_id, skip_kinds, avoid_places) values (p_student, v_skip, v_avoid)
  on conflict (student_id) do update
    set skip_kinds = excluded.skip_kinds, avoid_places = excluded.avoid_places, updated_at = clock_timestamp();
end;
$$;

create function public._assert_chore_limits(p_round public.chore_rounds, p_students uuid[] default null)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_names text;
begin
  select string_agg(s.nickname, ', ' order by s.nickname) into v_names
  from public.chore_assignments a
  join public.chore_limits l on l.student_id = a.student_id
  join public.students s on s.id = a.student_id
  where a.round_id = p_round.id
    and (p_students is null or a.student_id = any (p_students))
    and (p_round.kind = any (l.skip_kinds) or a.place_id = any (l.avoid_places));
  if v_names is not null then
    raise exception 'Tidak ikut piket ini, atau tidak boleh di areanya, pada %: %.', p_round.starts_on, v_names
      using errcode = 'check_violation';
  end if;
end;
$$;

create or replace function public._assert_chore_people(p_round public.chore_rounds, p_students uuid[] default null)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_names text;
begin
  select string_agg(s.nickname, ', ' order by s.nickname) into v_names
  from public.chore_assignments a
  join public.students s on s.id = a.student_id
  where a.round_id = p_round.id
    and (p_students is null or a.student_id = any (p_students))
    and (s.status <> 'active' or exists (
      select 1 from public.unavailabilities u
      where u.student_id = a.student_id
        and u.starts_on <= p_round.due_on
        and (u.ends_on is null or u.ends_on >= p_round.starts_on)));
  if v_names is not null then
    raise exception 'Sedang berhalangan atau sudah keluar pada %: %.', p_round.starts_on, v_names
      using errcode = 'check_violation';
  end if;

  perform public._assert_chore_limits(p_round, p_students);

  -- CR-04: tidak ada dua piket bergiliran di hari yang sama. Yang mingguan diikuti semua orang.
  if p_round.kind = 'weekly' then
    return;
  end if;
  select string_agg(distinct s.nickname, ', ') into v_names
  from public.chore_assignments a
  join public.students s on s.id = a.student_id
  join public.chore_assignments b on b.student_id = a.student_id
  join public.chore_rounds r on r.id = b.round_id
  where a.round_id = p_round.id
    and (p_students is null or a.student_id = any (p_students))
    and r.status = 'published' and r.kind not in ('weekly', p_round.kind)
    and r.starts_on <= p_round.due_on and r.due_on >= p_round.starts_on;
  if v_names is not null then
    raise exception 'Sudah punya piket lain di hari yang sama pada %: %.', p_round.starts_on, v_names
      using errcode = 'check_violation';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fungsi yang ikut berubah
-- ---------------------------------------------------------------------------
create or replace function public._chore_snapshot(p_round uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('kind', r.kind, 'starts_on', r.starts_on, 'status', r.status,
    'slots', coalesce((select jsonb_agg(jsonb_build_object('place_id', a.place_id, 'student_id', a.student_id)
                        order by a.place_id, a.student_id)
                       from public.chore_assignments a where a.round_id = r.id), '[]'))
  from public.chore_rounds r where r.id = p_round;
$$;

-- Tempat tandon diisi bebas setiap kali, jadi nama yang belum ada langsung didaftarkan.
create or replace function public._named_chore_slots(p_kind public.chore_kind, p_slots jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
begin
  if p_kind <> 'tank' or jsonb_typeof(p_slots) is distinct from 'array' then
    return p_slots;
  end if;
  insert into public.chore_places (kind, name)
  select distinct on (lower(trim(e ->> 'place_name'))) p_kind, trim(e ->> 'place_name')
  from jsonb_array_elements(p_slots) e
  where trim(e ->> 'place_name') <> ''
    and not exists (select 1 from public.chore_places p
      where p.kind = p_kind and p.is_active and lower(trim(p.name)) = lower(trim(e ->> 'place_name')));
  return (
    select jsonb_agg(case when p.id is null then e else e || jsonb_build_object('place_id', p.id) end order by n)
    from jsonb_array_elements(p_slots) with ordinality x (e, n)
    left join public.chore_places p
      on p.kind = p_kind and p.is_active and lower(trim(p.name)) = lower(trim(e ->> 'place_name'))
  );
end;
$$;

create or replace function public._write_chore_slots(p_round public.chore_rounds, p_slots jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_slots jsonb := coalesce(p_slots, '[]');
begin
  if jsonb_typeof(v_slots) <> 'array' or jsonb_array_length(v_slots) = 0 then
    raise exception 'Belum ada yang dibagi.' using errcode = 'check_violation';
  end if;
  if p_round.kind <> 'scrap' and exists (
    select 1 from jsonb_array_elements(v_slots) e
    left join public.chore_places p on p.id = (e ->> 'place_id')::uuid and p.kind = p_round.kind
    where p.id is null
       -- Tempat yang sudah tidak dipakai tetap sah di jadwal lama yang memuatnya.
       or not (p.is_active or exists (select 1 from public.chore_assignments a where a.round_id = p_round.id and a.place_id = p.id))
  ) then
    raise exception 'Daftar tempat baru saja berubah. Buat jadwalnya lagi.' using errcode = 'check_violation';
  end if;
  if (select count(distinct e ->> 'student_id') from jsonb_array_elements(v_slots) e) <> jsonb_array_length(v_slots)
     or p_round.kind = 'bathroom' and (select count(distinct e ->> 'place_id') from jsonb_array_elements(v_slots) e) <> jsonb_array_length(v_slots) then
    raise exception 'Satu orang hanya boleh mendapat satu tempat.' using errcode = 'check_violation';
  end if;
  delete from public.chore_assignments where round_id = p_round.id;
  insert into public.chore_assignments (round_id, place_id, student_id)
  select p_round.id, case when p_round.kind <> 'scrap' then (e ->> 'place_id')::uuid end, (e ->> 'student_id')::uuid
  from jsonb_array_elements(v_slots) e;
end;
$$;

-- Mengubah susunan selain kuras sekaligus. Hanya orang yang baru dimasukkan yang diperiksa izinnya,
-- supaya satu santri yang berhalangan tidak menghalangi perbaikan yang lain.
create or replace function public.revise_chore_round(p_round uuid, p_slots jsonb, p_reason text, p_revision uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round  public.chore_rounds;
  v_old    jsonb;
  v_before uuid[];
  v_added  uuid[];
  v_moved  uuid[];
  v_past   boolean;
begin
  perform public._begin_chore_change();
  v_round := public._chore_round(p_round, p_revision);
  if v_round.kind = 'bathroom' then
    raise exception 'Kuras kamar mandi diubah lewat penggantian orang.' using errcode = 'invalid_parameter_value';
  end if;
  v_past := v_round.due_on < public.today_wib();
  if v_past and not public.is_section_admin('cleaning') then
    raise exception 'Hanya admin yang boleh mengoreksi piket yang sudah lewat.' using errcode = 'insufficient_privilege';
  end if;
  if v_round.status = 'published' and coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  v_old := public._chore_snapshot(p_round);
  select array_agg(student_id) into v_before from public.chore_assignments where round_id = p_round;
  perform public._write_chore_slots(v_round, p_slots);
  if not v_past then
    select coalesce(array_agg(student_id), '{}') into v_added
    from public.chore_assignments where round_id = p_round and student_id <> all (v_before);
    perform public._assert_chore_people(v_round, v_added);
    -- Yang hanya berpindah area tidak diperiksa izinnya, tetapi area barunya tetap harus boleh.
    select coalesce(array_agg(a.student_id), '{}') into v_moved
    from public.chore_assignments a
    where a.round_id = p_round and not exists (
      select 1 from jsonb_array_elements(v_old -> 'slots') o
      where (o ->> 'student_id')::uuid = a.student_id and (o ->> 'place_id')::uuid is not distinct from a.place_id);
    perform public._assert_chore_limits(v_round, v_moved);
  end if;
  update public.chore_rounds set revision = gen_random_uuid() where id = p_round;
  if v_round.status = 'published' then
    perform public._audit_chore(case when v_past then 'CORRECT' else 'REPLACE' end, v_round.starts_on,
      v_old, public._chore_snapshot(p_round), trim(p_reason));
  end if;
end;
$$;

-- p_place_name hanya dipakai tandon; nama yang belum ada langsung didaftarkan.
drop function public.save_chore_duty(uuid, public.chore_kind, uuid, date, uuid, text, boolean, text, timestamptz);
create function public.save_chore_duty(
  p_id uuid, p_kind public.chore_kind, p_student uuid, p_date date, p_place uuid, p_place_name text,
  p_reason text, p_seen timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_place uuid := case when p_kind <> 'scrap' then p_place end;
begin
  perform public._begin_chore_change(true);
  if p_id is not null and coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  if p_date is null or p_date >= public.today_wib() then
    raise exception 'Hanya piket yang sudah lewat yang bisa dicatat.' using errcode = 'check_violation';
  end if;
  if p_date < public.today_wib() - interval '24 months' then
    raise exception 'Tanggalnya terlalu lama. Catatan disimpan paling lama 2 tahun.' using errcode = 'check_violation';
  end if;

  if p_kind = 'tank' and coalesce(trim(p_place_name), '') <> '' then
    v_place := (public._named_chore_slots(p_kind, jsonb_build_array(jsonb_build_object('place_name', p_place_name)))
      -> 0 ->> 'place_id')::uuid;
  end if;
  if v_place is not null and not exists (select 1 from public.chore_places where id = v_place and kind = p_kind) then
    raise exception 'Tempat itu tidak ada di jenis piket ini.' using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from public.chore_assignments a join public.chore_rounds r on r.id = a.round_id
    where a.student_id = p_student and r.kind = p_kind and p_date between r.starts_on and r.due_on
      -- Rancangan yang sudah lewat tidak pernah berlaku.
      and (r.status = 'published' or r.due_on >= public.today_wib())
  ) then
    raise exception 'Piket ini sudah ada di jadwal. Perbaiki lewat menu Riwayat.' using errcode = 'unique_violation';
  end if;
  if exists (select 1 from public.chore_duties
             where student_id = p_student and kind = p_kind and done_on = p_date and id is distinct from p_id) then
    raise exception 'Piket santri ini pada % sudah tercatat.', p_date using errcode = 'unique_violation';
  end if;
  if p_kind = 'bathroom' and exists (
    select 1 from public.chore_duties
    where kind = p_kind and done_on = p_date and place_id = v_place and id is distinct from p_id
  ) then
    raise exception 'Tempat itu pada % sudah tercatat atas nama santri lain.', p_date using errcode = 'unique_violation';
  end if;
  perform set_config('gilir.reason', coalesce(trim(p_reason), ''), true);
  if p_id is null then
    insert into public.chore_duties (kind, student_id, done_on, place_id)
    values (p_kind, p_student, p_date, v_place);
  else
    update public.chore_duties set kind = p_kind, done_on = p_date, place_id = v_place
      where id = p_id and student_id = p_student and updated_at = p_seen;
    if not found then
      raise exception 'Catatan ini baru saja diubah admin lain. Periksa yang terbaru, lalu ulangi kalau masih perlu.'
        using errcode = 'PT409';
    end if;
  end if;
  perform set_config('gilir.reason', '', true);
end;
$$;

-- PRV-3
create or replace function public.apply_retention_policy()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_wib();
begin
  perform set_config('gilir.reason', 'Kebijakan retensi otomatis (PRV-3)', true);

  update public.students
    set nickname = 'Alumni-' || left(id::text, 8), full_name = null
    where status = 'alumni'
      and left_on < v_today - interval '12 months'
      and nickname not like 'Alumni-%';

  -- Batasan piket tidak diperlukan lagi setelah seseorang keluar.
  delete from public.chore_limits l
    using public.students s
    where s.id = l.student_id and s.status = 'alumni';

  delete from public.unavailabilities
    where ends_on is not null and ends_on < v_today - interval '24 months';

  delete from public.manual_duties
    where night_date < v_today - interval '24 months';

  delete from public.nights
    where night_date < v_today - interval '24 months';

  delete from public.chore_duties
    where done_on < v_today - interval '24 months';

  delete from public.chore_rounds
    where starts_on < v_today - interval '24 months';

  alter table public.audit_log disable trigger audit_log_no_update;
  delete from public.audit_log where created_at < now() - interval '24 months';
  alter table public.audit_log enable trigger audit_log_no_update;
end;
$$;

revoke all on function
  public.save_chore_limits(uuid, public.chore_kind[], uuid[], timestamptz),
  public._assert_chore_limits(public.chore_rounds, uuid[]),
  public.save_chore_duty(uuid, public.chore_kind, uuid, date, uuid, text, text, timestamptz)
from public, anon, authenticated;
grant execute on function
  public.save_chore_limits(uuid, public.chore_kind[], uuid[], timestamptz),
  public.save_chore_duty(uuid, public.chore_kind, uuid, date, uuid, text, text, timestamptz)
to authenticated;
