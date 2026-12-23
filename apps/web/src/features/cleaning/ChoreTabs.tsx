import { useState } from 'react';
import { choreTitle } from '@/lib/chores';
import type { ChoreKind } from '@/services/chores';
import { useChoreSettings } from '@/services/queries';

export const KINDS: readonly ChoreKind[] = ['bathroom', 'weekly', 'tank', 'scrap'];

/** Pilihan terakhir tetap dipakai saat berpindah menu. */
let lastKind: ChoreKind = 'bathroom';

export function useChoreKind(initial: string | null = null) {
  const [kind, setKind] = useState(() => {
    lastKind = KINDS.find((k) => k === initial) ?? lastKind;
    return lastKind;
  });
  return [
    kind,
    (next: ChoreKind) => {
      lastKind = next;
      setKind(next);
    },
  ] as const;
}

/** Berpindah antara jenis piket. `tasks` = jumlah tugas yang menunggu di tiap jenis. */
export function ChoreTabs({
  kind,
  onChange,
  tasks,
}: {
  kind: ChoreKind;
  onChange: (kind: ChoreKind) => void;
  tasks?: Readonly<Record<ChoreKind, number>>;
}) {
  const settings = useChoreSettings();
  return (
    <div role="group" aria-label="Jenis piket" className="mb-6 grid grid-cols-2 gap-2 sm:flex">
      {KINDS.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={kind === k}
          onClick={() => onChange(k)}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-1.5 font-semibold sm:px-5 ${kind === k ? 'border-ink bg-ink text-white' : 'border-control bg-paper'}`}
        >
          {choreTitle(k, settings.data?.find((x) => x.kind === k)?.start_weekday, 'tab')}
          {tasks && tasks[k] > 0 && (
            <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-kunyit px-1.5 text-sm text-ink tabular-nums">
              {tasks[k]}
              <span className="sr-only"> tugas</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
