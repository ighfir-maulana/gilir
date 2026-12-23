import { choreRecord } from '@gilir/scheduler';
import { useMemo, useState } from 'react';
import { AuditTrail } from '@/components/AuditTrail';
import { Button, Loading, Notice, PageTitle } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { isOverdue, toChoreHistory } from '@/lib/chores';
import { addDays, formatWaDate } from '@/lib/dates';
import { PastChoreDialog } from './PastChoreDialog';
import { RoundDetail } from './RoundDetail';
import { useChoreData } from './useChoreData';

const SHOWN = 12;

export function ChoreHistoryPage() {
  const { isAdmin } = useSignedIn();
  const data = useChoreData();
  const [recording, setRecording] = useState(false);
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  /** Jumlah giliran tiap santri aktif, dari jadwal sah yang sudah mulai. */
  const range = useMemo(() => {
    const history = toChoreHistory(data.rounds.filter((r) => r.status === 'published'));
    const tomorrow = addDays(data.today, 1);
    const totals = data.activeIds.map((id) => choreRecord(history, id, tomorrow).total);
    const max = Math.max(0, ...totals);
    return max === 0 ? null : { min: Math.min(...totals), max };
  }, [data.rounds, data.activeIds, data.today]);

  if (data.isLoading) return <Loading />;
  if (data.error) return <Notice tone="danger">{data.error.message}</Notice>;

  const past = data.rounds
    .filter((r) => r.status === 'published' && isOverdue(r, data.now))
    .reverse();
  const visible = all ? past : past.slice(0, SHOWN);

  return (
    <>
      <PageTitle
        action={
          isAdmin &&
          data.activePlaces.length > 0 && (
            <Button variant="secondary" onClick={() => setRecording(true)}>
              Catat yang lalu
            </Button>
          )
        }
      >
        Riwayat kuras
      </PageTitle>

      {range && (
        <section aria-labelledby="keadilan" className="rounded-2xl bg-paper p-5">
          <h2 id="keadilan" className="text-lg font-bold">
            {range.max - range.min <= 1 ? 'Pembagian giliran merata' : 'Jumlah giliran belum sama'}
          </h2>
          <p className="mt-1 text-ink-soft">
            {range.min === range.max
              ? `Setiap santri aktif sudah menguras ${range.min} kali.`
              : `Santri aktif sudah menguras antara ${range.min} dan ${range.max} kali. Santri baru atau yang lama izin wajar lebih sedikit.`}
          </p>
        </section>
      )}

      <section aria-labelledby="lampau" className="mt-8">
        <h2 id="lampau" className="border-b-2 border-ink pb-2 text-lg font-extrabold">
          Yang sudah lewat
        </h2>
        {past.length === 0 ? (
          <p className="py-6 text-ink-soft">
            Belum ada.
            {isAdmin &&
              ' Kalau ada catatan sebelum aplikasi ini dipakai, tekan "Catat yang lalu" supaya gilirannya ikut dihitung.'}
          </p>
        ) : (
          <ol>
            {visible.map((r) => (
              <li key={r.id} className="border-b border-line py-3">
                <div className="flex items-center gap-3">
                  <h3 className="flex-1 font-bold">{formatWaDate(r.starts_on)}</h3>
                  <Button
                    variant="quiet"
                    aria-expanded={openId === r.id}
                    onClick={() => setOpenId(openId === r.id ? null : r.id)}
                  >
                    {openId === r.id ? 'Tutup' : 'Lihat'}
                    <span className="sr-only"> {formatWaDate(r.starts_on)}</span>
                  </Button>
                </div>
                {openId === r.id ? (
                  <RoundDetail round={r} data={data} />
                ) : (
                  <p className="text-ink-soft">
                    {r.slots.map((s) => data.nameOf(s.studentId)).join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
        {past.length > visible.length && (
          <Button variant="quiet" onClick={() => setAll(true)} className="mt-2 -ml-4">
            Lihat semua ({past.length})
          </Button>
        )}
      </section>

      {isAdmin && <AuditTrail nameOf={data.nameOf} />}
      {recording && <PastChoreDialog data={data} onClose={() => setRecording(false)} />}
    </>
  );
}
