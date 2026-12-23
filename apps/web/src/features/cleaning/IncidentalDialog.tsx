import { createSeededRandom, generateChore, newSeed } from '@gilir/scheduler';
import { Plus, X } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Field, Notice } from '@/components/ui';
import { CHORE_WORDS, toChoreHistory } from '@/lib/chores';
import { addDays, formatWaDate } from '@/lib/dates';
import { matchNames } from '@/lib/names';
import { unavailableBetween } from '@/lib/absences';
import { recordPastChore, saveChoreDrafts } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import type { ChoreData } from './useChoreData';

const DEFAULT_PEOPLE = 3;
const MAX_PEOPLE = 30;

interface Row {
  readonly key: number;
  readonly name: string;
  readonly people: number;
}

const nameKey = (name: string) => name.trim().toLowerCase();

/** Jumlah orang terakhir kali tempat ini dikerjakan. */
function usualPeople(data: ChoreData, name: string): number | null {
  const place = data.places.find((p) => nameKey(p.name) === nameKey(name));
  const last = data.rounds.filter((r) => r.slots.some((s) => s.placeId === place?.id)).at(-1);
  return last ? last.slots.filter((s) => s.placeId === place?.id).length : null;
}

/** Tandon dan rosok: pengurus mengisi tempat, tanggal, dan jumlah; aplikasi memilih orangnya. */
export function IncidentalDialog({
  data,
  onDone,
  onClose,
}: {
  data: ChoreData;
  onDone: () => void;
  onClose: () => void;
}) {
  const words = CHORE_WORDS[data.kind];
  const [date, setDate] = useState(data.today);
  const [rows, setRows] = useState<readonly Row[]>([{ key: 0, name: '', people: DEFAULT_PEOPLE }]);
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(saveChoreDrafts);
  const taken = data.rounds.some((r) => r.starts_on === date);
  const total = rows.reduce((sum, r) => sum + r.people, 0);

  function update(key: number, patch: Partial<Row>) {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const names = rows.map((r) => r.name.trim());
    if (new Set(names.map(nameKey)).size !== names.length) {
      setError('Ada tempat yang ditulis dua kali. Gabungkan jumlah orangnya.');
      return;
    }
    const seed = newSeed();
    // Tempat yang sudah terdaftar memakai id-nya, supaya orang yang sama tidak kembali ke sana.
    const placeIds = names.map(
      (name) => data.places.find((p) => nameKey(p.name) === nameKey(name))?.id ?? name,
    );
    const result = generateChore({
      date,
      placeIds: rows.flatMap((r, i) => Array.from({ length: r.people }, () => placeIds[i]!)),
      activeStudentIds: data.activeIds,
      unavailableIds: new Set([
        ...unavailableBetween(data.periods, date, date),
        ...data.busyBetween(date, date),
      ]),
      avoidIds: data.busyBetween(addDays(date, -6), addDays(date, 6)),
      history: [...toChoreHistory(data.rounds), ...data.extraHistory],
      random: createSeededRandom(seed),
    });
    if (!result.ok) {
      setError(
        `Pada ${formatWaDate(date)} hanya ${result.error.available} santri yang bisa, padahal perlu ${result.error.needed}.`,
      );
      return;
    }
    const slots = result.value.map((s, i, all) => ({
      placeName: names[placeIds.indexOf(s.placeId)]!,
      studentId: s.studentId,
      isLead: all.findIndex((x) => x.placeId === s.placeId) === i,
    }));
    try {
      await save.mutateAsync({ kind: data.kind, rounds: [{ date, slots }], seed });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Buat ${words.title.toLowerCase()}`}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="Tanggal"
          type="date"
          value={date}
          min={data.today}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          required
        />
        {rows.map((row, i) => (
          <fieldset key={row.key} className="grid grid-cols-[1fr_6rem] items-end gap-3">
            <legend className="sr-only">Tempat {i + 1}</legend>
            <PlaceField
              data={data}
              value={row.name}
              onChange={(name) => {
                const usual = usualPeople(data, name);
                update(row.key, { name, ...(usual && { people: usual }) });
              }}
            />
            <Field
              label="Orang"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_PEOPLE}
              value={row.people || ''}
              onChange={(e) =>
                update(row.key, {
                  people: Math.min(MAX_PEOPLE, Math.max(0, Math.floor(Number(e.target.value)))),
                })
              }
              required
            />
            {rows.length > 1 && (
              <Button
                variant="quiet"
                className="col-span-2 justify-self-start"
                onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
              >
                <X className="size-4" aria-hidden /> Hapus tempat {i + 1}
              </Button>
            )}
          </fieldset>
        ))}
        <Button
          variant="quiet"
          onClick={() =>
            setRows([
              ...rows,
              { key: Math.max(...rows.map((r) => r.key)) + 1, name: '', people: DEFAULT_PEOPLE },
            ])
          }
        >
          <Plus className="size-4" aria-hidden /> Tambah tempat lain
        </Button>
        <p className="text-ink-soft">
          Dipilih dari yang paling lama belum {words.did}. Yang izin atau punya piket lain di hari
          itu dilewati.
        </p>
        {taken && (
          <Notice tone="warn">
            {formatWaDate(date)} sudah punya jadwal. Hapus jadwal itu dulu, atau pilih tanggal lain.
          </Notice>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button
          type="submit"
          className="min-h-12 w-full text-base"
          disabled={taken || save.isPending || total === 0}
        >
          {save.isPending ? 'Memilih…' : `Pilihkan ${total} orang`}
        </Button>
        <p className="text-center text-sm text-ink-soft">
          Belum langsung berlaku. Anda bisa memeriksanya dulu.
        </p>
      </form>
    </Dialog>
  );
}

/** Giliran sebelum aplikasi dipakai, supaya antreannya tidak mulai dari nol. */
export function IncidentalPastDialog({ data, onClose }: { data: ChoreData; onClose: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(addDays(data.today, -1));
  const [place, setPlace] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(recordPastChore);
  const { ids, unknown } = matchNames(
    text,
    data.activeIds.map((id) => ({ id, name: data.nameOf(id) })),
  );
  const people = [...new Set(ids)];

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({
        kind: data.kind,
        date,
        slots: people.map((studentId, i) => ({
          placeName: place.trim(),
          studentId,
          isLead: i === 0,
        })),
      });
      toast('Piket yang lalu dicatat.');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Catat ${CHORE_WORDS[data.kind].title.toLowerCase()} yang lalu`}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="Tanggal"
          type="date"
          value={date}
          max={addDays(data.today, -1)}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          required
        />
        <PlaceField data={data} value={place} onChange={setPlace} />
        <label className="block">
          <span className="text-sm font-semibold">Yang bertugas, satu nama per baris</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            className="mt-1 block w-full rounded-lg border border-control bg-paper p-3 text-base"
          />
        </label>
        <div className="space-y-2" aria-live="polite">
          {unknown.length > 0 && (
            <Notice tone="warn">
              Tidak ada di daftar santri: {unknown.join(', ')}. Samakan ejaannya dengan menu Santri,
              atau hapus.
            </Notice>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
        <Button
          type="submit"
          className="min-h-12 w-full"
          disabled={people.length === 0 || unknown.length > 0 || save.isPending}
        >
          {save.isPending
            ? 'Menyimpan…'
            : people.length === 0
              ? 'Isi nama dulu'
              : `Catat ${people.length} orang`}
        </Button>
      </form>
    </Dialog>
  );
}

/** Boleh mengetik tempat baru; yang pernah dipakai muncul sebagai saran. */
function PlaceField({
  data,
  value,
  onChange,
}: {
  data: ChoreData;
  value: string;
  onChange: (name: string) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <Field
        label="Tempat"
        list={id}
        value={value}
        maxLength={60}
        pattern=".*\S.*"
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        required
      />
      <datalist id={id}>
        {data.activePlaces.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
    </div>
  );
}
