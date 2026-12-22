/** Nomor shift jaga malam. 1: 21.00–23.30, 2: 23.30–02.00, 3: 02.00–Subuh. */
export type Shift = 1 | 2 | 3;

/** Posisi di dalam satu shift (setiap shift diisi dua santri). */
export type Slot = 1 | 2;

/** Tanggal "Malam H" dalam format ISO 8601 `YYYY-MM-DD` (zona Asia/Jakarta). */
export type NightDate = string;

export const SHIFTS: readonly Shift[] = [1, 2, 3] as const;
export const SLOTS: readonly Slot[] = [1, 2] as const;
export const SLOTS_PER_SHIFT = SLOTS.length;
export const PEOPLE_PER_NIGHT = SHIFTS.length * SLOTS_PER_SHIFT;

/** Satu penugasan: satu santri, satu shift, satu malam. */
export interface Assignment {
  readonly night: NightDate;
  readonly shift: Shift;
  readonly slot: Slot;
  readonly studentId: string;
}

/** Penugasan untuk satu malam, tanpa tanggal (bagian dari draf). */
export interface NightSlot {
  readonly shift: Shift;
  readonly slot: Slot;
  readonly studentId: string;
}

export interface SchedulerConfig {
  /** BR-05: jumlah putaran terakhir yang diperiksa untuk pasangan berulang. */
  readonly pairLookback: number;
  /** Kelonggaran (malam) jendela kandidat setelah santri ke-6 untuk memenuhi rotasi shift. */
  readonly selectionSlackNights: number;
}

export const DEFAULT_CONFIG: SchedulerConfig = { pairLookback: 2, selectionSlackNights: 1 };

export interface GenerateNightInput {
  readonly night: NightDate;
  /** ID santri aktif (bukan alumni). */
  readonly activeStudentIds: readonly string[];
  /** ID santri yang tidak tersedia pada malam ini. */
  readonly unavailableIds: ReadonlySet<string>;
  /** Riwayat penugasan sebelum malam ini (terpublikasi + draf berantai). */
  readonly history: readonly Assignment[];
  /** Aktifkan tiebreak acak. Bila false, tiebreak memakai urutan ID (deterministik). */
  readonly randomMode: boolean;
  /** Sumber angka acak [0, 1). Wajib bila randomMode = true. */
  readonly random?: () => number;
  readonly config?: SchedulerConfig;
}

export type WarningCode = 'ROTATION_BROKEN' | 'SAME_SHIFT_REPEAT' | 'PAIR_REPEAT';

export interface SoftWarning {
  readonly code: WarningCode;
  readonly studentIds: readonly string[];
  readonly shift: Shift;
}

export interface PlacementReason {
  readonly studentId: string;
  readonly targetShift: Shift;
  readonly assignedShift: Shift;
  readonly totalDuties: number;
  /** Jumlah malam sejak jaga terakhir; null bila belum pernah jaga. */
  readonly nightsSinceLast: number | null;
}

export interface NightDraft {
  readonly night: NightDate;
  readonly slots: readonly NightSlot[];
  readonly warnings: readonly SoftWarning[];
  readonly reasons: readonly PlacementReason[];
}

export type HardViolationCode =
  | 'INSUFFICIENT_ELIGIBLE'
  | 'CONSECUTIVE_NIGHT'
  | 'UNAVAILABLE'
  | 'NOT_ACTIVE'
  | 'DUPLICATE_STUDENT'
  | 'INCOMPLETE_NIGHT';

export interface HardViolation {
  readonly code: HardViolationCode;
  readonly studentIds: readonly string[];
  readonly message: string;
}

export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
