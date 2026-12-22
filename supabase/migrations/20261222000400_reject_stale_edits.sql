-- Dua pengurus bekerja bersamaan: perubahan dari layar yang sudah usang ditolak, bukan diam-diam
-- menimpa perubahan orang lain (optimistic concurrency). Setiap penulisan isi malam memberi
-- `revision` baru; klien mengirim revisi yang dilihatnya. Parameter revisi boleh kosong agar tab
-- yang masih membuka versi aplikasi lama tetap berfungsi.

alter table public.nights add column revision uuid not null default gen_random_uuid();
comment on column public.nights.revision is 'Berganti setiap isi malam ditulis; dipakai menolak perubahan dari data usang.';

create function public._raise_stale(p_night date)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Jadwal % baru saja diubah pengurus lain. Yang terbaru sudah ditampilkan; periksa dulu, lalu ulangi kalau masih perlu.', p_night
    using errcode = 'PT409';
end;
$$;

-- Dipanggil setelah _lock_schedule(), sehingga tidak ada celah antara memeriksa dan menulis.
create function public._assert_revision(p_night date, p_revision uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_revision is not null and p_revision is distinct from
     (select revision from public.nights where night_date = p_night) then
    perform public._raise_stale(p_night);
  end if;
end;
$$;

create or replace function public._write_slots(p_night date, p_slots jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  if jsonb_typeof(p_slots) <> 'array' then
    raise exception 'slots harus berupa array' using errcode = 'invalid_parameter_value';
  end if;
  update public.nights set revision = gen_random_uuid() where night_date = p_night;
  delete from public.assignments where night_date = p_night;
  insert into public.assignments (night_date, shift, slot, student_id)
  select p_night, (e ->> 'shift')::smallint, (e ->> 'slot')::smallint, (e ->> 'student_id')::uuid
  from jsonb_array_elements(p_slots) e;
end;
$$;

create or replace function public.save_drafts(p_drafts jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d       jsonb;
  v_night date;
begin
  perform public._require_staff();
  perform public._lock_schedule();

  for d in select * from jsonb_array_elements(p_drafts) loop
    v_night := (d ->> 'night')::date;
    if v_night < public.today_wib() then
      raise exception 'Malam % sudah lewat dan terkunci (BR-09).', v_night using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.nights where night_date = v_night and status = 'published') then
      raise exception 'Malam % sudah dipublikasikan; batalkan publikasi dulu.', v_night using errcode = 'check_violation';
    end if;

    if d ? 'base_revision' and (d ->> 'base_revision')::uuid is distinct from
       (select revision from public.nights where night_date = v_night) then
      perform public._raise_stale(v_night);
    end if;

    insert into public.nights (night_date, status, random_mode, seed, algorithm_version)
    values (v_night, 'draft', (d ->> 'random_mode')::boolean, (d ->> 'seed')::bigint, d ->> 'algorithm_version')
    on conflict (night_date) do update
      set random_mode = excluded.random_mode,
          seed = excluded.seed,
          algorithm_version = excluded.algorithm_version,
          created_by = auth.uid();

    perform public._write_slots(v_night, d -> 'slots');
  end loop;

  -- Validasi setelah semua malam tertulis agar aturan antar-malam (BR-02) terlihat utuh.
  for d in select * from jsonb_array_elements(p_drafts) loop
    perform public._assert_valid((d ->> 'night')::date);
  end loop;
end;
$$;

-- Tanda tangan berubah, jadi versi lama dihapus agar tidak ada dua fungsi senama.
drop function public.delete_draft(date);
drop function public.publish_nights(date[]);
drop function public.replace_in_night(date, jsonb, text);
drop function public.correct_past_night(date, jsonb, text);

create function public.delete_draft(p_night date, p_revision uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._require_staff();
  perform public._lock_schedule();
  perform public._assert_revision(p_night, p_revision);
  delete from public.nights where night_date = p_night and status = 'draft';
  if not found then
    raise exception 'Draf malam % tidak ditemukan.', p_night using errcode = 'no_data_found';
  end if;
end;
$$;

create function public.publish_nights(p_nights date[], p_revisions uuid[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night date;
begin
  perform public._require_staff();
  perform public._lock_schedule();

  if cardinality(p_revisions) <> cardinality(p_nights) then
    raise exception 'Jumlah versi tidak sama dengan jumlah malam.' using errcode = 'invalid_parameter_value';
  end if;

  foreach v_night in array p_nights loop
    if v_night < public.today_wib() then
      raise exception 'Malam % sudah lewat dan terkunci (BR-09).', v_night using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.nights where night_date = v_night and status = 'draft') then
      raise exception 'Tidak ada draf untuk malam %.', v_night using errcode = 'no_data_found';
    end if;
    perform public._assert_revision(v_night, p_revisions[array_position(p_nights, v_night)]);
    perform public._assert_valid(v_night);

    update public.nights
      set status = 'published', published_at = now(), published_by = auth.uid()
      where night_date = v_night;
    perform public._audit_schedule('PUBLISH', v_night, null, null);
  end loop;
end;
$$;

create function public.replace_in_night(p_night date, p_slots jsonb, p_reason text, p_revision uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old   jsonb;
  v_names text;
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

  select string_agg(s.nickname, ', ') into v_names
  from public.assignments a
  join public.students s on s.id = a.student_id
  where a.night_date = p_night
    and not (v_old -> 'slots') @> jsonb_build_array(jsonb_build_object('student_id', a.student_id))
    and (
      s.status <> 'active'
      or exists (
        select 1 from public.unavailabilities u
        where u.student_id = a.student_id
          and u.starts_on <= p_night
          and (u.ends_on is null or u.ends_on >= p_night))
      or exists (
        select 1 from public.assignments b
        where b.student_id = a.student_id and b.night_date in (p_night - 1, p_night + 1))
    );
  if v_names is not null then
    raise exception 'Tidak bisa jaga malam itu (berhalangan, sudah keluar, atau jaga berturut-turut): %.', v_names
      using errcode = 'check_violation';
  end if;

  if v_old ->> 'status' = 'published' then
    perform public._audit_schedule('REPLACE', p_night, v_old, trim(p_reason));
  end if;
end;
$$;

create function public.correct_past_night(p_night date, p_slots jsonb, p_reason text, p_revision uuid default null)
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
  perform public._assert_revision(p_night, p_revision);
  perform public._write_slots(p_night, p_slots);
  perform public._assert_valid(p_night);
  perform public._audit_schedule('CORRECT', p_night, v_old, trim(p_reason));
end;
$$;

revoke all on function
  public._raise_stale(date),
  public._assert_revision(date, uuid)
from public, anon, authenticated;
revoke all on function
  public.delete_draft(date, uuid),
  public.publish_nights(date[], uuid[]),
  public.replace_in_night(date, jsonb, text, uuid),
  public.correct_past_night(date, jsonb, text, uuid)
from public, anon;
grant execute on function
  public.delete_draft(date, uuid),
  public.publish_nights(date[], uuid[]),
  public.replace_in_night(date, jsonb, text, uuid),
  public.correct_past_night(date, jsonb, text, uuid)
to authenticated;
