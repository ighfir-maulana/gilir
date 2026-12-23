import { createSeededRandom, generateChoreRange, newSeed } from '@gilir/scheduler';
import { useState, type FormEvent } from 'react';
import { Button, Dialog, Field, Notice, SelectField } from '@/components/ui';
import { nextStart, toChoreHistory } from '@/lib/chores';
import { addDays, formatShortDate, formatWaDate } from '@/lib/dates';
import { unavailableBetween } from '@/services/api';
import { saveChoreDrafts, type ChoreSettings } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import type { ChoreData } from './useChoreData';

const COUNTS = [1, 2, 4, 8] as const;

export function GenerateChoreDialog({
  data,
  settings,
  onDone,
  onClose,
}: {
  data: ChoreData;
  settings: ChoreSettings;
  onDone: (count: number) => void;
  onClose: () => void;
}) {
  const [start, setStart] = useState(() =>
    nextStart(data.today, settings.start_weekday, data.rounds),
  );
  const [count, setCount] = useState<number>(4);
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(saveChoreDrafts);
  const dates = Array.from({ length: count }, (_, i) => addDays(start, i * 7));
  const taken = data.rounds.find((r) => dates.includes(r.starts_on));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const seed = newSeed();
    const result = generateChoreRange({
      dates,
      placeIds: data.activePlaces.map((p) => p.id),
      activeStudentIds: data.activeIds,
      unavailableOn: (date) =>
        unavailableBetween(data.periods, date, addDays(date, settings.due_days)),
      history: toChoreHistory(data.rounds),
      random: createSeededRandom(seed),
    });
    if (!result.ok) {
      const { date, needed, available } = result.error;
      setError(
        `Pada ${formatWaDate(date)} hanya ${available} santri yang bisa, padahal perlu ${needed}. Periksa siapa saja yang sedang izin.`,
      );
      return;
    }
    try {
      await save.mutateAsync({ rounds: result.value, seed });
      onDone(count);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Buat jadwal kuras">
      <form onSubmit={onSubmit}>
        <p className="text-xl leading-snug font-extrabold">
          {count === 1
            ? formatWaDate(start)
            : `${count} minggu, ${formatShortDate(start)} sampai ${formatShortDate(dates.at(-1)!)}`}
        </p>
        <p className="mt-1 text-ink-soft">
          Tiap minggu {data.activePlaces.length} santri, satu orang satu tempat. Yang paling lama
          belum menguras didahulukan, dan yang sedang izin dilewati.
        </p>
        <details className="mt-4 rounded-lg border border-line px-4">
          <summary className="min-h-11 content-center font-semibold">
            Ubah tanggal atau jumlah minggu
          </summary>
          <div className="grid gap-3 pb-4 sm:grid-cols-2">
            <Field
              label="Mulai tanggal"
              type="date"
              value={start}
              min={data.today}
              onChange={(e) => e.target.value && setStart(e.target.value)}
              required
            />
            <SelectField
              label="Jumlah minggu"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n} minggu
                </option>
              ))}
            </SelectField>
          </div>
        </details>
        {taken && (
          <div className="mt-3">
            <Notice tone="warn">
              {formatWaDate(taken.starts_on)} sudah punya jadwal. Pilih tanggal lain, atau hapus
              jadwal itu dulu.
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
          disabled={save.isPending || taken !== undefined}
        >
          {save.isPending ? 'Menyusun…' : 'Buat jadwal'}
        </Button>
        <p className="mt-2 text-center text-sm text-ink-soft">
          Belum langsung berlaku. Anda bisa memeriksanya dulu.
        </p>
      </form>
    </Dialog>
  );
}
