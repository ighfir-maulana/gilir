-- FR-4.6: ganti santri di malam yang belum lewat dalam satu langkah, tanpa mencabut publikasi.
-- Hanya santri yang BARU masuk yang diperiksa ketat: bila dua santri berhalangan di malam yang
-- sama, keduanya bisa diganti satu per satu tanpa saling memblokir.

create function public.replace_in_night(p_night date, p_slots jsonb, p_reason text)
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

revoke all on function public.replace_in_night(date, jsonb, text) from public, anon;
grant execute on function public.replace_in_night(date, jsonb, text) to authenticated;
