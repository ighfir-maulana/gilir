import type { Shift } from '@gilir/scheduler';
import type { ManualDuty, NightWithSlots } from '@/services/api';

export interface PastDuty {
  readonly night: string;
  readonly shift: Shift;
  /** Catatan yang bisa diubah; null bila berasal dari jadwal sah. */
  readonly manual: ManualDuty | null;
}

/** Jaga yang sudah lewat, terbaru di atas, dari jadwal sah dan catatan manual. */
export function pastDuties(
  studentId: string,
  today: string,
  nights: readonly NightWithSlots[],
  manual: readonly ManualDuty[],
): PastDuty[] {
  const scheduled = nights
    .filter((n) => n.status === 'published' && n.night_date < today)
    .flatMap((n) =>
      n.slots
        .filter((s) => s.studentId === studentId)
        .map((s) => ({ night: n.night_date, shift: s.shift, manual: null })),
    );
  const recorded = manual
    .filter((m) => m.student_id === studentId)
    .map((m) => ({ night: m.night_date, shift: m.shift as Shift, manual: m }));
  return [...scheduled, ...recorded].sort((a, b) => b.night.localeCompare(a.night));
}
