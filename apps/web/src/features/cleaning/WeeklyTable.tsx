import { groupByArea } from '@/lib/chores';
import type { ChoreRound } from '@/services/chores';
import type { ChoreData } from './useChoreData';

/** Susunan per area untuk piket yang dikerjakan beberapa orang. `onPick` menjadikan tiap nama tombol. */
export function WeeklyTable({
  round,
  data,
  awayIds,
  onPick,
}: {
  round: ChoreRound;
  data: Pick<ChoreData, 'nameOf' | 'placeOf'>;
  awayIds?: ReadonlySet<string>;
  onPick?: (studentId: string) => void;
}) {
  return (
    <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
      {groupByArea(round.slots).map(({ placeId, people }) => (
        <li key={placeId} className="border-b border-line py-3 wrap-anywhere">
          {placeId && <p className="text-ink-soft">{data.placeOf(placeId)}</p>}
          <ul className={`mt-0.5 flex flex-wrap gap-x-4 ${onPick ? 'gap-y-2 pt-1' : ''}`}>
            {people.map((id) => {
              const label = (
                <>
                  {data.nameOf(id)}
                  {awayIds?.has(id) && (
                    <span className="text-sm font-semibold text-danger"> berhalangan</span>
                  )}
                </>
              );
              return (
                <li key={id} className="font-bold">
                  {onPick ? (
                    <button
                      type="button"
                      onClick={() => onPick(id)}
                      className="min-h-11 rounded-lg border border-control bg-paper px-3 transition-colors hover:border-daun hover:bg-daun/5"
                    >
                      <span className="sr-only">Ubah </span>
                      {label}
                    </button>
                  ) : (
                    label
                  )}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}
