import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  adjustWeekly,
  createSeededRandom,
  generateWeekly,
  generateWeeklyRange,
  isRecentArea,
  weeklySizes,
  type ChoreAssignment,
  type ChoreSlot,
  type WeeklyPlace,
} from '../src';
import { ids } from './helpers';

const START = '2027-01-01';
const WEEKS = 26;
/** Empat belas area seperti pemakaian sebenarnya; yang terakhir area rosok. */
const PLACES: WeeklyPlace[] = [4, 2, 3, 3, 1, 4, 3, 3, 3, 3, 4, 2, 2, 7].map((people, i) => ({
  placeId: `p${i}`,
  people,
}));
const SCRAP = 'p13';

function run(options: {
  weeks: number;
  absent: number;
  seed: number;
  scrap?: boolean;
  forbidden?: ReadonlyMap<string, ReadonlySet<string>>;
}) {
  const absence = createSeededRandom(options.seed ^ 0x5bd1e995);
  const roster = ids(36);
  const dates = Array.from({ length: options.weeks }, (_, i) => addDays(START, i * 7));
  const away = new Map(
    dates.map((d) => [d, new Set(roster.filter(() => absence() < options.absent))]),
  );
  const result = generateWeeklyRange({
    dates,
    places: PLACES,
    activeStudentIds: roster,
    unavailableOn: (d) => away.get(d)!,
    history: [],
    ...(options.forbidden && { forbidden: options.forbidden }),
    ...(options.scrap && { scrap: { placeIds: new Set([SCRAP]), history: [] } }),
    random: createSeededRandom(options.seed),
  });
  if (!result.ok) throw new Error('kurang orang');
  const history: ChoreAssignment[] = result.value.flatMap((r) =>
    r.slots.map((s) => ({ ...s, date: r.date })),
  );
  return { rounds: result.value, history, roster, away };
}

function expectValid(slots: readonly ChoreSlot[], placeCount: number) {
  expect(new Set(slots.map((s) => s.placeId)).size).toBe(placeCount);
  expect(new Set(slots.map((s) => s.studentId)).size).toBe(slots.length);
}

describe('weeklySizes', () => {
  it('memakai jumlah biasa bila pas, dan menyesuaikan sebanding bila tidak', () => {
    const usual = PLACES.map((p) => p.people);
    const total = usual.reduce((a, b) => a + b, 0);
    expect(weeklySizes(PLACES, total)).toEqual(usual);
    const fewer = weeklySizes(PLACES, 25);
    expect(fewer.reduce((a, b) => a + b, 0)).toBe(25);
    expect(fewer.every((n, i) => n >= 1 && n <= usual[i]!)).toBe(true);
    expect(weeklySizes(PLACES, 48).every((n, i) => n >= usual[i]!)).toBe(true);
  });
});

describe('generateWeekly', () => {
  it('CR-02, CR-08: semua yang hadir ikut sekali dan tidak ada area kosong', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 12, max: 45 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer(),
        (students, placeCount, seed) => {
          const roster = ids(students);
          const away = new Set(roster.slice(0, students - 12).filter((_, i) => i % 3 === 0));
          const places = Array.from({ length: placeCount }, (_, i) => ({
            placeId: `p${i}`,
            people: 1 + (i % 5),
          }));
          const result = generateWeekly({
            date: START,
            places,
            activeStudentIds: roster,
            unavailableIds: away,
            history: [],
            random: createSeededRandom(seed),
          });
          if (!result.ok) throw new Error('seharusnya cukup');
          expectValid(result.value, placeCount);
          expect(result.value.map((s) => s.studentId).sort()).toEqual(
            roster.filter((id) => !away.has(id)).sort(),
          );
        },
      ),
      { numRuns: 60 },
    );
  });

  it('menolak bila orangnya lebih sedikit dari area', () => {
    const result = generateWeekly({
      date: START,
      places: PLACES,
      activeStudentIds: ids(10),
      unavailableIds: new Set(),
      history: [],
      random: createSeededRandom(1),
    });
    expect(result).toEqual({ ok: false, error: { date: START, needed: 14, available: 10 } });
  });

  it.each([0, 0.05, 0.1])('CR-05: target setengah tahun, %f berhalangan', (absent) => {
    let turns = 0;
    let repeats = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { rounds, history } = run({ weeks: WEEKS, absent, seed, scrap: true });
      for (const { date, slots } of rounds) {
        for (const s of slots.filter((x) => x.placeId !== SCRAP)) {
          turns += 1;
          if (isRecentArea(history, s.studentId, s.placeId, date)) repeats += 1;
        }
      }
    }
    expect(repeats / turns).toBeLessThanOrEqual(0.01);
  });

  it('CR-13: area terlarang tidak pernah diberikan', () => {
    const [first, second] = ids(36);
    const wet = new Set(['p6', 'p8', 'p9', 'p10']);
    const forbidden = new Map([
      [first!, wet],
      [second!, new Set(PLACES.slice(1).map((p) => p.placeId))],
    ]);
    const { history } = run({ weeks: WEEKS, absent: 0.05, seed: 3, scrap: true, forbidden });
    expect(history.some((h) => forbidden.get(h.studentId)?.has(h.placeId))).toBe(false);
  });

  it('CR-13: memindahkan tempat bila terlalu banyak yang tidak boleh, dan jujur bila mustahil', () => {
    const roster = ids(6);
    const attempt = (blocked: number) =>
      generateWeekly({
        date: START,
        places: [
          { placeId: 'x', people: 4 },
          { placeId: 'y', people: 2 },
        ],
        activeStudentIds: roster,
        unavailableIds: new Set(),
        forbidden: new Map(roster.slice(0, blocked).map((id) => [id, new Set(['x'])])),
        history: [],
        random: createSeededRandom(5),
      });
    const result = attempt(5);
    if (!result.ok) throw new Error('seharusnya cukup');
    expect(result.value.filter((s) => s.placeId === 'x').map((s) => s.studentId)).toEqual([
      roster[5],
    ]);
    expect(attempt(6)).toMatchObject({ ok: false, error: { placeId: 'x' } });
  });
});

describe('area rosok', () => {
  it('CR-12: diisi dari antrean rosok, termasuk rosok di luar jadwal mingguan', () => {
    const roster = ids(36);
    for (let seed = 1; seed <= 3; seed++) {
      const result = generateWeeklyRange({
        dates: Array.from({ length: 15 }, (_, i) => addDays(START, i * 7)),
        places: PLACES,
        activeStudentIds: roster,
        unavailableOn: () => new Set(),
        history: [],
        scrap: {
          placeIds: new Set([SCRAP]),
          history: roster
            .slice(0, 6)
            .map((studentId) => ({ date: addDays(START, -3), placeId: 'gudang', studentId })),
        },
        random: createSeededRandom(seed),
      });
      if (!result.ok) throw new Error('kurang orang');
      const scrap = result.value.map((r) => r.slots.filter((s) => s.placeId === SCRAP));
      expect(scrap[0]!.some((s) => roster.slice(0, 6).includes(s.studentId))).toBe(false);
      const totals = roster.map(
        (id, i) => (i < 6 ? 1 : 0) + scrap.flat().filter((s) => s.studentId === id).length,
      );
      expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(2);
      for (const { slots } of result.value) expectValid(slots, PLACES.length);
    }
  });
});

describe('adjustWeekly', () => {
  const places = [
    { placeId: 'x', people: 2 },
    { placeId: 'y', people: 2 },
  ];
  const slot = (placeId: string, studentId: string) => ({ placeId, studentId });
  const slots = [slot('x', 'a'), slot('x', 'b'), slot('y', 'c'), slot('y', 'd')];
  const adjust = (
    active: string[],
    away: string[] = [],
    history: ChoreAssignment[] = [],
    forbidden = new Map<string, Set<string>>(),
  ) =>
    adjustWeekly({
      date: START,
      slots,
      places,
      activeStudentIds: active,
      unavailableIds: new Set(away),
      forbidden,
      history,
    });

  it('tidak mengubah apa pun bila sudah cocok', () => {
    expect(adjust(['a', 'b', 'c', 'd'])).toEqual(slots);
  });

  it('mengeluarkan yang berhalangan tanpa mengubah yang lain', () => {
    expect(adjust(['a', 'b', 'c', 'd'], ['a'])).toEqual(slots.slice(1));
  });

  it('CR-13: memindahkan yang areanya kini terlarang', () => {
    const forbidden = new Map([['a', new Set(['x'])]]);
    expect(adjust(['a', 'b', 'c', 'd'], [], [], forbidden)).toEqual([
      ...slots.slice(1),
      slot('y', 'a'),
    ]);
    expect(
      adjust(['a', 'c', 'd'], [], [], forbidden).filter((s) => s.placeId === 'x'),
    ).toHaveLength(1);
  });

  it('memasukkan yang belum tercantum ke area yang paling kurang orang', () => {
    expect(adjust(['a', 'b', 'c', 'd', 'e'], ['b'])).toEqual([
      slot('x', 'a'),
      slot('x', 'e'),
      ...slots.slice(2),
    ]);
  });

  it('CR-05: orang baru menghindari area yang baru ia kerjakan walau di sana lebih longgar', () => {
    const history = [{ ...slot('x', 'e'), date: addDays(START, -7) }];
    const result = adjust(['a', 'b', 'c', 'd', 'e'], ['b'], history);
    expect(result.find((s) => s.studentId === 'e')?.placeId).toBe('y');
  });

  it('mengisi area yang kosong dari area lain', () => {
    const result = adjust(['a', 'b', 'c', 'd'], ['a', 'b']);
    expectValid(result, 2);
    expect(result).toHaveLength(2);
  });

  it('tetap benar untuk susunan acak', () => {
    fc.assert(
      fc.property(fc.integer(), fc.subarray(ids(36), { minLength: 14 }), (seed, joining) => {
        const { rounds } = run({ weeks: 1, absent: 0.2, seed });
        const result = adjustWeekly({
          date: START,
          slots: rounds[0]!.slots,
          places: PLACES,
          activeStudentIds: joining,
          unavailableIds: new Set(),
          history: [],
        });
        expectValid(result, PLACES.length);
        expect(result.map((s) => s.studentId).sort()).toEqual([...joining].sort());
      }),
      { numRuns: 40 },
    );
  });
});
