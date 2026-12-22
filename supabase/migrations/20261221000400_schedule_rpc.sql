-- Operasi jadwal atomik (PRD v2 SEC-5, FR-3.5, FR-4). Semua penulisan nights/assignments
-- melewati fungsi ini; klien tidak punya hak INSERT/UPDATE/DELETE langsung.

-- ---------------------------------------------------------------------------
-- Pembantu
-- ---------------------------------------------------------------------------
create function public._require_staff()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Akses ditolak' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- Satu kunci global agar dua pengurus tidak menulis jadwal bersamaan.
create function public._lock_schedule()
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtext('gilir.schedule'));
$$;

/**
 * Validasi aturan keras satu malam (BR-02, BR-10, BR-12, ketersediaan).
 * Mengembalikan daftar pesan pelanggaran; kosong berarti valid.
 */
create function public.night_hard_violations(p_night date)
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
  join public.assignments b
    on b.student_id = a.student_id and b.night_date in (p_night - 1, p_night + 1)
  join public.students s on s.id = a.student_id
  where a.night_date = p_night;
  if v_names is not null then
    v_errors := v_errors || format('Tidak boleh jaga dua malam berturut-turut: %s.', v_names);
  end if;

  return v_errors;
end;
$$;

create function public._assert_valid(p_night date)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_errors text[] := public.night_hard_violations(p_night);
begin
  if cardinality(v_errors) > 0 then
    raise exception '%', array_to_string(v_errors, ' ') using errcode = 'check_violation';
  end if;
end;
$$;

create function public._night_snapshot(p_night date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'night', n.night_date,
    'status', n.status,
    'slots', coalesce(
      (select jsonb_agg(jsonb_build_object('shift', a.shift, 'slot', a.slot, 'student_id', a.student_id)
                        order by a.shift, a.slot)
       from public.assignments a where a.night_date = n.night_date), '[]'::jsonb)
  )
  from public.nights n where n.night_date = p_night;
$$;

create function public._audit_schedule(p_action text, p_night date, p_old jsonb, p_reason text)
returns void
language sql
volatile
set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, table_name, row_key, old_data, new_data, reason)
  values (auth.uid(), p_action, 'nights', p_night::text, p_old, public._night_snapshot(p_night), p_reason);
$$;

-- Menulis ulang isi satu malam dari JSON [{shift, slot, student_id}].
create function public._write_slots(p_night date, p_slots jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  if jsonb_typeof(p_slots) <> 'array' then
    raise exception 'slots harus berupa array' using errcode = 'invalid_parameter_value';
  end if;
  delete from public.assignments where night_date = p_night;
  insert into public.assignments (night_date, shift, slot, student_id)
  select p_night, (e ->> 'shift')::smallint, (e ->> 'slot')::smallint, (e ->> 'student_id')::uuid
  from jsonb_array_elements(p_slots) e;
end;
$$;

-- ---------------------------------------------------------------------------
-- API publik (dipanggil lewat supabase.rpc)
-- ---------------------------------------------------------------------------

/**
 * FR-3.5: simpan draf satu atau beberapa malam sekaligus (atomik).
 * p_drafts: [{night, random_mode, seed, algorithm_version, slots: [{shift, slot, student_id}]}]
 */
create function public.save_drafts(p_drafts jsonb)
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

create function public.delete_draft(p_night date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._require_staff();
  perform public._lock_schedule();
  delete from public.nights where night_date = p_night and status = 'draft';
  if not found then
    raise exception 'Draf malam % tidak ditemukan.', p_night using errcode = 'no_data_found';
  end if;
end;
$$;

/** FR-4.3 / FR-4.4: publikasikan beberapa malam sekaligus, atomik. */
create function public.publish_nights(p_nights date[])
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

  foreach v_night in array p_nights loop
    if v_night < public.today_wib() then
      raise exception 'Malam % sudah lewat dan terkunci (BR-09).', v_night using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.nights where night_date = v_night and status = 'draft') then
      raise exception 'Tidak ada draf untuk malam %.', v_night using errcode = 'no_data_found';
    end if;
    perform public._assert_valid(v_night);

    update public.nights
      set status = 'published', published_at = now(), published_by = auth.uid()
      where night_date = v_night;
    perform public._audit_schedule('PUBLISH', v_night, null, null);
  end loop;
end;
$$;

/** FR-4.3: batalkan publikasi malam yang belum lewat; alasan wajib. */
create function public.unpublish_night(p_night date, p_reason text)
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
  update public.nights
    set status = 'draft', published_at = null, published_by = null
    where night_date = p_night and status = 'published';
  if not found then
    raise exception 'Malam % belum dipublikasikan.', p_night using errcode = 'no_data_found';
  end if;
  perform public._audit_schedule('UNPUBLISH', p_night, v_old, trim(p_reason));
end;
$$;

/** BR-09: koreksi malam yang sudah lewat. Hanya admin dengan MFA; alasan wajib. */
create function public.correct_past_night(p_night date, p_slots jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
begin
  if not public.is_admin_mfa() then
    raise exception 'Hanya admin (dengan MFA) yang boleh mengoreksi jadwal lampau.' using errcode = 'insufficient_privilege';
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

/**
 * FR-1.3: daftarkan pengguna auth yang sudah diundang (via dashboard Supabase) sebagai pengurus.
 */
create function public.add_staff(p_email text, p_full_name text, p_role public.staff_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if not public.is_admin_mfa() then
    raise exception 'Hanya admin (dengan MFA) yang boleh menambah pengurus.' using errcode = 'insufficient_privilege';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Akun dengan email tersebut belum diundang.' using errcode = 'no_data_found';
  end if;
  insert into public.staff (user_id, full_name, role) values (v_user, trim(p_full_name), p_role);
  return v_user;
end;
$$;

grant execute on function
  public.save_drafts(jsonb),
  public.delete_draft(date),
  public.publish_nights(date[]),
  public.unpublish_night(date, text),
  public.correct_past_night(date, jsonb, text),
  public.add_staff(text, text, public.staff_role),
  public.night_hard_violations(date)
to authenticated;
