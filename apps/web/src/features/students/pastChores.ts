import { isOverdue } from '@/lib/chores';
import type { ChoreDuty, ChoreKind, ChoreRound } from '@/services/chores';

export interface PastChore {
  readonly kind: ChoreKind;
  readonly date: string;
  /** Null = tempatnya tidak diingat. */
  readonly placeId: string | null;
  readonly isLead: boolean;
  /** Dari mana giliran ini: catatan yang bisa diubah, atau jadwal yang sudah lewat. */
  readonly source: { readonly duty: ChoreDuty } | { readonly roundId: string };
}

/** Piket kebersihan yang sudah lewat, terbaru di atas, dari jadwal sah dan catatan per orang. */
export function pastChores(
  studentId: string,
  now: string,
  rounds: readonly ChoreRound[],
  duties: readonly ChoreDuty[],
): PastChore[] {
  const scheduled = rounds
    .filter((r) => r.status === 'published' && isOverdue(r, now))
    .flatMap((r) =>
      r.slots
        .filter((s) => s.studentId === studentId)
        .map((s) => ({
          kind: r.kind,
          date: r.starts_on,
          placeId: s.placeId,
          isLead: r.kind === 'weekly' && s.isLead,
          source: { roundId: r.id },
        })),
    );
  const recorded = duties
    .filter((d) => d.student_id === studentId)
    .map((d) => ({
      kind: d.kind,
      date: d.done_on,
      placeId: d.place_id,
      isLead: d.is_lead,
      source: { duty: d },
    }));
  return [...scheduled, ...recorded].sort((a, b) => b.date.localeCompare(a.date));
}
