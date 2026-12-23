import { type Assignment, createSeededRandom, generateRange, newSeed } from '@gilir/scheduler';
import { useState, type FormEvent } from 'react';
import { Button, Notice } from '@/components/ui';
import { addDays, formatShortDate, formatWaDate } from '@/lib/dates';
import { unavailableOn } from '@/lib/absences';
import { saveDrafts, type NightWithSlots, type Unavailability } from '@/services/api';
import { useInvalidatingMutation } from '@/services/queries';
import { toAssignments } from './useScheduleData';

const DEFAULT_COUNT = 7;
const COUNTS = [1, 2, 3, 4, 5, 6, 7, 14] as const;

/** FR-3.1: malam pertama yang belum punya jadwal, mulai malam ini. */
export function firstOpenNight(today: string, nights: readonly NightWithSlots[]): string {
  const taken = new Set(nights.map((n) => n.night_date));
  let night = today;
  while (taken.has(night)) night = addDays(night, 1);
  return night;
}

/** Malam kosong beruntun mulai `start`, paling banyak 7, agar usulan tidak menabrak yang ada. */
export function openRun(start: string, nights: readonly NightWithSlots[]): number {
  const taken = new Set(nights.map((n) => n.night_date));
  let count = 1;
  while (count < DEFAULT_COUNT && !taken.has(addDays(start, count))) count++;
  return count;
}

export function GenerateForm({
  today,
  allNights,
  manualHistory,
  activeIds,
  periods,
  onDone,
}: {
  today: string;
  allNights: readonly NightWithSlots[];
  manualHistory: readonly Assignment[];
  activeIds: readonly string[];
  periods: readonly Unavailability[];
  /** Dipanggil setelah rancangan tersimpan. */
  onDone: (count: number) => void;
}) {
  const [start, setStart] = useState(() => firstOpenNight(today, allNights));
  const [count, setCount] = useState(() => openRun(start, allNights));
  const [randomMode, setRandomMode] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(saveDrafts);

  const end = start ? addDays(start, count - 1) : start;
  const approvedInRange = allNights.some(
    (n) => n.status === 'published' && n.night_date >= start && n.night_date <= end,
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const seed = randomMode ? newSeed() : null;
    // Riwayat = jadwal terpublikasi (BR-08), catatan manual (FR-2.4), dan draf mendatang sebelum
    // malam pertama (rantai BR-02).
    const history = [
      ...manualHistory,
      ...toAssignments(
        allNights.filter(
          (n) => n.night_date < start && (n.status === 'published' || n.night_date >= today),
        ),
      ),
    ];
    const result = generateRange({
      startNight: start,
      nights: count,
      activeStudentIds: activeIds,
      unavailableOn: (night) => unavailableOn(periods, night),
      history,
      randomMode,
      ...(seed !== null && { random: createSeededRandom(seed) }),
    });
    if (!result.ok) {
      setError(
        `Santri yang bisa jaga pada ${formatWaDate(result.error.night)} kurang dari 6 orang. Tambah santri, atau periksa siapa saja yang sedang izin.`,
      );
      return;
    }
    try {
      await save.mutateAsync(
        result.value.map((draft) => ({
          draft,
          randomMode,
          seed,
          baseRevision: allNights.find((n) => n.night_date === draft.night)?.revision ?? null,
        })),
      );
      onDone(count);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <p className="text-xl leading-snug font-extrabold">
        {count === 1
          ? formatWaDate(start)
          : `${count} malam, ${formatShortDate(start)} sampai ${formatShortDate(end)}`}
      </p>
      <p className="mt-1 text-ink-soft">
        Giliran {activeIds.length} santri dibagi otomatis dan adil. Yang sedang izin dilewati, dan
        tidak ada yang jaga dua malam berturut-turut.
      </p>

      <details className="mt-4 rounded-lg border border-line px-4">
        <summary className="min-h-11 content-center font-semibold">
          Ubah tanggal atau jumlah malam
        </summary>
        <div className="grid gap-3 pb-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-semibold">Mulai malam</span>
            <input
              type="date"
              value={start}
              min={today}
              onChange={(e) => e.target.value && setStart(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-control bg-paper px-3"
              required
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Jumlah malam</span>
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="mt-1 block min-h-11 w-full rounded-lg border border-control bg-paper px-3"
            >
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n} malam
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
            <input
              type="checkbox"
              checked={randomMode}
              onChange={(e) => setRandomMode(e.target.checked)}
              className="size-5 accent-daun"
            />
            Acak pasangan supaya bervariasi
          </label>
        </div>
      </details>

      {approvedInRange && (
        <div className="mt-3">
          <Notice tone="warn">
            Sebagian malam di rentang ini sudah punya jadwal sah. Pilih tanggal lain.
          </Notice>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      <Button
        type="submit"
        className="mt-5 min-h-12 w-full text-base"
        disabled={save.isPending || approvedInRange}
      >
        {save.isPending ? 'Menyusun…' : 'Buat jadwal'}
      </Button>
      <p className="mt-2 text-center text-sm text-ink-soft">
        Belum langsung berlaku. Anda bisa memeriksanya dulu.
      </p>
    </form>
  );
}
