import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Notice } from '@/components/ui';
import type { AdjustItem } from '@/lib/chores';
import { formatWaDate } from '@/lib/dates';
import { reviseChoreRound } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import type { ChoreData } from './useChoreData';

/** Memperlihatkan akibat izin, batasan, dan santri baru, lalu menyimpannya dengan satu ketukan. */
export function AdjustWeeklyDialog({
  items,
  data,
  onClose,
}: {
  items: readonly AdjustItem[];
  data: ChoreData;
  onClose: () => void;
}) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(async (list: readonly AdjustItem[]) => {
    for (const { round, adjustment } of list) {
      await reviseChoreRound({
        round,
        slots: adjustment.slots,
        reason: 'Penyesuaian izin, batasan, dan daftar santri',
      });
    }
  });

  async function onSave() {
    setError(null);
    try {
      await save.mutateAsync(items);
      toast('Jadwal disesuaikan. Bagikan lagi kalau sudah telanjur dikirim.');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Sesuaikan jadwal">
      <p className="text-ink-soft">
        Hanya yang tertulis di bawah ini yang berubah. Susunan lainnya tetap.
      </p>
      <div
        role="region"
        aria-label="Daftar perubahan"
        tabIndex={0}
        className="mt-3 max-h-[50dvh] space-y-4 overflow-y-auto"
      >
        {items.map(({ round, adjustment }) => {
          const before = new Map(round.slots.map((s) => [s.studentId, s]));
          return (
            <section key={round.id}>
              <h3 className="font-bold">{formatWaDate(round.starts_on)}</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {adjustment.removed.map((id) => (
                  <li key={id}>
                    {data.nameOf(id)} dikeluarkan dari {data.placeOf(before.get(id)!.placeId)}
                  </li>
                ))}
                {adjustment.slots.map((s) => {
                  const old = before.get(s.studentId);
                  const place = data.placeOf(s.placeId);
                  const name = data.nameOf(s.studentId);
                  if (!old) {
                    return (
                      <li key={s.studentId}>
                        {name} masuk {place}
                      </li>
                    );
                  }
                  if (old.placeId !== s.placeId) {
                    return (
                      <li key={s.studentId}>
                        {name} pindah ke {place}
                      </li>
                    );
                  }
                  return null;
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      <Button
        className="mt-5 min-h-12 w-full text-base"
        disabled={save.isPending}
        onClick={() => void onSave()}
      >
        {save.isPending ? 'Menyimpan…' : 'Simpan penyesuaian'}
      </Button>
    </Dialog>
  );
}
