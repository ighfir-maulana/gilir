import type { Unavailability } from '@/services/api';

export function unavailableOn(periods: readonly Unavailability[], night: string): Set<string> {
  return new Set(
    periods
      .filter((p) => p.starts_on <= night && (p.ends_on === null || p.ends_on >= night))
      .map((p) => p.student_id),
  );
}

/** Berhalangan di hari mana pun dalam rentang ini (inklusif). */
export function unavailableBetween(
  periods: readonly Unavailability[],
  from: string,
  to: string,
): Set<string> {
  return new Set(
    periods
      .filter((p) => p.starts_on <= to && (p.ends_on === null || p.ends_on >= from))
      .map((p) => p.student_id),
  );
}
