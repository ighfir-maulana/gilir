import { isRecentPlace } from '@gilir/scheduler';
import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Notice, SelectField } from '@/components/ui';
import { changeWeekly, groupByArea, toChoreHistory, type WeeklyChange } from '@/lib/chores';
import { formatWaDate } from '@/lib/dates';
import { reviseChoreRound, type ChoreRound } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import type { ChoreData } from './useChoreData';

const REASONS = ['Tukar atas kesepakatan', 'Perlu tambahan orang', 'Salah susun'] as const;
const PAST_REASONS = ['Yang bertugas ternyata berbeda', 'Salah catat'] as const;

type Mode = 'swap' | 'move';

/** Mengubah tempat atau peran satu orang di susunan mingguan. */
export function WeeklyPersonDialog({
  round,
  studentId,
  data,
  onClose,
}: {
  round: ChoreRound;
  studentId: string;
  data: ChoreData;
  onClose: () => void;
}) {
  const toast = useToast();
  const isPast = round.due_on < data.today;
  const reasons = isPast ? PAST_REASONS : REASONS;
  const [mode, setMode] = useState<Mode>('swap');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [reason, setReason] = useState<string>(reasons[0]);
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(reviseChoreRound);

  const name = data.nameOf(studentId);
  const own = round.slots.find((s) => s.studentId === studentId);
  if (!own) {
    return (
      <Dialog open onClose={onClose} title={name}>
        <Notice tone="warn">{name} sudah tidak ada di jadwal ini. Periksa yang terbaru.</Notice>
        <Button onClick={onClose} className="mt-4 w-full">
          Lihat jadwal terbaru
        </Button>
      </Dialog>
    );
  }

  const history = [
    ...toChoreHistory(data.rounds.filter((r) => r.id !== round.id)),
    ...data.extraHistory,
  ];
  const recent = (id: string, placeId: string) =>
    isRecentPlace(history, id, placeId, round.starts_on);
  const alone = round.slots.filter((s) => s.placeId === own.placeId).length === 1;
  const q = query.trim().toLowerCase();
  const options =
    mode === 'swap'
      ? round.slots
          .filter((s) => s.placeId !== own.placeId)
          .map((s) => ({
            id: s.studentId,
            label: data.nameOf(s.studentId),
            detail: `${data.placeOf(s.placeId)}${s.isLead ? ', PJ' : ''}`,
            repeats: recent(s.studentId, own.placeId) || recent(studentId, s.placeId),
          }))
          .filter((o) => o.label.toLowerCase().includes(q))
          .sort(
            (a, b) => Number(a.repeats) - Number(b.repeats) || a.label.localeCompare(b.label, 'id'),
          )
      : groupByArea(round.slots)
          .filter((g) => g.placeId !== own.placeId)
          .map((g) => ({
            id: g.placeId,
            label: data.placeOf(g.placeId),
            detail: `Sekarang ${g.people.length} orang`,
            repeats: recent(studentId, g.placeId),
          }));
  const pick = options.find((o) => o.id === chosen);

  async function apply(change: WeeklyChange, done: string) {
    setError(null);
    try {
      await save.mutateAsync({
        round,
        slots: changeWeekly({ slots: round.slots, date: round.starts_on, history, change }),
        reason,
      });
      toast(done);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function changeMode(next: Mode) {
    setMode(next);
    setChosen(null);
    setQuery('');
  }

  return (
    <Dialog open onClose={onClose} title={name}>
      <p className="-mt-3 text-ink-soft">
        {data.placeOf(own.placeId)}
        {own.isLead && ', PJ'}, {formatWaDate(round.starts_on)}
      </p>

      {(!own.isLead || (isPast && !alone)) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {!own.isLead && (
            <Button
              variant="secondary"
              disabled={save.isPending}
              onClick={() => void apply({ type: 'lead', studentId }, `${name} menjadi PJ.`)}
            >
              Jadikan PJ
            </Button>
          )}
          {isPast && !alone && (
            <Button
              variant="secondary"
              disabled={save.isPending}
              onClick={() =>
                void apply({ type: 'remove', studentId }, `${name} dikeluarkan dari catatan.`)
              }
            >
              Ternyata tidak ikut
            </Button>
          )}
        </div>
      )}

      <div role="group" aria-label="Cara mengubah" className="mt-4 grid grid-cols-2 gap-2">
        {(
          [
            ['swap', 'Tukar orang'],
            ['move', 'Pindah area'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => changeMode(value)}
            className={`min-h-11 rounded-lg border px-2 font-semibold ${mode === value ? 'border-ink bg-ink text-white' : 'border-control bg-paper'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'move' && alone ? (
        <div className="mt-4">
          <Notice tone="warn">
            {name} satu-satunya orang di {data.placeOf(own.placeId)}. Pakai "Tukar orang" supaya
            areanya tidak kosong.
          </Notice>
        </div>
      ) : (
        <>
          {mode === 'swap' && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama"
              aria-label="Cari nama santri"
              className="mt-4 block min-h-11 w-full rounded-lg border border-control px-3 text-base"
            />
          )}
          <fieldset className="mt-4">
            <legend className="font-bold">
              {mode === 'swap' ? 'Bertukar tempat dan peran dengan siapa?' : 'Pindah ke mana?'}
            </legend>
            <div className="mt-2 max-h-[32dvh] overflow-y-auto">
              {options.map((o) => (
                <label
                  key={o.id}
                  className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-line px-2 py-1.5 hover:bg-kain has-checked:bg-daun/10"
                >
                  <input
                    type="radio"
                    name="pilihan"
                    checked={chosen === o.id}
                    onChange={() => setChosen(o.id)}
                    className="size-5 shrink-0 accent-daun"
                  />
                  <span>
                    <span className="block font-bold">{o.label}</span>
                    <span className="block text-sm text-ink-soft">
                      {o.detail}
                      {o.repeats && '. Ada yang mengulang area yang baru saja dikerjakan'}
                    </span>
                  </span>
                </label>
              ))}
              {options.length === 0 && <p className="py-3 text-ink-soft">Tidak ada yang cocok.</p>}
            </div>
          </fieldset>
        </>
      )}

      {round.status === 'published' && (
        <div className="mt-4">
          <SelectField label="Alasan" value={reason} onChange={(e) => setReason(e.target.value)}>
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </SelectField>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      <Button
        className="mt-5 min-h-12 w-full text-base"
        disabled={!pick || save.isPending}
        onClick={() =>
          pick &&
          void apply(
            mode === 'swap'
              ? { type: 'swap', studentId, withId: pick.id }
              : { type: 'move', studentId, placeId: pick.id },
            mode === 'swap'
              ? `${name} dan ${pick.label} bertukar.`
              : `${name} pindah ke ${pick.label}.`,
          )
        }
      >
        {save.isPending
          ? 'Menyimpan…'
          : !pick
            ? 'Pilih satu dulu'
            : mode === 'swap'
              ? `Tukar dengan ${pick.label}`
              : `Pindah ke ${pick.label}`}
      </Button>
      {!isPast && (
        <p className="mt-3 text-sm text-ink-soft">
          Kalau {name} berhalangan, catat izinnya di menu Santri. Susunannya nanti disesuaikan di
          Beranda.
        </p>
      )}
    </Dialog>
  );
}
