import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  adjustWeekly,
  createSeededRandom,
  generateWeekly,
  generateWeeklyRange,
  isRecentPlace,
  recentMates,
  weeklySizes,
  type WeeklyAssignment,
  type WeeklyPlace,
  type WeeklySlot,
} from '../src';
import { ids } from './helpers';

const START = '2027-01-01';
const PLACES: WeeklyPlace[] = [4, 2, 3, 1, 4, 3, 3, 3, 3, 3, 7].map((people, i) => ({
  placeId: `p${i}`,
  people,
}));

function run(options: { weeks: number; absent: number; seed: number }) {
  const absence = createSeededRandom(options.seed ^ 0x5bd1e995);
  const roster = ids(38);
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
    random: createSeededRandom(options.seed),
  });
  if (!result.ok) throw new Error('kurang orang');
  const history: WeeklyAssignment[] = result.value.flatMap((r) =>
    r.slots.map((s) => ({ ...s, date: r.date })),
  );
  return { rounds: result.value, history, roster, away };
}

function expectOneLeadEach(slots: readonly WeeklySlot[], placeCount: number) {
  const leads = slots.filter((s) => s.isLead).map((s) => s.placeId);
  expect(new Set(leads).size).toBe(placeCount);
  expect(leads).toHaveLength(placeCount);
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
    expect(weeklySizes(PLACES, 45).every((n, i) => n >= usual[i]!)).toBe(true);
  });
});

describe('generateWeekly', () => {
  it('CR-02, CR-07, CR-08: semua yang hadir ikut sekali dan tiap area punya satu PJ', () => {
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
          expectOneLeadEach(result.value, placeCount);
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
    expect(result).toEqual({ ok: false, error: { date: START, needed: 11, available: 10 } });
  });

  it.each([0, 0.05, 0.1])('target keadilan setengah tahun, %f berhalangan', (absent) => {
    let pairs = 0;
    let repeatedPairs = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { rounds, history, roster } = run({ weeks: 26, absent, seed });
      const leads = roster.map(
        (id) => history.filter((h) => h.studentId === id && h.isLead).length,
      );
      expect(Math.max(...leads) - Math.min(...leads)).toBeLessThanOrEqual(3);
      for (const { date, slots } of rounds) {
        for (const s of slots) {
          expect(isRecentPlace(history, s.studentId, s.placeId, date)).toBe(false);
        }
        const mates = recentMates(history, date);
        slots.forEach((a, i) =>
          slots.slice(i + 1).forEach((b) => {
            if (a.placeId !== b.placeId) return;
            pairs += 1;
            const key = [a.studentId, b.studentId].sort().join('|');
            if (mates.has(key)) repeatedPairs += 1;
          }),
        );
      }
    }
    // CR-06 lunak: paling banyak 1% pasangan bertemu lagi dalam dua minggu.
    expect(repeatedPairs / pairs).toBeLessThanOrEqual(0.01);
  });
});

describe('area rosok', () => {
  it('CR-12: diisi dari antrean rosok, termasuk rosok di luar jadwal mingguan', () => {
    const roster = ids(38);
    for (let seed = 1; seed <= 3; seed++) {
      const result = generateWeeklyRange({
        dates: Array.from({ length: 15 }, (_, i) => addDays(START, i * 7)),
        places: PLACES,
        activeStudentIds: roster,
        unavailableOn: () => new Set(),
        history: [],
        scrap: {
          placeIds: new Set(['p10']),
          history: roster
            .slice(0, 6)
            .map((studentId) => ({ date: addDays(START, -3), placeId: 'gudang', studentId })),
        },
        random: createSeededRandom(seed),
      });
      if (!result.ok) throw new Error('kurang orang');
      const scrap = result.value.map((r) => r.slots.filter((s) => s.placeId === 'p10'));
      expect(scrap[0]!.some((s) => roster.slice(0, 6).includes(s.studentId))).toBe(false);
      const totals = roster.map(
        (id, i) => (i < 6 ? 1 : 0) + scrap.flat().filter((s) => s.studentId === id).length,
      );
      expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(2);
      for (const { slots } of result.value) expectOneLeadEach(slots, PLACES.length);
    }
  });
});

describe('adjustWeekly', () => {
  const places = [
    { placeId: 'x', people: 2 },
    { placeId: 'y', people: 2 },
  ];
  const slot = (placeId: string, studentId: string, isLead = false) => ({
    placeId,
    studentId,
    isLead,
  });
  const slots = [slot('x', 'a', true), slot('x', 'b'), slot('y', 'c', true), slot('y', 'd')];
  const adjust = (active: string[], away: string[] = [], history: WeeklyAssignment[] = []) =>
    adjustWeekly({
      date: START,
      slots,
      places,
      activeStudentIds: active,
      unavailableIds: new Set(away),
      history,
    });

  it('tidak mengubah apa pun bila sudah cocok', () => {
    expect(adjust(['a', 'b', 'c', 'd'])).toEqual(slots);
  });

  it('mengganti PJ yang berhalangan dari area yang sama', () => {
    expect(adjust(['a', 'b', 'c', 'd'], ['a'])).toEqual([slot('x', 'b', true), ...slots.slice(2)]);
  });

  it('memasukkan yang belum tercantum ke area yang paling kurang orang', () => {
    expect(adjust(['a', 'b', 'c', 'd', 'e'], ['b'])).toEqual([
      slot('x', 'a', true),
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
    expectOneLeadEach(result, 2);
    expect(result).toHaveLength(2);
  });

  it('tetap benar untuk susunan acak', () => {
    fc.assert(
      fc.property(fc.integer(), fc.subarray(ids(38), { minLength: 11 }), (seed, joining) => {
        const { rounds } = run({ weeks: 1, absent: 0.2, seed });
        const result = adjustWeekly({
          date: START,
          slots: rounds[0]!.slots,
          places: PLACES,
          activeStudentIds: joining,
          unavailableIds: new Set(),
          history: [],
        });
        expectOneLeadEach(result, PLACES.length);
        expect(result.map((s) => s.studentId).sort()).toEqual([...joining].sort());
      }),
      { numRuns: 40 },
    );
  });
});
