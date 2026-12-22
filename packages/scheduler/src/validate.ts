import { addDays } from './date';
import { collectWarnings } from './generate';
import { buildRecords } from './history';
import {
  DEFAULT_CONFIG,
  PEOPLE_PER_NIGHT,
  SHIFTS,
  SLOTS,
  type Assignment,
  type HardViolation,
  type NightSlot,
  type SchedulerConfig,
  type SoftWarning,
} from './types';

export interface ValidateNightInput {
  readonly night: string;
  readonly slots: readonly NightSlot[];
  readonly activeStudentIds: readonly string[];
  readonly unavailableIds: ReadonlySet<string>;
  /** Seluruh riwayat lain (malam sebelum DAN sesudah, termasuk draf berantai). */
  readonly otherNights: readonly Assignment[];
  readonly config?: SchedulerConfig;
}

export interface ValidationReport {
  readonly hard: readonly HardViolation[];
  readonly soft: readonly SoftWarning[];
}

/**
 * Memeriksa satu malam (mis. setelah tukar manual, FR-4.2) terhadap aturan keras dan lunak.
 * Aturan keras yang dilanggar wajib ditolak oleh UI dan oleh fungsi publish di database.
 */
export function validateNight(input: ValidateNightInput): ValidationReport {
  const hard: HardViolation[] = [];
  const ids = input.slots.map((s) => s.studentId);
  const active = new Set(input.activeStudentIds);

  const complete =
    input.slots.length === PEOPLE_PER_NIGHT &&
    SHIFTS.every((shift) =>
      SLOTS.every((slot) => input.slots.some((s) => s.shift === shift && s.slot === slot)),
    );
  if (!complete) {
    hard.push({
      code: 'INCOMPLETE_NIGHT',
      studentIds: [],
      message: 'Setiap shift harus diisi tepat 2 santri.',
    });
  }

  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (duplicates.length > 0) {
    hard.push({
      code: 'DUPLICATE_STUDENT',
      studentIds: [...new Set(duplicates)],
      message: 'Santri yang sama dijadwalkan lebih dari sekali.',
    });
  }

  const inactive = ids.filter((id) => !active.has(id));
  if (inactive.length > 0) {
    hard.push({
      code: 'NOT_ACTIVE',
      studentIds: inactive,
      message: 'Santri tidak aktif (alumni) tidak boleh dijadwalkan.',
    });
  }

  const unavailable = ids.filter((id) => input.unavailableIds.has(id));
  if (unavailable.length > 0) {
    hard.push({
      code: 'UNAVAILABLE',
      studentIds: unavailable,
      message: 'Santri sedang izin/cuti/sakit pada malam ini.',
    });
  }

  const neighbours = new Set([addDays(input.night, -1), addDays(input.night, 1)]);
  const consecutive = ids.filter((id) =>
    input.otherNights.some((a) => a.studentId === id && neighbours.has(a.night)),
  );
  if (consecutive.length > 0) {
    hard.push({
      code: 'CONSECUTIVE_NIGHT',
      studentIds: [...new Set(consecutive)],
      message: 'Santri tidak boleh jaga dua malam berturut-turut.',
    });
  }

  const before = input.otherNights.filter((a) => a.night < input.night);
  const soft = collectWarnings(
    input.slots,
    buildRecords(before),
    (input.config ?? DEFAULT_CONFIG).pairLookback,
  );
  return { hard, soft };
}
