import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Field, Notice } from '@/components/ui';
import { lastFreeDate } from '@/lib/chores';
import { addDays } from '@/lib/dates';
import { matchNames } from '@/lib/names';
import { recordPastChore } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import type { ChoreData } from './useChoreData';

/** Nama tiap area ditempel dari pengumuman lama; baris pertama adalah PJ. */
export function WeeklyPastDialog({ data, onClose }: { data: ChoreData; onClose: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(() => lastFreeDate(data));
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(recordPastChore);

  const people = data.activeIds.map((id) => ({ id, name: data.nameOf(id) }));
  const areas = data.activePlaces.map((place) => ({
    place,
    ...matchNames(texts[place.id] ?? '', people),
  }));
  const slots = areas.flatMap(({ place, ids }) =>
    ids.map((studentId, i) => ({ placeId: place.id, studentId, isLead: i === 0 })),
  );
  const all = slots.map((s) => s.studentId);
  const twice = [...new Set(all.filter((id, i) => all.indexOf(id) !== i))];
  const unknown = areas.flatMap((a) => a.unknown);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ kind: 'weekly', date, slots });
      toast('Piket yang lalu dicatat.');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Catat bersih-bersih yang lalu">
      <form onSubmit={onSubmit} className="space-y-4">
        <p className="text-ink-soft">
          Salin nama dari pengumuman lama, satu nama per baris. Nama pertama dianggap PJ. Cukup dua
          minggu terakhir; area yang tidak dipakai dikosongkan.
        </p>
        <Field
          label="Tanggal"
          type="date"
          value={date}
          max={addDays(data.today, -1)}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          required
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {data.activePlaces.map((p) => (
            <label key={p.id} className="block">
              <span className="text-sm font-semibold">{p.name}</span>
              <textarea
                value={texts[p.id] ?? ''}
                onChange={(e) => setTexts({ ...texts, [p.id]: e.target.value })}
                rows={3}
                className="mt-1 block w-full rounded-lg border border-control bg-paper p-3 text-base"
              />
            </label>
          ))}
        </div>
        <div className="space-y-2" aria-live="polite">
          {unknown.length > 0 && (
            <Notice tone="warn">
              Tidak ada di daftar santri: {unknown.join(', ')}. Samakan ejaannya dengan menu Santri,
              atau hapus.
            </Notice>
          )}
          {twice.length > 0 && (
            <Notice tone="warn">Tercatat dua kali: {twice.map(data.nameOf).join(', ')}.</Notice>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
        <Button
          type="submit"
          className="min-h-12 w-full"
          disabled={slots.length === 0 || unknown.length > 0 || twice.length > 0 || save.isPending}
        >
          {save.isPending
            ? 'Menyimpan…'
            : slots.length === 0
              ? 'Isi nama dulu'
              : `Catat ${slots.length} orang`}
        </Button>
      </form>
    </Dialog>
  );
}
