-- Piket kebersihan (docs/product/prd-cleaning.md): kuras kamar mandi, bersih-bersih mingguan,
-- dan dua piket sesuai keadaan (tandon dan rosok).
-- Seperti jadwal jaga (ADR 0002), isi putaran hanya berubah lewat fungsi; klien cukup membaca.

-- Tiap jenis punya antrean sendiri (CR-01). tank = tandon, scrap = rosok.
create type public.chore_kind as enum ('bathroom', 'weekly', 'tank', 'scrap');

create table public.chore_settings (
  kind          public.chore_kind primary key,
  start_weekday smallint not null default 6 check (start_weekday between 0 and 6),
  due_days      smallint not null default 1 check (due_days between 0 and 6),
  due_time      time not null default '21:00',
  template      text check (length(template) <= 10000),
  updated_by    uuid references public.staff (user_id),
  updated_at    timestamptz not null default now()
);
comment on column public.chore_settings.start_weekday is '0 = Minggu, 6 = Sabtu.';
comment on column public.chore_settings.due_days is 'Batas waktu dihitung dari hari mulai; paling lama 6 hari supaya putaran mingguan tidak tumpang tindih.';
insert into public.chore_settings (kind) values ('bathroom');
-- Selain kuras, semuanya selesai di hari yang sama. Hari mulai tandon dan rosok tidak dipakai.
insert into public.chore_settings (kind, start_weekday, due_days, due_time) values
  ('weekly', 5, 0, '23:59'), ('tank', 0, 0, '23:59'), ('scrap', 0, 0, '23:59');

create table public.chore_places (
  id         uuid primary key default gen_random_uuid(),
  kind       public.chore_kind not null,
  name       text not null check (length(trim(name)) between 1 and 60),
  sort_order int not null default 0,
  is_active  boolean not null default true,
  people     smallint not null default 1 check (people between 1 and 30),
  note       text check (length(note) <= 300),
  is_scrap   boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chore_places_bathroom_one_person check (kind <> 'bathroom' or people = 1),
  constraint chore_places_scrap_area check (kind = 'weekly' or not is_scrap)
);
comment on column public.chore_places.people is 'Jumlah orang yang biasa; pembagi menyesuaikannya dengan jumlah yang hadir.';
comment on column public.chore_places.is_scrap is 'Area mingguan yang mengisi antrean rosok (CR-12).';
comment on column public.chore_places.note is 'Catatan untuk area ini di pengumuman.';
create unique index chore_places_active_name_uq on public.chore_places (kind, lower(trim(name))) where is_active;

create table public.chore_rounds (
  id                uuid primary key default gen_random_uuid(),
  kind              public.chore_kind not null,
  starts_on         date not null,
  due_on            date not null,
  due_time          time not null,
  status            public.schedule_status not null default 'draft',
  seed              bigint,
  algorithm_version text not null,
  revision          uuid not null default gen_random_uuid(),
  published_at      timestamptz,
  published_by      uuid references public.staff (user_id),
  created_by        uuid not null default auth.uid() references public.staff (user_id),
  created_at        timestamptz not null default now(),
  constraint chore_rounds_one_per_date unique (kind, starts_on),
  constraint chore_rounds_due check (due_on >= starts_on),
  constraint chore_rounds_published check ((status = 'published') = (published_at is not null))
);
comment on column public.chore_rounds.algorithm_version is '"manual" untuk piket lampau yang dicatat pengurus.';

create table public.chore_assignments (
  round_id   uuid not null references public.chore_rounds (id) on delete cascade,
  place_id   uuid not null references public.chore_places (id),
  student_id uuid not null references public.students (id),
  is_lead    boolean not null default true,
  primary key (round_id, student_id)
);
comment on column public.chore_assignments.is_lead is 'Penanggung jawab (PJ) tempat itu (CR-07). Di kuras kamar mandi satu-satunya orang adalah PJ-nya. Di tandon dan rosok hanya penanda orang pertama dan tidak ditampilkan.';
create unique index chore_assignments_one_lead on public.chore_assignments (round_id, place_id) where is_lead;
create index chore_assignments_student_idx on public.chore_assignments (student_id);

create trigger chore_settings_touch before update on public.chore_settings
  for each row execute function public.touch_updated_at();
create trigger chore_settings_updated_by before update on public.chore_settings
  for each row execute function public.set_template_updated_by();
create trigger chore_places_touch before update on public.chore_places
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Catatan perubahan
-- ---------------------------------------------------------------------------
create or replace function public.set_audit_section()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  case
    when new.table_name in ('nights', 'manual_duties', 'wa_template') then
      new.section := 'security';
    when new.table_name in ('chore_settings', 'chore_places', 'chore_rounds') then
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
create trigger chore_settings_audit after update on public.chore_settings
  for each row execute function public.audit_row_change('kind');
create trigger chore_places_audit after insert or update on public.chore_places
  for each row execute function public.audit_row_change('id');

-- ---------------------------------------------------------------------------
-- Hak akses: hanya sie kebersihan
-- ---------------------------------------------------------------------------
alter table public.chore_settings enable row level security;
alter table public.chore_places enable row level security;
alter table public.chore_rounds enable row level security;
alter table public.chore_assignments enable row level security;

revoke all on public.chore_settings, public.chore_places, public.chore_rounds, public.chore_assignments
  from anon, authenticated;
grant select on public.chore_settings, public.chore_places, public.chore_rounds, public.chore_assignments
  to authenticated;
grant update (start_weekday, due_days, due_time, template) on public.chore_settings to authenticated;
grant insert (kind, name, sort_order, people, note, is_scrap),
  update (name, sort_order, is_active, people, note, is_scrap) on public.chore_places to authenticated;

create policy chore_settings_read on public.chore_settings for select to authenticated
  using ((select public.in_section('cleaning')));
create policy chore_settings_update on public.chore_settings for update to authenticated
  using ((select public.is_section_admin('cleaning'))) with check ((select public.is_section_admin('cleaning')));
create policy chore_places_read on public.chore_places for select to authenticated
  using ((select public.in_section('cleaning')));
create policy chore_places_insert on public.chore_places for insert to authenticated
  with check ((select public.is_section_admin('cleaning')));
create policy chore_places_update on public.chore_places for update to authenticated
  using ((select public.is_section_admin('cleaning'))) with check ((select public.is_section_admin('cleaning')));
create policy chore_rounds_read on public.chore_rounds for select to authenticated
  using ((select public.in_section('cleaning')));
create policy chore_assignments_read on public.chore_assignments for select to authenticated
  using ((select public.in_section('cleaning')));

-- ---------------------------------------------------------------------------
-- Pembantu
-- ---------------------------------------------------------------------------
create function public._begin_chore_change(p_admin_only boolean default false)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  if not public.in_section('cleaning') then
    raise exception 'Akses ditolak' using errcode = 'insufficient_privilege';
  end if;
  if p_admin_only and not public.is_section_admin('cleaning') then
    raise exception 'Hanya admin yang boleh melakukan ini.' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('gilir.chores'));
end;
$$;

-- Dipanggil setelah _begin_chore_change(), sehingga tidak ada celah antara memeriksa dan menulis.
create function public._chore_round(p_round uuid, p_revision uuid)
returns public.chore_rounds
language plpgsql
stable
set search_path = ''
as $$
declare
  v_round public.chore_rounds;
begin
  select * into v_round from public.chore_rounds where id = p_round;
  if v_round.id is null or v_round.revision is distinct from p_revision then
    raise exception 'Jadwal ini baru saja diubah pengurus lain. Yang terbaru sudah ditampilkan; periksa dulu, lalu ulangi kalau masih perlu.'
      using errcode = 'PT409';
  end if;
  return v_round;
end;
$$;

create function public._chore_snapshot(p_round uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('kind', r.kind, 'starts_on', r.starts_on, 'status', r.status,
    'slots', coalesce((select jsonb_agg(jsonb_build_object('place_id', a.place_id, 'student_id', a.student_id, 'is_lead', a.is_lead)
                        order by a.place_id, a.is_lead desc, a.student_id)
                       from public.chore_assignments a where a.round_id = r.id), '[]'))
  from public.chore_rounds r where r.id = p_round;
$$;

create function public._audit_chore(p_action text, p_date date, p_old jsonb, p_new jsonb, p_reason text)
returns void
language sql
volatile
set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, table_name, row_key, old_data, new_data, reason)
  values (auth.uid(), p_action, 'chore_rounds', p_date::text, p_old, p_new, p_reason);
$$;

-- CR-02: berhalangan di hari mana pun antara mulai dan batas waktu = dilewati. Ia tidak dirugikan,
-- karena tetap di depan antrean untuk putaran berikutnya (CR-03).
create function public._assert_chore_people(p_round public.chore_rounds, p_students uuid[] default null)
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

-- Tempat tandon dan rosok diisi bebas setiap kali, jadi nama yang belum ada langsung didaftarkan.
-- Pemanggilnya sudah memegang kunci dari _begin_chore_change().
create function public._named_chore_slots(p_kind public.chore_kind, p_slots jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
begin
  if p_kind not in ('tank', 'scrap') or jsonb_typeof(p_slots) is distinct from 'array' then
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

create function public._write_chore_slots(p_round public.chore_rounds, p_slots jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_slots jsonb := coalesce(p_slots, '[]');
begin
  if jsonb_typeof(v_slots) <> 'array' or jsonb_array_length(v_slots) = 0 then
    raise exception 'Belum ada tempat yang dibagi.' using errcode = 'check_violation';
  end if;
  if exists (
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
  if exists (
    select 1 from jsonb_array_elements(v_slots) e
    group by e ->> 'place_id'
    having count(*) filter (where coalesce((e ->> 'is_lead')::boolean, true)) <> 1
  ) then
    raise exception 'Setiap area harus punya satu PJ.' using errcode = 'check_violation';
  end if;
  delete from public.chore_assignments where round_id = p_round.id;
  insert into public.chore_assignments (round_id, place_id, student_id, is_lead)
  select p_round.id, (e ->> 'place_id')::uuid, (e ->> 'student_id')::uuid, coalesce((e ->> 'is_lead')::boolean, true)
  from jsonb_array_elements(v_slots) e;
end;
$$;

-- ---------------------------------------------------------------------------
-- Operasi
-- ---------------------------------------------------------------------------
-- p_rounds: [{starts_on, base_revision, seed, algorithm_version, slots: [{place_id, student_id, is_lead}]}]
-- Untuk tandon dan rosok, slots boleh memakai place_name sebagai ganti place_id.
create function public.save_chore_drafts(p_kind public.chore_kind, p_rounds jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d       jsonb;
  v_date  date;
  v_old   public.chore_rounds;
  v_round public.chore_rounds;
  v_set   public.chore_settings;
begin
  perform public._begin_chore_change();
  select * into v_set from public.chore_settings where kind = p_kind;

  for d in select * from jsonb_array_elements(p_rounds) loop
    v_date := (d ->> 'starts_on')::date;
    if v_date is null or v_date < public.today_wib() then
      raise exception 'Tanggal % sudah lewat.', v_date using errcode = 'check_violation';
    end if;
    select * into v_old from public.chore_rounds where kind = p_kind and starts_on = v_date;
    if v_old.status = 'published' then
      raise exception 'Jadwal % sudah disahkan.', v_date using errcode = 'check_violation';
    end if;
    if v_old.revision is distinct from (d ->> 'base_revision')::uuid then
      raise exception 'Jadwal % baru saja diubah pengurus lain. Yang terbaru sudah ditampilkan; periksa dulu, lalu ulangi kalau masih perlu.', v_date
        using errcode = 'PT409';
    end if;
    delete from public.chore_rounds where id = v_old.id;
    insert into public.chore_rounds (kind, starts_on, due_on, due_time, seed, algorithm_version)
    values (p_kind, v_date, v_date + v_set.due_days, v_set.due_time, (d ->> 'seed')::bigint, d ->> 'algorithm_version')
    returning * into v_round;
    perform public._write_chore_slots(v_round, public._named_chore_slots(p_kind, d -> 'slots'));
    perform public._assert_chore_people(v_round);
  end loop;
end;
$$;

create function public.publish_chore_rounds(p_rounds uuid[], p_revisions uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round public.chore_rounds;
begin
  perform public._begin_chore_change();
  if cardinality(p_rounds) is distinct from cardinality(p_revisions) then
    raise exception 'Jumlah versi tidak sama dengan jumlah jadwal.' using errcode = 'invalid_parameter_value';
  end if;
  for i in 1 .. cardinality(p_rounds) loop
    v_round := public._chore_round(p_rounds[i], p_revisions[i]);
    if v_round.status = 'published' then
      raise exception 'Jadwal % sudah disahkan.', v_round.starts_on using errcode = 'check_violation';
    end if;
    if v_round.due_on < public.today_wib() then
      raise exception 'Jadwal % sudah lewat batas waktunya.', v_round.starts_on using errcode = 'check_violation';
    end if;
    perform public._assert_chore_people(v_round);
    update public.chore_rounds
      set status = 'published', published_at = now(), published_by = auth.uid()
      where id = v_round.id;
    perform public._audit_chore('PUBLISH', v_round.starts_on, null, public._chore_snapshot(v_round.id), null);
  end loop;
end;
$$;

-- Ganti orang di satu tempat. Kalau penggantinya sudah bertugas di putaran yang sama, keduanya
-- bertukar tempat. Yang digantikan tetap di depan antrean, karena giliran ini tidak tercatat (CR-03).
-- p_later_round: putaran berikutnya yang memuat si pengganti. Bila diisi, keduanya bertukar GILIRAN,
-- sehingga yang berhalangan membayar gilirannya di sana walau jadwalnya sudah telanjur dibuat.
create function public.replace_in_chore(
  p_round uuid, p_place uuid, p_student uuid, p_reason text, p_revision uuid,
  p_later_round uuid default null, p_later_revision uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round public.chore_rounds;
  v_old   jsonb;
  v_from  uuid;
  v_other uuid;
  v_past  boolean;
  v_later public.chore_rounds;
  v_later_old jsonb;
begin
  perform public._begin_chore_change();
  v_round := public._chore_round(p_round, p_revision);
  if v_round.kind <> 'bathroom' then
    raise exception 'Jadwal ini diubah lewat penyesuaian area.' using errcode = 'invalid_parameter_value';
  end if;
  v_past := v_round.due_on < public.today_wib();
  if v_past and not public.is_section_admin('cleaning') then
    raise exception 'Hanya admin yang boleh mengoreksi piket yang sudah lewat.' using errcode = 'insufficient_privilege';
  end if;
  if v_round.status = 'published' and coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
  end if;
  select student_id into v_from from public.chore_assignments where round_id = p_round and place_id = p_place;
  if v_from is null or p_student is null or v_from = p_student then
    raise exception 'Pilih pengganti yang lain.' using errcode = 'check_violation';
  end if;

  v_old := public._chore_snapshot(p_round);
  select place_id into v_other from public.chore_assignments where round_id = p_round and student_id = p_student;
  delete from public.chore_assignments where round_id = p_round and place_id in (p_place, v_other);
  insert into public.chore_assignments (round_id, place_id, student_id) values (p_round, p_place, p_student);
  if v_other is not null then
    insert into public.chore_assignments (round_id, place_id, student_id) values (p_round, v_other, v_from);
  elsif not v_past then
    perform public._assert_chore_people(v_round, array[p_student]);
  end if;
  update public.chore_rounds set revision = gen_random_uuid() where id = p_round;

  if v_round.status = 'published' then
    perform public._audit_chore(case when v_past then 'CORRECT' else 'REPLACE' end, v_round.starts_on,
      v_old, public._chore_snapshot(p_round), trim(p_reason));
  end if;

  if p_later_round is null then
    return;
  end if;
  v_later := public._chore_round(p_later_round, p_later_revision);
  if v_past or v_other is not null or v_later.kind <> v_round.kind or v_later.starts_on <= v_round.starts_on then
    raise exception 'Giliran hanya bisa ditukar dengan jadwal berikutnya.' using errcode = 'check_violation';
  end if;
  v_later_old := public._chore_snapshot(p_later_round);
  update public.chore_assignments set student_id = v_from where round_id = p_later_round and student_id = p_student;
  if not found then
    raise exception 'Penggantinya tidak terjadwal di tanggal itu.' using errcode = 'check_violation';
  end if;
  perform public._assert_chore_people(v_later, array[v_from]);
  update public.chore_rounds set revision = gen_random_uuid() where id = p_later_round;
  if v_later.status = 'published' then
    perform public._audit_chore('REPLACE', v_later.starts_on, v_later_old, public._chore_snapshot(p_later_round), trim(p_reason));
  end if;
end;
$$;

-- Mengubah susunan selain kuras sekaligus: menukar, memindah, mengganti PJ, memasukkan, atau
-- mengeluarkan orang. Hanya orang yang baru dimasukkan yang diperiksa izinnya, supaya satu
-- santri yang berhalangan tidak menghalangi perbaikan yang lain.
create function public.revise_chore_round(p_round uuid, p_slots jsonb, p_reason text, p_revision uuid)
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
  end if;
  update public.chore_rounds set revision = gen_random_uuid() where id = p_round;
  if v_round.status = 'published' then
    perform public._audit_chore(case when v_past then 'CORRECT' else 'REPLACE' end, v_round.starts_on,
      v_old, public._chore_snapshot(p_round), trim(p_reason));
  end if;
end;
$$;

-- Rancangan boleh dihapus siapa pun di sie ini; yang sudah sah hanya oleh admin, dengan alasan.
create function public.delete_chore_round(p_round uuid, p_reason text, p_revision uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round public.chore_rounds;
begin
  perform public._begin_chore_change();
  v_round := public._chore_round(p_round, p_revision);
  if v_round.status = 'published' then
    if not public.is_section_admin('cleaning') then
      raise exception 'Hanya admin yang boleh menghapus jadwal yang sudah sah.' using errcode = 'insufficient_privilege';
    end if;
    if coalesce(length(trim(p_reason)), 0) < 3 then
      raise exception 'Alasan wajib diisi.' using errcode = 'invalid_parameter_value';
    end if;
    perform public._audit_chore('DELETE', v_round.starts_on, public._chore_snapshot(p_round), null, trim(p_reason));
  end if;
  delete from public.chore_rounds where id = p_round;
end;
$$;

-- Piket sebelum aplikasi dipakai, supaya antreannya tidak mulai dari nol. Boleh diisi sebagian.
create function public.record_past_chore(p_kind public.chore_kind, p_date date, p_slots jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round public.chore_rounds;
  v_set   public.chore_settings;
begin
  perform public._begin_chore_change(true);
  if p_date is null or p_date >= public.today_wib() then
    raise exception 'Hanya piket yang sudah lewat yang bisa dicatat.' using errcode = 'check_violation';
  end if;
  if p_date < public.today_wib() - interval '24 months' then
    raise exception 'Tanggalnya terlalu lama. Catatan disimpan paling lama 2 tahun.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.chore_rounds where kind = p_kind and starts_on = p_date) then
    raise exception 'Tanggal % sudah punya jadwal. Perbaiki dari daftar piket yang lalu.', p_date using errcode = 'unique_violation';
  end if;
  select * into v_set from public.chore_settings where kind = p_kind;
  insert into public.chore_rounds (kind, starts_on, due_on, due_time, status, algorithm_version, published_at, published_by)
  values (p_kind, p_date, p_date + v_set.due_days, v_set.due_time, 'published', 'manual', now(), auth.uid())
  returning * into v_round;
  perform public._write_chore_slots(v_round, public._named_chore_slots(p_kind, p_slots));
  perform public._audit_chore('RECORD', p_date, null, public._chore_snapshot(v_round.id), null);
end;
$$;

-- PRV-3: riwayat piket kebersihan ikut dihapus setelah 24 bulan.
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

  delete from public.chore_rounds
    where starts_on < v_today - interval '24 months';

  alter table public.audit_log disable trigger audit_log_no_update;
  delete from public.audit_log where created_at < now() - interval '24 months';
  alter table public.audit_log enable trigger audit_log_no_update;
end;
$$;

revoke all on function
  public._begin_chore_change(boolean), public._chore_round(uuid, uuid), public._chore_snapshot(uuid),
  public._audit_chore(text, date, jsonb, jsonb, text), public._assert_chore_people(public.chore_rounds, uuid[]),
  public._write_chore_slots(public.chore_rounds, jsonb), public._named_chore_slots(public.chore_kind, jsonb),
  public.save_chore_drafts(public.chore_kind, jsonb), public.publish_chore_rounds(uuid[], uuid[]),
  public.replace_in_chore(uuid, uuid, uuid, text, uuid, uuid, uuid), public.delete_chore_round(uuid, text, uuid),
  public.revise_chore_round(uuid, jsonb, text, uuid),
  public.record_past_chore(public.chore_kind, date, jsonb)
from public, anon, authenticated;
grant execute on function
  public.save_chore_drafts(public.chore_kind, jsonb), public.publish_chore_rounds(uuid[], uuid[]),
  public.replace_in_chore(uuid, uuid, uuid, text, uuid, uuid, uuid), public.delete_chore_round(uuid, text, uuid),
  public.revise_chore_round(uuid, jsonb, text, uuid),
  public.record_past_chore(public.chore_kind, date, jsonb)
to authenticated;
