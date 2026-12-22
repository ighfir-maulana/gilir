-- FR-2.4: jaga yang terjadi di luar aplikasi, dan FR-5.1: teks pengumuman pertama.
--
-- "Jaga terakhir" tetap dihitung, tidak pernah disimpan sebagai angka (BR-08). Yang bisa ditambah,
-- diubah, dan dihapus admin adalah catatannya. Satu malam hanya punya satu sumber: jadwal sah ATAU
-- catatan manual, sehingga giliran tidak mungkin terhitung dua kali.

create table public.manual_duties (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id),
  night_date date not null,
  shift      smallint not null references public.shift_definitions (shift),
  created_by uuid not null default auth.uid() references public.staff (user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint manual_duties_one_per_night unique (student_id, night_date)
);
comment on table public.manual_duties is 'Jaga di malam yang tidak punya jadwal sah di aplikasi. Hanya ditulis lewat fungsi, hanya oleh admin.';
create index manual_duties_night_idx on public.manual_duties (night_date);

create trigger manual_duties_touch before update on public.manual_duties
  for each row execute function public.touch_updated_at();
create trigger manual_duties_audit after insert or update or delete on public.manual_duties
  for each row execute function public.audit_row_change('id');

alter table public.manual_duties enable row level security;
grant select on public.manual_duties to authenticated;
create policy manual_duties_read on public.manual_duties for select to authenticated
  using ((select public.is_staff()));

create or replace view public.student_stats with (security_invoker = true) as
with duties as (
  select a.student_id, a.night_date, a.shift
  from public.assignments a
  join public.nights n on n.night_date = a.night_date
  where n.status = 'published'
  union all
  select m.student_id, m.night_date, m.shift from public.manual_duties m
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
left join duties p on p.student_id = s.id
group by s.id;

-- p_id null = catatan baru. p_seen = updated_at yang dilihat admin, untuk menolak layar usang.
create function public.save_manual_duty(
  p_id uuid, p_student uuid, p_night date, p_shift smallint, p_reason text, p_seen timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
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

create function public.delete_manual_duty(p_id uuid, p_reason text, p_seen timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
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

-- ---------------------------------------------------------------------------
-- Aturan jadwal ikut memperhitungkan catatan manual
-- ---------------------------------------------------------------------------
create or replace function public.night_hard_violations(p_night date)
returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_errors text[] := '{}';
  v_count  int;
  v_names  text;
begin
  select count(*) into v_count from public.assignments where night_date = p_night;
  if v_count <> 6 then
    v_errors := v_errors || format('Malam %s harus berisi tepat 6 santri (sekarang %s).', p_night, v_count);
  end if;

  select string_agg(s.nickname, ', ') into v_names
  from public.assignments a join public.students s on s.id = a.student_id
  where a.night_date = p_night and s.status <> 'active';
  if v_names is not null then
    v_errors := v_errors || format('Santri tidak aktif: %s.', v_names);
  end if;

  select string_agg(s.nickname, ', ') into v_names
  from public.assignments a join public.students s on s.id = a.student_id
  where a.night_date = p_night
    and exists (
      select 1 from public.unavailabilities u
      where u.student_id = a.student_id
        and u.starts_on <= p_night
        and (u.ends_on is null or u.ends_on >= p_night)
    );
  if v_names is not null then
    v_errors := v_errors || format('Santri sedang izin/cuti/sakit: %s.', v_names);
  end if;

  select string_agg(distinct s.nickname, ', ') into v_names
  from public.assignments a
  join (select student_id, night_date from public.assignments
        union all select student_id, night_date from public.manual_duties) b
    on b.student_id = a.student_id and b.night_date in (p_night - 1, p_night + 1)
  join public.students s on s.id = a.student_id
  where a.night_date = p_night;
  if v_names is not null then
    v_errors := v_errors || format('Tidak boleh jaga dua malam berturut-turut: %s.', v_names);
  end if;

  return v_errors;
end;
$$;

-- Hanya santri yang BARU masuk yang diperiksa; yang sudah terjadwal tidak memblokir penggantian
-- lain. Untuk malam lampau, santri yang sekarang sudah keluar tetap sah tercatat pernah jaga.
create function public._assert_incoming(p_night date, p_old jsonb)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_names text;
begin
  select string_agg(s.nickname, ', ') into v_names
  from public.assignments a
  join public.students s on s.id = a.student_id
  where a.night_date = p_night
    and not (p_old -> 'slots') @> jsonb_build_array(jsonb_build_object('student_id', a.student_id))
    and (
      (s.status <> 'active' and p_night >= public.today_wib())
      or exists (
        select 1 from public.unavailabilities u
        where u.student_id = a.student_id
          and u.starts_on <= p_night
          and (u.ends_on is null or u.ends_on >= p_night))
      or exists (
        select 1 from public.assignments b
        where b.student_id = a.student_id and b.night_date in (p_night - 1, p_night + 1))
      or exists (
        select 1 from public.manual_duties m
        where m.student_id = a.student_id and m.night_date in (p_night - 1, p_night + 1))
    );
  if v_names is not null then
    raise exception 'Tidak bisa jaga malam itu (berhalangan, sudah keluar, atau jaga berturut-turut): %.', v_names
      using errcode = 'check_violation';
  end if;
end;
$$;

create or replace function public.replace_in_night(p_night date, p_slots jsonb, p_reason text, p_revision uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
begin
  perform public._require_staff();
  perform public._lock_schedule();
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  if p_night < public.today_wib() then
    raise exception 'Malam % sudah lewat dan terkunci (BR-09).', p_night using errcode = 'check_violation';
  end if;

  v_old := public._night_snapshot(p_night);
  if v_old is null then
    raise exception 'Jadwal malam % tidak ditemukan.', p_night using errcode = 'no_data_found';
  end if;

  perform public._assert_revision(p_night, p_revision);
  perform public._write_slots(p_night, p_slots);

  -- Kunci utama dan batasan kolom menjamin shift/slot sah dan tidak ganda; 6 baris = lengkap.
  if (select count(*) from public.assignments where night_date = p_night) <> 6 then
    raise exception 'Setiap shift harus diisi tepat 2 santri.' using errcode = 'check_violation';
  end if;

  perform public._assert_incoming(p_night, v_old);

  if v_old ->> 'status' = 'published' then
    perform public._audit_schedule('REPLACE', p_night, v_old, trim(p_reason));
  end if;
end;
$$;

create or replace function public.correct_past_night(p_night date, p_slots jsonb, p_reason text, p_revision uuid default null)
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

  alter table public.audit_log disable trigger audit_log_no_update;
  delete from public.audit_log where created_at < now() - interval '24 months';
  alter table public.audit_log enable trigger audit_log_no_update;
end;
$$;

-- ---------------------------------------------------------------------------
-- Teks pengumuman: sebelumnya hanya bisa diubah, sehingga teks pertama tidak pernah tersimpan.
-- ---------------------------------------------------------------------------
create function public.save_wa_template(p_body text, p_seen timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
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
drop policy template_admin_update on public.wa_template;
revoke update on public.wa_template from authenticated;

revoke all on function public._assert_incoming(date, jsonb) from public, anon, authenticated;
revoke all on function
  public.save_manual_duty(uuid, uuid, date, smallint, text, timestamptz),
  public.delete_manual_duty(uuid, text, timestamptz),
  public.save_wa_template(text, timestamptz)
from public, anon;
grant execute on function
  public.save_manual_duty(uuid, uuid, date, smallint, text, timestamptz),
  public.delete_manual_duty(uuid, text, timestamptz),
  public.save_wa_template(text, timestamptz)
to authenticated;
