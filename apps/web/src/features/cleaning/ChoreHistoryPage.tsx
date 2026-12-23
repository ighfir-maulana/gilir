import { choreRecord } from '@gilir/scheduler';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { AuditTrail } from '@/components/AuditTrail';
import { Button, Loading, Notice, PageTitle } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { CHORE_WORDS, isIncidental, isOverdue, roundSummary, toChoreHistory } from '@/lib/chores';
import { addDays, formatWaDate } from '@/lib/dates';
import { ChoreTabs, useChoreKind } from './ChoreTabs';
import { IncidentalPastDialog } from './IncidentalDialog';
import { PastChoreDialog } from './PastChoreDialog';
import { RoundDetail } from './RoundDetail';
import { useChoreData } from './useChoreData';
import { WeeklyPastDialog } from './WeeklyPastDialog';

const SHOWN = 12;

export function ChoreHistoryPage() {
  const { isAdmin } = useSignedIn();
  // Tautan "Koreksi" dari menu Santri menyebut jenis dan jadwalnya.
  const [params] = useSearchParams();
  const requested = params.get('jadwal');
  const [kind, setKind] = useChoreKind(params.get('piket'));
  const data = useChoreData(kind);
  const weekly = kind === 'weekly';
  const words = CHORE_WORDS[kind];
  const [recording, setRecording] = useState(false);
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState(requested);
  useEffect(() => {
    if (requested && !data.isLoading)
      document.getElementById(`jadwal-${requested}`)?.scrollIntoView();
  }, [requested, data.isLoading]);

  /** Jumlah giliran (mingguan: giliran PJ) tiap santri aktif dari jadwal sah yang sudah mulai. */
  const range = useMemo(() => {
    const history = [
      ...toChoreHistory(data.rounds.filter((r) => r.status === 'published')).filter(
        (h) => data.kind !== 'weekly' || h.isLead,
      ),
      ...data.extraHistory.filter((h) => data.kind !== 'weekly' || h.isLead),
    ];
    const tomorrow = addDays(data.today, 1);
    const totals = data.activeIds.map((id) => choreRecord(history, id, tomorrow).total);
    const max = Math.max(0, ...totals);
    return max === 0 ? null : { min: Math.min(...totals), max };
  }, [data.rounds, data.extraHistory, data.activeIds, data.today, data.kind]);

  if (data.isLoading) return <Loading />;
  if (data.error) return <Notice tone="danger">{data.error.message}</Notice>;

  const past = data.rounds
    .filter((r) => r.status === 'published' && isOverdue(r, data.now))
    .reverse();
  const visible =
    all || past.slice(SHOWN).some((r) => r.id === openId) ? past : past.slice(0, SHOWN);

  return (
    <>
      <PageTitle
        action={
          isAdmin &&
          (isIncidental(kind) || data.activePlaces.length > 0) && (
            <Button variant="secondary" onClick={() => setRecording(true)}>
              Catat yang lalu
            </Button>
          )
        }
      >
        Riwayat
      </PageTitle>

      <ChoreTabs kind={kind} onChange={setKind} />

      {range && (
        <section aria-labelledby="keadilan" className="rounded-2xl bg-paper p-5">
          <h2 id="keadilan" className="text-lg font-bold">
            {range.max - range.min <= 1
              ? `Giliran ${words.turn} merata`
              : `Jumlah giliran ${words.turn} belum sama`}
          </h2>
          <p className="mt-1 text-ink-soft">
            {range.min === range.max
              ? `Setiap santri aktif sudah ${words.did} ${range.min} kali.`
              : `Santri aktif sudah ${words.did} antara ${range.min} dan ${range.max} kali. Santri baru atau yang lama izin wajar lebih sedikit.`}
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
              ' Kalau ada catatan sebelum aplikasi ini dipakai, tekan "Catat yang lalu" untuk satu kelompok, atau tekan nama orangnya di menu Santri.'}
          </p>
        ) : (
          <ol>
            {visible.map((r) => (
              <li
                key={r.id}
                id={`jadwal-${r.id}`}
                className="scroll-mt-24 border-b border-line py-3"
              >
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
                  <p className="text-ink-soft">{roundSummary(r, data)}</p>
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
      {recording && weekly && <WeeklyPastDialog data={data} onClose={() => setRecording(false)} />}
      {recording && isIncidental(kind) && (
        <IncidentalPastDialog data={data} onClose={() => setRecording(false)} />
      )}
      {recording && kind === 'bathroom' && (
        <PastChoreDialog data={data} onClose={() => setRecording(false)} />
      )}
    </>
  );
}
