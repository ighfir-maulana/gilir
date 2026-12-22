import type { Shift } from '@gilir/scheduler';

export type Turn = 'upcoming' | 'done' | 'never';

export interface DutyFilter {
  readonly turn: Turn | 'all';
  readonly shift: Shift | 'all';
}

export const NO_FILTER: DutyFilter = { turn: 'all', shift: 'all' };

interface LastDuty {
  readonly lastDate: string | null;
  readonly lastShift: number | null;
}

/** Jaga malam ini masih dihitung "akan jaga", sama dengan keterangan di daftar santri. */
export function turnOf({ lastDate }: LastDuty, today: string): Turn {
  if (lastDate === null) return 'never';
  return lastDate >= today ? 'upcoming' : 'done';
}

export function matchesDuty(duty: LastDuty, filter: DutyFilter, today: string): boolean {
  return (
    (filter.turn === 'all' || turnOf(duty, today) === filter.turn) &&
    (filter.shift === 'all' || duty.lastShift === filter.shift)
  );
}
