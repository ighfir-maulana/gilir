import {
  createSeededRandom,
  generateChoreRange,
  generateWeeklyRange,
  newSeed,
} from '@gilir/scheduler';
import { useState, type FormEvent } from 'react';
import { Button, Dialog, Field, Notice, SelectField } from '@/components/ui';
import { nextStart, toChoreHistory } from '@/lib/chores';
import { addDays, formatShortDate, formatWaDate } from '@/lib/dates';
import { unavailableBetween } from '@/lib/absences';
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
  const weekly = data.kind === 'weekly';
  // CR-11: area minggu lalu menjadi isian awal, ditambah area yang baru dibuat setelahnya. Catatan
  // manual dilewati karena boleh tidak lengkap.
  const [areas, setAreas] = useState<ReadonlySet<string>>(() => {
    const last = data.rounds.filter((r) => r.algorithm_version !== 'manual').at(-1);
    const used = new Set(last?.slots.map((s) => s.placeId));
    const reused = data.activePlaces.filter(
      (p) => used.has(p.id) || (last && Date.parse(p.created_at) > Date.parse(last.created_at)),
    );
    return new Set((reused.length > 0 ? reused : data.activePlaces).map((p) => p.id));
  });
  const chosen = weekly ? data.activePlaces.filter((p) => areas.has(p.id)) : data.activePlaces;
  const [start, setStart] = useState(() =>
    nextStart(data.today, settings.start_weekday, data.rounds),
  );
  const [count, setCount] = useState<number>(weekly ? 1 : 4);
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(saveChoreDrafts);
  const dates = Array.from({ length: count }, (_, i) => addDays(start, i * 7));
  const taken = data.rounds.find((r) => dates.includes(r.starts_on));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const seed = newSeed();
    const common = {
      dates,
      activeStudentIds: data.joiningIds,
      unavailableOn: (date: string) =>
        unavailableBetween(data.periods, date, addDays(date, settings.due_days)),
      history: [...toChoreHistory(data.rounds), ...data.extraHistory],
      random: createSeededRandom(seed),
    };
    const result = weekly
      ? generateWeeklyRange({
          ...common,
          forbidden: data.forbidden,
          places: chosen.map((p) => ({ placeId: p.id, people: p.people })),
          scrap: { placeIds: data.scrapAreaIds, history: data.scrapHistory },
        })
      : generateChoreRange({
          ...common,
          placeIds: chosen.map((p) => p.id),
          // CR-04: bukan di hari yang sama dengan piket lain, dan sebisanya bukan di minggu yang sama.
          unavailableOn: (date) =>
            new Set([
              ...common.unavailableOn(date),
              ...data.busyBetween(date, addDays(date, settings.due_days)),
            ]),
          avoidOn: (date) =>
            data.busyBetween(addDays(date, -6), addDays(date, settings.due_days + 6)),
        });
    if (!result.ok) {
      const { date, needed, available } = result.error;
      const area = 'placeId' in result.error ? String(result.error.placeId) : null;
      if (area) {
        setError(
          `Pada ${formatWaDate(date)} tidak ada yang bisa ditempatkan di ${data.placeOf(area)}. Matikan area itu, atau periksa piket yang diikuti tiap orang di menu Santri.`,
        );
        return;
      }
      setError(
        `Pada ${formatWaDate(date)} hanya ${available} santri yang bisa, padahal perlu ${needed}. Periksa siapa saja yang sedang izin.`,
      );
      return;
    }
    try {
      await save.mutateAsync({ kind: data.kind, rounds: result.value, seed });
      onDone(count);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={weekly ? 'Buat jadwal bersih-bersih' : 'Buat jadwal kuras'}
    >
      <form onSubmit={onSubmit}>
        <p className="text-xl leading-snug font-extrabold">
          {count === 1
            ? formatWaDate(start)
            : `${count} minggu, ${formatShortDate(start)} sampai ${formatShortDate(dates.at(-1)!)}`}
        </p>
        <p className="mt-1 text-ink-soft">
          {weekly
            ? 'Semua santri yang tidak berhalangan ikut. Areanya digilir, sebisanya tidak sama dengan 8 kali terakhir.'
            : `Tiap minggu ${chosen.length} santri, satu orang satu tempat. Yang paling lama belum menguras didahulukan, dan yang sedang izin dilewati.`}
        </p>
        {weekly && (
          <fieldset className="mt-4">
            <legend className="font-bold">Area yang dibersihkan</legend>
            <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
              {data.activePlaces.map((p) => (
                <label
                  key={p.id}
                  className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line py-1.5 wrap-anywhere"
                >
                  <input
                    type="checkbox"
                    checked={areas.has(p.id)}
                    onChange={() => {
                      const next = new Set(areas);
                      if (!next.delete(p.id)) next.add(p.id);
                      setAreas(next);
                    }}
                    className="size-5 shrink-0 accent-daun"
                  />
                  {p.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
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
          disabled={save.isPending || taken !== undefined || chosen.length === 0}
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
