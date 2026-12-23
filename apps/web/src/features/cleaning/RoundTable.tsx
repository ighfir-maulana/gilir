import type { ChoreRound } from '@/services/chores';
import type { ChoreData } from './useChoreData';

/** Tempat dan nama yang bertugas. `onReplace` menampilkan tombol Ganti di tiap baris. */
export function RoundTable({
  round,
  data,
  awayIds,
  onReplace,
}: {
  round: ChoreRound;
  data: Pick<ChoreData, 'nameOf' | 'placeOf'>;
  awayIds?: ReadonlySet<string>;
  onReplace?: (placeId: string) => void;
}) {
  return (
    <ul className="grid gap-x-8 sm:grid-cols-2">
      {round.slots.map((s) => (
        <li
          key={s.placeId}
          className="flex min-h-12 items-center gap-3 border-b border-line py-1.5 wrap-anywhere"
        >
          <span className="w-2/5 shrink-0 text-ink-soft">{data.placeOf(s.placeId)}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{data.nameOf(s.studentId)}</span>
            {awayIds?.has(s.studentId) && (
              <span className="block text-sm font-semibold text-danger">Berhalangan</span>
            )}
          </span>
          {onReplace && (
            <button
              type="button"
              onClick={() => onReplace(s.placeId)}
              className="min-h-11 shrink-0 rounded-lg px-3 font-semibold text-daun hover:bg-daun/10"
            >
              Ganti
              <span className="sr-only"> {data.nameOf(s.studentId)}</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
