import { diffDays } from './date';
import type { Assignment, NightDate, Shift } from './types';

/** Ringkasan riwayat jaga satu santri, diturunkan dari daftar penugasan. */
export interface StudentRecord {
  readonly totalDuties: number;
  readonly lastNight: NightDate | null;
  readonly lastShift: Shift | null;
  /** Pasangan per putaran, dari yang terbaru. `null` bila tidak berpasangan. */
  readonly partnersNewestFirst: readonly (string | null)[];
}

const EMPTY_RECORD: StudentRecord = {
  totalDuties: 0,
  lastNight: null,
  lastShift: null,
  partnersNewestFirst: [],
};

/** BR-03: shift berikutnya menurut rotasi 1 → 2 → 3 → 1. Belum pernah jaga → Shift 1. */
export function targetShift(lastShift: Shift | null): Shift {
  if (lastShift === 1) return 2;
  if (lastShift === 2) return 3;
  return 1;
}

/** Membangun ringkasan riwayat per santri. Urutan `history` tidak berpengaruh. */
export function buildRecords(history: readonly Assignment[]): Map<string, StudentRecord> {
  const sorted = [...history].sort(
    (a, b) => diffDays(b.night, a.night) || a.shift - b.shift || a.slot - b.slot,
  );
  const partnerOf = new Map<string, string>();
  const groups = new Map<string, string[]>();
  for (const a of sorted) {
    const key = `${a.night}#${a.shift}`;
    const members = groups.get(key) ?? [];
    members.push(a.studentId);
    groups.set(key, members);
  }
  for (const [key, members] of groups) {
    if (members.length === 2) {
      partnerOf.set(`${key}#${members[0]}`, members[1]!);
      partnerOf.set(`${key}#${members[1]}`, members[0]!);
    }
  }

  const records = new Map<string, StudentRecord>();
  // `sorted` urut dari terlama ke terbaru, sehingga entri terakhir menjadi "terakhir jaga".
  for (const a of sorted) {
    const prev = records.get(a.studentId) ?? EMPTY_RECORD;
    records.set(a.studentId, {
      totalDuties: prev.totalDuties + 1,
      lastNight: a.night,
      lastShift: a.shift,
      partnersNewestFirst: [
        partnerOf.get(`${a.night}#${a.shift}#${a.studentId}`) ?? null,
        ...prev.partnersNewestFirst,
      ],
    });
  }
  return records;
}

export function recordOf(records: ReadonlyMap<string, StudentRecord>, id: string): StudentRecord {
  return records.get(id) ?? EMPTY_RECORD;
}

/** BR-05: apakah `a` dan `b` pernah berpasangan dalam `lookback` putaran terakhir salah satunya. */
export function isRecentPair(
  records: ReadonlyMap<string, StudentRecord>,
  a: string,
  b: string,
  lookback: number,
): boolean {
  const recentOf = (id: string) => recordOf(records, id).partnersNewestFirst.slice(0, lookback);
  return recentOf(a).includes(b) || recentOf(b).includes(a);
}
