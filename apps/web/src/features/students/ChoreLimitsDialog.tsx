import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Notice } from '@/components/ui';
import { KINDS } from '@/features/cleaning/ChoreTabs';
import { choreTitle } from '@/lib/chores';
import type { Student } from '@/services/api';
import {
  saveChoreLimits,
  type ChoreKind,
  type ChoreLimits,
  type ChorePlace,
} from '@/services/chores';
import { useChoreSettings, useInvalidatingMutation } from '@/services/queries';

/** Di tengah kalimat hanya huruf pertama yang mengecil, supaya nama hari tetap berhuruf besar. */
const inSentence = (title: string) => title.charAt(0).toLowerCase() + title.slice(1);

/** Batasan seseorang sebagai kalimat; null = ikut semuanya. */
export function describeLimits(
  limits: ChoreLimits | null,
  places: readonly ChorePlace[],
  weekday: number | undefined,
): string | null {
  if (!limits) return null;
  const kinds = KINDS.filter((k) => limits.skip_kinds.includes(k));
  const areas = places.filter((p) => p.is_active && limits.avoid_places.includes(p.id));
  const parts = [
    kinds.length > 0 &&
      `Tidak ikut ${kinds.map((k) => inSentence(choreTitle(k, weekday, 'tab'))).join(', ')}.`,
    areas.length > 0 && `Tidak di area ${areas.map((p) => p.name).join(', ')}.`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : null;
}

const toggled = <T,>(set: ReadonlySet<T>, value: T) => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};

/** CR-13: piket yang tidak diikuti seseorang, dan area yang tidak boleh diberikan kepadanya. */
export function ChoreLimitsDialog({
  student,
  existing: initial,
  places,
  onClose,
}: {
  student: Student;
  existing: ChoreLimits | null;
  places: readonly ChorePlace[];
  onClose: () => void;
}) {
  const toast = useToast();
  const settings = useChoreSettings();
  // Dikunci saat dibuka, agar perubahan dari admin lain ketahuan.
  const [existing] = useState(initial);
  const [skip, setSkip] = useState<ReadonlySet<ChoreKind>>(new Set(existing?.skip_kinds));
  const [avoid, setAvoid] = useState<ReadonlySet<string>>(new Set(existing?.avoid_places));
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(saveChoreLimits);
  const weekday = settings.data?.find((s) => s.kind === 'weekly')?.start_weekday;
  const areas = places.filter((p) => p.kind === 'weekly' && p.is_active);
  const nowhere = !skip.has('weekly') && areas.length > 0 && areas.every((a) => avoid.has(a.id));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({
        studentId: student.id,
        skipKinds: [...skip],
        avoidPlaces: [...avoid],
        existing,
      });
      toast(`Piket yang diikuti ${student.nickname} disimpan.`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const box = (key: string, label: string, checked: boolean, onChange: () => void) => (
    <label
      key={key}
      className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line py-1.5 wrap-anywhere"
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="size-5 shrink-0 accent-daun"
      />
      {label}
    </label>
  );

  return (
    <Dialog open onClose={onClose} title={`Piket yang diikuti ${student.nickname}`}>
      <form onSubmit={onSubmit} className="space-y-5">
        <p className="text-ink-soft">
          Berlaku sampai diubah lagi. Alasannya tidak perlu ditulis. Kalau hanya beberapa hari,
          catat sebagai izin atau sakit saja.
        </p>
        <fieldset>
          <legend className="font-bold">Tidak ikut piket</legend>
          <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
            {KINDS.map((k) =>
              box(k, choreTitle(k, weekday, 'tab'), skip.has(k), () => setSkip(toggled(skip, k))),
            )}
          </div>
        </fieldset>
        {!skip.has('weekly') && areas.length > 0 && (
          <fieldset>
            <legend className="font-bold">
              Tidak boleh di area {inSentence(choreTitle('weekly', weekday))}
            </legend>
            <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
              {areas.map((a) =>
                box(a.id, a.name, avoid.has(a.id), () => setAvoid(toggled(avoid, a.id))),
              )}
            </div>
          </fieldset>
        )}
        {nowhere && (
          <Notice tone="warn">
            Semua area dicentang, jadi {student.nickname} tidak mendapat area sama sekali.
          </Notice>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" className="min-h-12 w-full" disabled={save.isPending}>
          {save.isPending ? 'Menyimpan…' : 'Simpan'}
        </Button>
      </form>
    </Dialog>
  );
}
