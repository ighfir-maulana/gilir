import { addDays, assertNightDate, diffDays } from './date';
import { buildRecords, isRecentPair, recordOf, targetShift, type StudentRecord } from './history';
import {
  DEFAULT_CONFIG,
  PEOPLE_PER_NIGHT,
  SHIFTS,
  SLOTS_PER_SHIFT,
  type Assignment,
  type GenerateNightInput,
  type HardViolation,
  type NightDraft,
  type NightSlot,
  type PlacementReason,
  type Result,
  type Shift,
  type Slot,
  type SoftWarning,
} from './types';

export const ALGORITHM_VERSION = '2.1.0';

/**
 * BR-02 & ketersediaan: santri aktif yang tidak tersedia dikeluarkan,
 * begitu juga yang jaga pada malam sebelumnya.
 */
export function eligibleStudents(
  input: Pick<GenerateNightInput, 'night' | 'activeStudentIds' | 'unavailableIds'>,
  records: ReadonlyMap<string, StudentRecord>,
): string[] {
  const yesterday = addDays(input.night, -1);
  return input.activeStudentIds.filter(
    (id) => !input.unavailableIds.has(id) && recordOf(records, id).lastNight !== yesterday,
  );
}

/**
 * Membuat draf satu malam (PRD v2 §9.2). Fungsi murni: hasil hanya bergantung pada input.
 * Gagal (BR-10) bila santri eligible kurang dari jumlah yang dibutuhkan.
 */
export function generateNight(input: GenerateNightInput): Result<NightDraft, HardViolation> {
  assertNightDate(input.night);
  if (input.randomMode && !input.random) {
    throw new TypeError('randomMode membutuhkan fungsi random yang di-seed');
  }
  const config = input.config ?? DEFAULT_CONFIG;
  const pastHistory = input.history.filter((a) => diffDays(a.night, input.night) > 0);
  const records = buildRecords(pastHistory);
  const eligible = eligibleStudents(input, records);

  if (eligible.length < PEOPLE_PER_NIGHT) {
    return {
      ok: false,
      error: {
        code: 'INSUFFICIENT_ELIGIBLE',
        studentIds: eligible,
        message: `Hanya ${eligible.length} santri yang bisa dijadwalkan malam ${input.night}; dibutuhkan ${PEOPLE_PER_NIGHT}.`,
      },
    };
  }

  const tiebreak = new Map<string, number>();
  const byId = [...eligible].sort();
  byId.forEach((id, index) => tiebreak.set(id, input.randomMode ? input.random!() : index));

  // BR-01 & BR-06: paling lama tidak jaga didahulukan (belum pernah = terdepan), lalu jumlah jaga
  // paling sedikit. Mengutamakan jeda (bukan total) mencegah santri baru/kembali dari cuti
  // dijadwalkan beruntun untuk "mengejar" total santri lama.
  const ordered = [...eligible].sort((a, b) => {
    const ra = recordOf(records, a);
    const rb = recordOf(records, b);
    return (
      compareLastNight(ra.lastNight, rb.lastNight) ||
      ra.totalDuties - rb.totalDuties ||
      tiebreak.get(a)! - tiebreak.get(b)!
    );
  });

  const window = selectionWindow(ordered, records, config.selectionSlackNights);
  const slots = placeIntoShifts(window, records, config.pairLookback);

  return {
    ok: true,
    value: {
      night: input.night,
      slots,
      warnings: collectWarnings(slots, records, config.pairLookback),
      reasons: slots.map((s) => reasonFor(s, input.night, records)),
    },
  };
}

function compareLastNight(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return diffDays(b, a);
}

/**
 * Kandidat = enam santri teratas ditambah santri yang jaga terakhirnya paling lambat
 * `slackNights` malam setelah santri ke-6. Kelonggaran ini memberi ruang memenuhi rotasi
 * shift (BR-03) tanpa mengorbankan keadilan jeda.
 */
function selectionWindow(
  ordered: readonly string[],
  records: ReadonlyMap<string, StudentRecord>,
  slackNights: number,
): string[] {
  const cutoff = recordOf(records, ordered[PEOPLE_PER_NIGHT - 1]!).lastNight;
  if (cutoff === null) {
    return ordered.filter((id) => recordOf(records, id).lastNight === null);
  }
  return ordered.filter((id) => {
    const last = recordOf(records, id).lastNight;
    return last === null || diffDays(cutoff, last) <= slackNights;
  });
}

function placeIntoShifts(
  window: readonly string[],
  records: ReadonlyMap<string, StudentRecord>,
  pairLookback: number,
): NightSlot[] {
  const byShift = new Map<Shift, string[]>(SHIFTS.map((s) => [s, []]));
  const placed = new Set<string>();
  const isFull = () => placed.size === PEOPLE_PER_NIGHT;
  const fits = (id: string, shift: Shift, avoidPairs: boolean) => {
    const members = byShift.get(shift)!;
    if (members.length >= SLOTS_PER_SHIFT) return false;
    return !avoidPairs || members.every((m) => !isRecentPair(records, id, m, pairLookback));
  };
  const place = (id: string, shift: Shift) => {
    byShift.get(shift)!.push(id);
    placed.add(id);
  };

  // Tahap a: tempatkan di target shift (BR-03) tanpa pasangan berulang (BR-05).
  for (const id of window) {
    if (isFull()) break;
    const target = targetShift(recordOf(records, id).lastShift);
    if (fits(id, target, true)) place(id, target);
  }

  // Tahap b: isi slot kosong dengan kandidat berprioritas tertinggi.
  // Utamakan shift yang tidak sama dengan shift terakhirnya (BR-04), lalu longgarkan BR-05.
  for (const avoidPairs of [true, false]) {
    for (const id of window) {
      if (isFull()) break;
      if (placed.has(id)) continue;
      const last = recordOf(records, id).lastShift;
      const options = [...SHIFTS].sort((a, b) => Number(a === last) - Number(b === last));
      const shift = options.find((s) => fits(id, s, avoidPairs));
      if (shift !== undefined) place(id, shift);
    }
  }

  return SHIFTS.flatMap((shift) =>
    byShift.get(shift)!.map((studentId, i) => ({ shift, slot: (i + 1) as Slot, studentId })),
  );
}

/** Daftar pelanggaran aturan lunak (BR-03, BR-04, BR-05) pada satu malam. */
export function collectWarnings(
  slots: readonly NightSlot[],
  records: ReadonlyMap<string, StudentRecord>,
  pairLookback: number,
): SoftWarning[] {
  const warnings: SoftWarning[] = [];
  for (const s of slots) {
    const rec = recordOf(records, s.studentId);
    // Santri tanpa riwayat belum punya rotasi untuk dilanggar; peringatan hanya mengganggu.
    if (rec.lastShift !== null && targetShift(rec.lastShift) !== s.shift) {
      warnings.push({ code: 'ROTATION_BROKEN', studentIds: [s.studentId], shift: s.shift });
    }
    if (rec.lastShift === s.shift) {
      warnings.push({ code: 'SAME_SHIFT_REPEAT', studentIds: [s.studentId], shift: s.shift });
    }
  }
  for (const shift of SHIFTS) {
    const [a, b] = slots.filter((s) => s.shift === shift).map((s) => s.studentId);
    if (a && b && isRecentPair(records, a, b, pairLookback)) {
      warnings.push({ code: 'PAIR_REPEAT', studentIds: [a, b], shift });
    }
  }
  return warnings;
}

function reasonFor(
  slot: NightSlot,
  night: string,
  records: ReadonlyMap<string, StudentRecord>,
): PlacementReason {
  const rec = recordOf(records, slot.studentId);
  return {
    studentId: slot.studentId,
    targetShift: targetShift(rec.lastShift),
    assignedShift: slot.shift,
    totalDuties: rec.totalDuties,
    nightsSinceLast: rec.lastNight === null ? null : diffDays(rec.lastNight, night),
  };
}

export interface GenerateRangeInput extends Omit<GenerateNightInput, 'night' | 'unavailableIds'> {
  readonly startNight: string;
  readonly nights: number;
  /** Ketidaktersediaan per malam. */
  readonly unavailableOn: (night: string) => ReadonlySet<string>;
}

/** FR-3.3: generate beberapa malam berantai; hasil malam H menjadi riwayat malam H+1. */
export function generateRange(
  input: GenerateRangeInput,
): Result<NightDraft[], HardViolation & { night: string }> {
  const drafts: NightDraft[] = [];
  let history: Assignment[] = [...input.history];
  for (let i = 0; i < input.nights; i++) {
    const night = addDays(input.startNight, i);
    const result = generateNight({
      ...input,
      night,
      unavailableIds: input.unavailableOn(night),
      history,
    });
    if (!result.ok) return { ok: false, error: { ...result.error, night } };
    drafts.push(result.value);
    history = [...history, ...result.value.slots.map((s) => ({ ...s, night }))];
  }
  return { ok: true, value: drafts };
}
