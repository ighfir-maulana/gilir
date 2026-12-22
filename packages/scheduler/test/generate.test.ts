import { describe, expect, it } from 'vitest';
import {
  addDays,
  buildRecords,
  createSeededRandom,
  diffDays,
  generateNight,
  generateRange,
  targetShift,
  type Assignment,
} from '../src';
import { ids } from './helpers';

const NIGHT = '2026-12-20';

const base = (overrides: Partial<Parameters<typeof generateNight>[0]> = {}) => ({
  night: NIGHT,
  activeStudentIds: ids(38),
  unavailableIds: new Set<string>(),
  history: [] as Assignment[],
  randomMode: false,
  ...overrides,
});

function expectOk<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(`Diharapkan ok, didapat ${JSON.stringify(r.error)}`);
  return r.value;
}

describe('targetShift (BR-03)', () => {
  it('memutar 1 → 2 → 3 → 1 dan santri baru mulai Shift 1', () => {
    expect(targetShift(null)).toBe(1);
    expect(targetShift(1)).toBe(2);
    expect(targetShift(2)).toBe(3);
    expect(targetShift(3)).toBe(1);
  });
});

describe('date utils', () => {
  it('menangani pergantian bulan, tahun, dan kabisat', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(diffDays('2026-12-20', '2027-01-02')).toBe(13);
  });

  it('menolak tanggal tidak valid', () => {
    expect(() => generateNight(base({ night: '2026-02-30' }))).toThrow(RangeError);
    expect(() => generateNight(base({ night: '20-12-2026' }))).toThrow(RangeError);
  });
});

describe('generateNight', () => {
  it('menghasilkan 6 santri unik, 2 per shift', () => {
    const draft = expectOk(generateNight(base()));
    expect(draft.slots).toHaveLength(6);
    expect(new Set(draft.slots.map((s) => s.studentId)).size).toBe(6);
    for (const shift of [1, 2, 3]) {
      expect(draft.slots.filter((s) => s.shift === shift)).toHaveLength(2);
    }
  });

  it('deterministik saat mode acak OFF', () => {
    expect(generateNight(base())).toEqual(generateNight(base()));
  });

  it('dapat direproduksi dengan seed yang sama saat mode acak ON', () => {
    const run = (seed: number) =>
      generateNight(base({ randomMode: true, random: createSeededRandom(seed) }));
    expect(run(42)).toEqual(run(42));
  });

  it('mewajibkan fungsi random saat mode acak ON', () => {
    expect(() => generateNight(base({ randomMode: true }))).toThrow(TypeError);
  });

  it('BR-02: tidak memilih santri yang jaga malam sebelumnya', () => {
    const yesterday = expectOk(generateNight(base({ night: addDays(NIGHT, -1) })));
    const history = yesterday.slots.map((s) => ({ ...s, night: addDays(NIGHT, -1) }));
    const draft = expectOk(generateNight(base({ history, activeStudentIds: ids(12) })));
    const yesterdayIds = new Set(history.map((a) => a.studentId));
    expect(draft.slots.some((s) => yesterdayIds.has(s.studentId))).toBe(false);
  });

  it('BR-10: gagal jelas bila santri eligible kurang dari 6', () => {
    const r = generateNight(base({ activeStudentIds: ids(8), unavailableIds: new Set(ids(3)) }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('INSUFFICIENT_ELIGIBLE');
      expect(r.error.studentIds).toHaveLength(5);
    }
  });

  it('tidak menjadwalkan santri yang tidak tersedia', () => {
    const unavailable = new Set(ids(30));
    const draft = expectOk(generateNight(base({ unavailableIds: unavailable })));
    expect(draft.slots.every((s) => !unavailable.has(s.studentId))).toBe(true);
  });

  it('BR-06: santri baru langsung terjadwal di Shift 1', () => {
    const roster = ids(20);
    const history: Assignment[] = roster.slice(0, 18).flatMap((id, i) => [
      {
        night: addDays(NIGHT, -3 - (i % 3)),
        shift: ((i % 3) + 1) as 1 | 2 | 3,
        slot: 1 as const,
        studentId: id,
      },
    ]);
    const draft = expectOk(generateNight(base({ activeStudentIds: roster, history })));
    for (const id of roster.slice(18)) {
      expect(draft.slots.find((s) => s.studentId === id)?.shift).toBe(1);
    }
  });

  it('mengabaikan riwayat pada/sesudah malam yang di-generate', () => {
    const future: Assignment[] = [
      { night: addDays(NIGHT, 3), shift: 1, slot: 1, studentId: 's000' },
    ];
    expect(generateNight(base({ history: future }))).toEqual(generateNight(base()));
  });

  it('menyertakan alasan untuk setiap penempatan', () => {
    const draft = expectOk(generateNight(base()));
    expect(draft.reasons).toHaveLength(6);
    expect(draft.reasons.every((r) => r.nightsSinceLast === null && r.totalDuties === 0)).toBe(
      true,
    );
  });
});

describe('generateRange (FR-3.3)', () => {
  it('membuat 7 malam berantai tanpa santri jaga berturut-turut', () => {
    const r = generateRange({
      startNight: NIGHT,
      nights: 7,
      activeStudentIds: ids(38),
      unavailableOn: () => new Set(),
      history: [],
      randomMode: false,
    });
    const drafts = expectOk(r);
    expect(drafts).toHaveLength(7);
    expect(drafts.flatMap((d) => d.slots)).toHaveLength(42);
    for (let i = 1; i < drafts.length; i++) {
      const prev = new Set(drafts[i - 1]!.slots.map((s) => s.studentId));
      expect(drafts[i]!.slots.some((s) => prev.has(s.studentId))).toBe(false);
    }
  });

  it('melaporkan malam yang gagal', () => {
    const r = generateRange({
      startNight: NIGHT,
      nights: 3,
      activeStudentIds: ids(12),
      unavailableOn: (night) => (night === addDays(NIGHT, 2) ? new Set(ids(7)) : new Set()),
      history: [],
      randomMode: false,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.night).toBe(addDays(NIGHT, 2));
  });
});

describe('buildRecords', () => {
  it('mencatat total, shift terakhir, dan pasangan dari yang terbaru', () => {
    const records = buildRecords([
      { night: '2026-12-10', shift: 1, slot: 1, studentId: 'a' },
      { night: '2026-12-10', shift: 1, slot: 2, studentId: 'b' },
      { night: '2026-12-18', shift: 2, slot: 1, studentId: 'a' },
      { night: '2026-12-18', shift: 2, slot: 2, studentId: 'c' },
    ]);
    expect(records.get('a')).toEqual({
      totalDuties: 2,
      lastNight: '2026-12-18',
      lastShift: 2,
      partnersNewestFirst: ['c', 'b'],
    });
  });
});
