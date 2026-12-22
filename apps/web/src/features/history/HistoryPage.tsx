import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { NightBand, PairsLine } from '@/components/NightBand';
import { Button, Loading, Notice, PageTitle } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { ReplaceDialog } from '@/features/schedule/ReplaceDialog';
import { groupByShift, useScheduleData } from '@/features/schedule/useScheduleData';
import { describeAudit } from '@/lib/auditText';
import { formatWaDate } from '@/lib/dates';
import { useAudit, useStats } from '@/services/queries';

const PAST_NIGHTS = 30;

export function HistoryPage() {
  const { isAdmin } = useSignedIn();
  const data = useScheduleData();
  const stats = useStats();
  const audit = useAudit(isAdmin);
  const [params, setParams] = useSearchParams();
  const requested = isAdmin ? params.get('malam') : null;
  const [replaceFor, setReplaceFor] = useState<string | null>(null);

  useEffect(() => {
    if (!data.isLoading && requested)
      document.getElementById(`malam-${requested}`)?.scrollIntoView();
  }, [data.isLoading, requested]);

  const range = useMemo(() => {
    const active = new Set(data.activeIds);
    const totals = (stats.data ?? [])
      .filter((s) => active.has(s.student_id))
      .map((s) => s.total_duties);
    if (totals.length === 0 || Math.max(...totals) === 0) return null;
    return { min: Math.min(...totals), max: Math.max(...totals) };
  }, [stats.data, data.activeIds]);

  if (data.isLoading || stats.isLoading) return <Loading />;
  const error = (data.error as Error | null) ?? stats.error;
  if (error) return <Notice tone="danger">{error.message}</Notice>;

  // Malam lama yang dibuka dari halaman Santri tetap ikut ditampilkan.
  const past = data.published
    .filter((n) => n.night_date < data.today)
    .reverse()
    .filter((n, i) => i < PAST_NIGHTS || n.night_date === requested);
  const correcting = past.find((n) => n.night_date === requested);

  return (
    <>
      <PageTitle>Riwayat</PageTitle>

      {range && (
        <section aria-labelledby="keadilan" className="rounded-2xl bg-paper p-5">
          <h2 id="keadilan" className="text-lg font-bold">
            {range.max - range.min <= 1 ? 'Pembagian giliran merata' : 'Jumlah giliran belum sama'}
          </h2>
          <p className="mt-1 text-ink-soft">
            {range.min === range.max
              ? `Setiap santri aktif terjadwal ${range.min} kali.`
              : `Santri aktif terjadwal antara ${range.min} dan ${range.max} kali. Santri baru atau yang lama izin wajar lebih sedikit.`}
          </p>
        </section>
      )}

      <section aria-labelledby="lampau" className="mt-8">
        <h2 id="lampau" className="border-b-2 border-ink pb-2 text-lg font-extrabold">
          {PAST_NIGHTS} malam terakhir
        </h2>
        {past.length === 0 ? (
          <p className="py-6 text-ink-soft">
            Belum ada. Jadwal yang sudah lewat akan muncul di sini.
          </p>
        ) : (
          <ol>
            {past.map((n) => (
              <li
                key={n.night_date}
                id={`malam-${n.night_date}`}
                className="scroll-mt-4 border-b border-line py-3"
              >
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <h3 className="flex-1 text-ink-soft lg:max-w-60">{formatWaDate(n.night_date)}</h3>
                  {n !== correcting && (
                    <div className="order-last w-full lg:order-none lg:w-auto lg:flex-1">
                      <PairsLine shifts={groupByShift(n.slots, (s) => data.nameOf(s.studentId))} />
                    </div>
                  )}
                  {isAdmin && (
                    <Button
                      variant="quiet"
                      aria-expanded={n === correcting}
                      onClick={() =>
                        setParams(n === correcting ? {} : { malam: n.night_date }, {
                          replace: true,
                        })
                      }
                    >
                      {n === correcting ? 'Selesai' : 'Koreksi'}
                      <span className="sr-only"> {formatWaDate(n.night_date)}</span>
                    </Button>
                  )}
                </div>
                {n === correcting && (
                  <div className="mt-2">
                    <p className="mb-2 text-ink-soft">
                      Tekan <strong>Ganti</strong> di samping nama yang ternyata tidak jaga.
                    </p>
                    <NightBand
                      shifts={groupByShift(n.slots, (s) => ({
                        studentId: s.studentId,
                        name: data.nameOf(s.studentId),
                      }))}
                      times={data.shiftTimes}
                      onSwap={setReplaceFor}
                    />
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {isAdmin && (
        <details className="mt-8 border-y border-line">
          <summary className="min-h-14 content-center text-lg font-bold">Catatan perubahan</summary>
          {audit.isLoading ? (
            <Loading />
          ) : (
            <ul className="pb-4">
              {(audit.data ?? []).map((a) => (
                <li key={a.id} className="border-t border-line py-2.5">
                  {describeAudit(a, data.nameOf)}
                  <span className="block text-sm text-ink-soft">
                    {new Intl.DateTimeFormat('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'Asia/Jakarta',
                    }).format(new Date(a.created_at))}
                    {a.reason && `, alasan: ${a.reason}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
      {correcting && replaceFor && (
        <ReplaceDialog
          night={correcting}
          studentId={replaceFor}
          ctx={data}
          onClose={() => setReplaceFor(null)}
        />
      )}
    </>
  );
}
