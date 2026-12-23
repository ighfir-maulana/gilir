-- Catatan piket kebersihan per orang, padanan manual_duties untuk sie kebersihan.
--
-- Melengkapi record_past_chore() yang mencatat satu kelompok sekaligus. Gilirannya tetap dihitung,
-- tidak pernah disimpan sebagai angka. Seseorang hanya punya satu sumber per jenis piket per
-- tanggal: jadwal ATAU catatan, sehingga giliran tidak mungkin terhitung dua kali.

create table public.chore_duties (
  id         uuid primary key default gen_random_uuid(),
  kind       public.chore_kind not null,
  student_id uuid not null references public.students (id),
  done_on    date not null,
  place_id   uuid references public.chore_places (id),
  is_lead    boolean not null default false,
  created_by uuid not null default auth.uid() references public.staff (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chore_duties_one_per_day unique (student_id, kind, done_on),
  constraint chore_duties_lead_weekly check (kind = 'weekly' or not is_lead)
);
comment on table public.chore_duties is 'Piket kebersihan per orang yang tidak ada di jadwal. Hanya ditulis lewat fungsi, hanya oleh admin kebersihan.';
comment on column public.chore_duties.place_id is 'Null = tempatnya tidak diingat; gilirannya tetap dihitung.';
create index chore_duties_day_idx on public.chore_duties (kind, done_on);

create trigger chore_duties_touch before update on public.chore_duties
  for each row execute function public.touch_updated_at();
create trigger chore_duties_audit after insert or update or delete on public.chore_duties
  for each row execute function public.audit_row_change('id');

create or replace function public.set_audit_section()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  case
    when new.table_name in ('nights', 'manual_duties', 'wa_template') then
      new.section := 'security';
    when new.table_name in ('chore_settings', 'chore_places', 'chore_rounds', 'chore_duties') then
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

alter table public.chore_duties enable row level security;
revoke all on public.chore_duties from anon, authenticated;
grant select on public.chore_duties to authenticated;
create policy chore_duties_read on public.chore_duties for select to authenticated
  using ((select public.in_section('cleaning')));

-- p_id null = catatan baru. p_seen = updated_at yang dilihat admin, untuk menolak layar usang.
-- p_place_name dipakai tandon dan rosok; nama yang belum ada langsung didaftarkan.
create function public.save_chore_duty(
  p_id uuid, p_kind public.chore_kind, p_student uuid, p_date date, p_place uuid, p_place_name text,
  p_is_lead boolean, p_reason text, p_seen timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_place uuid := p_place;
  v_lead  boolean := p_kind = 'weekly' and coalesce(p_is_lead, false);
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

  if p_kind in ('tank', 'scrap') and coalesce(trim(p_place_name), '') <> '' then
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
  if v_lead and exists (
    select 1 from public.chore_duties
    where kind = p_kind and done_on = p_date and place_id = v_place and is_lead and id is distinct from p_id
    union all
    select 1 from public.chore_assignments a join public.chore_rounds r on r.id = a.round_id
    where r.kind = p_kind and r.status = 'published' and r.starts_on = p_date and a.place_id = v_place and a.is_lead
  ) then
    raise exception 'Area itu pada % sudah punya PJ.', p_date using errcode = 'unique_violation';
  end if;

  perform set_config('gilir.reason', coalesce(trim(p_reason), ''), true);
  if p_id is null then
    insert into public.chore_duties (kind, student_id, done_on, place_id, is_lead)
    values (p_kind, p_student, p_date, v_place, v_lead);
  else
    update public.chore_duties set kind = p_kind, done_on = p_date, place_id = v_place, is_lead = v_lead
      where id = p_id and student_id = p_student and updated_at = p_seen;
    if not found then
      raise exception 'Catatan ini baru saja diubah admin lain. Periksa yang terbaru, lalu ulangi kalau masih perlu.'
        using errcode = 'PT409';
    end if;
  end if;
  perform set_config('gilir.reason', '', true);
end;
$$;

create function public.delete_chore_duty(p_id uuid, p_reason text, p_seen timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._begin_chore_change(true);
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  perform set_config('gilir.reason', trim(p_reason), true);
  delete from public.chore_duties where id = p_id and updated_at = p_seen;
  if not found then
    raise exception 'Catatan ini baru saja diubah admin lain. Periksa yang terbaru, lalu ulangi kalau masih perlu.'
      using errcode = 'PT409';
  end if;
  perform set_config('gilir.reason', '', true);
end;
$$;

-- Arah sebaliknya: orang yang piketnya sudah tercatat tidak bisa masuk jadwal di tanggal yang sama.
create function public.reject_recorded_chore()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_name text;
begin
  select s.nickname into v_name
  from public.chore_rounds r
  join public.chore_duties d on d.kind = r.kind and d.student_id = new.student_id
    and d.done_on between r.starts_on and r.due_on
  join public.students s on s.id = d.student_id
  where r.id = new.round_id
  limit 1;
  if v_name is not null then
    raise exception 'Piket % sudah tercatat di tanggal itu. Hapus dulu catatannya dari menu Santri.', v_name
      using errcode = 'unique_violation';
  end if;
  return new;
end;
$$;
create trigger chore_assignments_not_recorded before insert or update on public.chore_assignments
  for each row execute function public.reject_recorded_chore();

-- PRV-3: ikut dihapus setelah 24 bulan.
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
  public.save_chore_duty(uuid, public.chore_kind, uuid, date, uuid, text, boolean, text, timestamptz),
  public.delete_chore_duty(uuid, text, timestamptz), public.reject_recorded_chore()
from public, anon, authenticated;
grant execute on function
  public.save_chore_duty(uuid, public.chore_kind, uuid, date, uuid, text, boolean, text, timestamptz),
  public.delete_chore_duty(uuid, text, timestamptz)
to authenticated;
