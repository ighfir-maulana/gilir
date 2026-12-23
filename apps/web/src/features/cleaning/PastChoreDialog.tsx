import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Field, Notice, SelectField } from '@/components/ui';
import { isOverdue } from '@/lib/chores';
import { addDays, weekdayOf } from '@/lib/dates';
import { recordPastChore } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import type { ChoreData } from './useChoreData';

/** Piket sebelum aplikasi dipakai, supaya antreannya tidak mulai dari nol. */
export function PastChoreDialog({ data, onClose }: { data: ChoreData; onClose: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(() => {
    const taken = new Set(data.rounds.map((r) => r.starts_on));
    let d = addDays(data.today, -1);
    while (weekdayOf(d) !== data.settings?.start_weekday || taken.has(d)) d = addDays(d, -1);
    return d;
  });
  const [people, setPeople] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(recordPastChore);

  const slots = data.activePlaces
    .map((p) => ({ placeId: p.id, studentId: people[p.id] ?? '' }))
    .filter((s) => s.studentId !== '');
  const used = new Set(slots.map((s) => s.studentId));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ date, slots });
      const due_on = addDays(date, data.settings?.due_days ?? 0);
      const due_time = data.settings?.due_time ?? '00:00';
      toast(
        isOverdue({ starts_on: date, due_on, due_time }, data.now)
          ? 'Piket yang lalu dicatat.'
          : 'Dicatat. Batas waktunya belum lewat, jadi tampil di Beranda.',
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Catat kuras yang lalu">
      <form onSubmit={onSubmit} className="space-y-4">
        <p className="text-ink-soft">
          Yang tercatat di sini dihitung sudah mendapat giliran. Kosongkan tempat yang Anda tidak
          ingat.
        </p>
        <Field
          label="Tanggal mulai"
          type="date"
          value={date}
          max={addDays(data.today, -1)}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          required
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {data.activePlaces.map((p) => (
            <SelectField
              key={p.id}
              label={p.name}
              value={people[p.id] ?? ''}
              onChange={(e) => setPeople({ ...people, [p.id]: e.target.value })}
            >
              <option value="">Tidak diisi</option>
              {data.activeIds
                .filter((id) => !used.has(id) || people[p.id] === id)
                .map((id) => (
                  <option key={id} value={id}>
                    {data.nameOf(id)}
                  </option>
                ))}
            </SelectField>
          ))}
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button
          type="submit"
          className="min-h-12 w-full"
          disabled={slots.length === 0 || save.isPending}
        >
          {save.isPending
            ? 'Menyimpan…'
            : slots.length === 0
              ? 'Pilih nama dulu'
              : `Catat ${slots.length} orang`}
        </Button>
      </form>
    </Dialog>
  );
}
