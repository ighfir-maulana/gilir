-- PRV-3: kebijakan retensi data, dijalankan harian oleh pg_cron.
--  * Santri alumni dianonimkan 12 bulan setelah keluar.
--  * Periode ketidaktersediaan yang berakhir > 24 bulan lalu dihapus.
--  * Riwayat jadwal > 24 bulan dihapus. Statistik keadilan hanya memakai jeda terbaru,
--    sehingga penghapusan riwayat lama tidak mengubah urutan jadwal.
-- Audit log disimpan 24 bulan.

create function public.apply_retention_policy()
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

  delete from public.nights
    where night_date < v_today - interval '24 months';

  alter table public.audit_log disable trigger audit_log_no_update;
  delete from public.audit_log where created_at < now() - interval '24 months';
  alter table public.audit_log enable trigger audit_log_no_update;
end;
$$;

revoke execute on function public.apply_retention_policy() from public, anon, authenticated;

create extension if not exists pg_cron;

-- 02.30 WIB = 19.30 UTC.
select cron.schedule('gilir-retention', '30 19 * * *', $$select public.apply_retention_policy()$$);
