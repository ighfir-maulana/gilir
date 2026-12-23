import { useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Notice, SelectField } from '@/components/ui';
import { isIncidental, replacementOptions, type ReplacementOption } from '@/lib/chores';
import { formatWaDate } from '@/lib/dates';
import { replaceInChore, reviseChoreRound, type ChoreRound } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import type { ChoreData } from './useChoreData';

/** Alasan sengaja umum: jenis sakit atau urusan pribadi tidak perlu tercatat (PRV-3). */
const REASONS = ['Berhalangan', 'Tukar atas kesepakatan', 'Salah susun'] as const;
const PAST_REASONS = [
  'Yang bertugas ternyata orang lain',
  'Tukar atas kesepakatan',
  'Salah catat',
] as const;
const SUGGESTED = 5;

/** CR-03: ganti orang di satu tempat, atau tukar tempat di putaran yang sama. */
export function ReplaceChoreDialog({
  round,
  placeId,
  studentId: initialStudent,
  data,
  onDone,
  onClose,
}: {
  round: ChoreRound;
  placeId: string;
  studentId: string;
  data: ChoreData;
  onDone?: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  // Orangnya dikunci saat dialog dibuka, agar perubahan dari pengurus lain ketahuan.
  const [studentId] = useState(initialStudent);
  const incidental = isIncidental(round.kind);
  const isPast = round.due_on < data.today;
  const reasons = isPast ? PAST_REASONS : REASONS;
  const [mode, setMode] = useState<'replace' | 'swap'>('replace');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [reason, setReason] = useState<string>(reasons[0]);
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(async (pick: ReplacementOption) =>
    incidental
      ? reviseChoreRound({
          round,
          slots: round.slots.map((s) =>
            s.studentId === studentId ? { ...s, studentId: pick.studentId } : s,
          ),
          reason,
        })
      : replaceInChore({
          round,
          placeId,
          studentId: pick.studentId,
          reason,
          later: pick.later,
        }),
  );

  const name = data.nameOf(studentId);
  const pool = useMemo<ReplacementOption[]>(
    () =>
      mode === 'replace'
        ? replacementOptions({
            ...data,
            activeIds: data.joiningIds,
            round,
            placeId,
            studentId,
            busyIds: data.busyBetween(round.starts_on, round.due_on),
          })
        : round.slots
            .filter((s) => s.placeId !== placeId)
            .map((s) => ({
              studentId: s.studentId,
              detail: `${name} pindah ke ${data.placeOf(s.placeId)}`,
              blocked: null,
              later: null,
            })),
    [mode, data, round, placeId, studentId, name],
  );

  const stillThere = round.slots.some((s) => s.placeId === placeId && s.studentId === studentId);
  if (!stillThere && !save.isPending) {
    return (
      <Dialog open onClose={onClose} title={`Ganti ${name}`}>
        <Notice tone="warn">
          {name} sudah tidak bertugas di sini. Kemungkinan baru saja diganti pengurus lain.
        </Notice>
        <Button onClick={onClose} className="mt-4 w-full">
          Lihat jadwal terbaru
        </Button>
      </Dialog>
    );
  }

  const q = query.trim().toLowerCase();
  const matches = pool.filter((o) => data.nameOf(o.studentId).toLowerCase().includes(q));
  const available = matches.filter((o) => !o.blocked);
  const limited = mode === 'replace' && !showAll && q === '';
  const visible = limited ? available.slice(0, SUGGESTED) : available;
  const pick = available.find((o) => o.studentId === chosen) ?? null;
  const pickName = pick && data.nameOf(pick.studentId);

  function changeMode(next: 'replace' | 'swap') {
    setMode(next);
    setChosen(null);
    setQuery('');
    setReason(next === 'replace' ? reasons[0] : reasons[1]);
  }

  async function onConfirm() {
    if (!pick) return;
    setError(null);
    try {
      await save.mutateAsync(pick);
      toast(
        pick.later
          ? `${name} dan ${pickName} bertukar giliran.`
          : mode === 'swap'
            ? `${name} dan ${pickName} bertukar tempat.`
            : `${name} diganti ${pickName}.`,
      );
      onDone?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Ganti ${name}`}>
      <p className="-mt-3 text-ink-soft">
        {[data.placeOf(placeId), formatWaDate(round.starts_on)].filter(Boolean).join(', ')}
      </p>

      {!incidental && (
        <div role="group" aria-label="Cara mengganti" className="mt-4 grid grid-cols-2 gap-2">
          {(
            [
              ['replace', 'Santri lain'],
              ['swap', 'Tukar tempat'],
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
      )}

      {mode === 'replace' && (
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
          {mode === 'swap'
            ? 'Bertukar tempat dengan siapa?'
            : limited
              ? 'Disarankan, paling adil di atas'
              : 'Pilih pengganti'}
        </legend>
        <div className="mt-2 max-h-[32dvh] overflow-y-auto">
          {visible.map((o) => (
            <label
              key={o.studentId}
              className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-line px-2 py-1.5 hover:bg-kain has-checked:bg-daun/10"
            >
              <input
                type="radio"
                name="pengganti"
                checked={chosen === o.studentId}
                onChange={() => setChosen(o.studentId)}
                className="size-5 shrink-0 accent-daun"
              />
              <span>
                <span className="block font-bold">{data.nameOf(o.studentId)}</span>
                <span className="block text-sm text-ink-soft">{o.detail}</span>
              </span>
            </label>
          ))}
          {visible.length === 0 && (
            <p className="py-3 text-ink-soft">Tidak ada santri yang cocok dan bisa bertugas.</p>
          )}
          {q !== '' &&
            matches
              .filter((o) => o.blocked)
              .map((o) => (
                <p key={o.studentId} className="border-b border-line px-2 py-2 pl-10">
                  <span className="block font-bold text-ink-soft">{data.nameOf(o.studentId)}</span>
                  <span className="block text-sm text-danger">Tidak bisa. {o.blocked}.</span>
                </p>
              ))}
        </div>
        {limited && available.length > SUGGESTED && (
          <Button variant="quiet" onClick={() => setShowAll(true)} className="mt-1 -ml-2">
            Lihat semua ({available.length} santri)
          </Button>
        )}
      </fieldset>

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
        onClick={() => void onConfirm()}
      >
        {save.isPending
          ? 'Menyimpan…'
          : !pick
            ? 'Pilih satu nama dulu'
            : pick.later || mode === 'swap'
              ? `Tukar ${name} dengan ${pickName}`
              : `Ganti ${name} dengan ${pickName}`}
      </Button>
    </Dialog>
  );
}
