import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  choreRecord,
  createSeededRandom,
  generateChore,
  generateChoreRange,
  PLACE_LOOKBACK,
  type ChoreAssignment,
} from '../src';
import { minCostMatching } from '../src/matching';
import { ids } from './helpers';

const START = '2027-01-05';
const places = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

function run(options: {
  students: number;
  places: number;
  weeks: number;
  absent: number;
  seed: number;
}) {
  const random = createSeededRandom(options.seed);
  const absence = createSeededRandom(options.seed ^ 0x5bd1e995);
  const roster = ids(options.students);
  const dates = Array.from({ length: options.weeks }, (_, i) => addDays(START, i * 7));
  const away = new Map(
    dates.map((d) => [d, new Set(roster.filter(() => absence() < options.absent))]),
  );
  const result = generateChoreRange({
    dates,
    placeIds: places(options.places),
    activeStudentIds: roster,
    unavailableOn: (d) => away.get(d)!,
    history: [],
    random,
  });
  if (!result.ok) throw new Error('kurang orang');
  const history: ChoreAssignment[] = result.value.flatMap((r) =>
    r.slots.map((s) => ({ ...s, date: r.date })),
  );
  return { rounds: result.value, history, roster, away };
}

const base = {
  date: START,
  placeIds: places(2),
  activeStudentIds: ['a', 'b', 'c'],
  unavailableIds: new Set<string>(),
  random: createSeededRandom(1),
};

describe('minCostMatching', () => {
  it('sama dengan pencarian menyeluruh', () => {
    const best = (cost: number[][], row = 0, used = 0): number =>
      row === cost.length
        ? 0
        : Math.min(
            ...cost[row]!.map((c, j) =>
              used & (1 << j) ? Infinity : c + best(cost, row + 1, used | (1 << j)),
            ),
          );
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }).chain((n) =>
          fc.array(fc.array(fc.nat(50), { minLength: n, maxLength: n }), {
            minLength: n,
            maxLength: n,
          }),
        ),
        (cost) => {
          const jobs = minCostMatching(cost);
          expect(new Set(jobs).size).toBe(cost.length);
          expect(jobs.reduce((sum, j, i) => sum + cost[i]![j]!, 0)).toBe(best(cost));
        },
      ),
    );
  });
});

describe('generateChore', () => {
  it('CR-01: yang belum pernah lebih dulu, lalu yang paling lama', () => {
    const history = [
      { date: '2026-12-29', placeId: 'p0', studentId: 'a' },
      { date: '2026-12-22', placeId: 'p1', studentId: 'b' },
    ];
    const result = generateChore({ ...base, history });
    expect(result.ok && result.value.map((s) => s.studentId).sort()).toEqual(['b', 'c']);
  });

  it('CR-02 dan CR-03: yang izin dilewati, lalu mendapat giliran berikutnya', () => {
    const history = [
      { date: '2026-12-29', placeId: 'p0', studentId: 'a' },
      { date: '2026-12-29', placeId: 'p1', studentId: 'b' },
    ];
    const first = generateChore({ ...base, history, unavailableIds: new Set(['c']) });
    if (!first.ok) throw new Error();
    expect(first.value.map((s) => s.studentId).sort()).toEqual(['a', 'b']);
    const next = generateChore({
      ...base,
      date: addDays(START, 7),
      history: [...history, ...first.value.map((s) => ({ ...s, date: START }))],
    });
    expect(next.ok && next.value.map((s) => s.studentId)).toContain('c');
  });

  it('gagal dengan jelas bila orangnya kurang', () => {
    expect(generateChore({ ...base, history: [], unavailableIds: new Set(['a', 'b']) })).toEqual({
      ok: false,
      error: { date: START, needed: 2, available: 1 },
    });
  });

  it('seed yang sama memberi hasil yang sama', () => {
    const options = { students: 20, places: 5, weeks: 10, absent: 0.1, seed: 7 };
    expect(run(options).rounds).toEqual(run(options).rounds);
  });
});

describe('keadilan selama setahun', () => {
  it.each([0, 0.05, 0.1])('38 santri, 9 tempat, %f berhalangan', (absent) => {
    for (let seed = 1; seed <= 20; seed++) {
      const { history, roster } = run({ students: 38, places: 9, weeks: 52, absent, seed });
      const records = roster.map((id) => choreRecord(history, id, '2099-01-01'));
      const totals = records.map((r) => r.total);
      expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(2);
      for (const { places: done } of records) {
        done.forEach((place, i) => {
          expect(done.slice(i + 1, i + 1 + PLACE_LOOKBACK)).not.toContain(place);
        });
        // Tempatnya ikut merata: tidak ada yang selalu kebagian tempat yang sama.
        const counts = places(9).map((p) => done.filter((d) => d === p).length);
        expect(Math.max(...counts)).toBeLessThanOrEqual(3);
      }
    }
  });

  it('aturan keras berlaku untuk ukuran apa pun', () => {
    fc.assert(
      fc.property(
        fc.record({
          students: fc.integer({ min: 20, max: 60 }),
          places: fc.integer({ min: 1, max: 6 }),
          weeks: fc.constant(12),
          absent: fc.double({ min: 0, max: 0.2, noNaN: true }),
          seed: fc.nat(),
        }),
        (options) => {
          const { rounds, away } = run(options);
          for (const r of rounds) {
            const people = r.slots.map((s) => s.studentId);
            expect(new Set(people).size).toBe(options.places);
            expect(r.slots.map((s) => s.placeId)).toEqual(places(options.places));
            expect(people.some((id) => away.get(r.date)!.has(id))).toBe(false);
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('piket sesuai keadaan', () => {
  const at = (date: string, studentId: string) => ({ date, placeId: 'p0', studentId });

  it('beberapa orang di satu tempat, menurut antrean', () => {
    const result = generateChore({
      ...base,
      placeIds: ['p0', 'p0', 'p1'],
      activeStudentIds: ['a', 'b', 'c', 'd', 'e'],
      unavailableIds: new Set(),
      history: [at('2026-12-01', 'a'), at('2026-12-08', 'b')],
      random: createSeededRandom(1),
    });
    if (!result.ok) throw new Error('seharusnya cukup');
    expect(result.value.map((s) => s.placeId)).toEqual(['p0', 'p0', 'p1']);
    expect(result.value.map((s) => s.studentId).sort()).toEqual(['c', 'd', 'e']);
  });

  it('CR-04: yang punya piket lain minggu itu ditunda, asal penggantinya tidak lebih sering', () => {
    const pick = (avoid: string[], history = [at('2026-12-01', 'c')]) => {
      const result = generateChore({
        ...base,
        placeIds: ['p0', 'p0'],
        activeStudentIds: ['a', 'b', 'c', 'd'],
        unavailableIds: new Set(['d']),
        avoidIds: new Set(avoid),
        history,
        random: createSeededRandom(1),
      });
      return result.ok ? result.value.map((s) => s.studentId).sort() : [];
    };
    const even = [at('2026-12-01', 'a'), at('2026-12-02', 'b'), at('2026-12-03', 'c')];
    expect(pick([], even)).toEqual(['a', 'b']);
    expect(pick(['a'], even)).toEqual(['b', 'c']);
    expect(pick(['a', 'b', 'c'], even)).toEqual(['a', 'b']);
    // c sudah pernah, a belum: antrean yang menang.
    expect(pick(['a'])).toEqual(['a', 'b']);
  });

  it('setahun penuh bersama kuras dan rosok: tiap jenis tetap merata', () => {
    const students = Array.from({ length: 38 }, (_, i) => `s${i}`);
    const plan = [
      { kind: 'kuras', every: 7, offset: 0, seats: 9 },
      { kind: 'tandon', every: 21, offset: 3, seats: 5 },
      { kind: 'rosok', every: 14, offset: 5, seats: 7 },
    ];
    for (let seed = 1; seed <= 3; seed++) {
      const random = createSeededRandom(seed);
      const done: { kind: string; date: string; placeId: string; studentId: string }[] = [];
      let doubles = 0;
      let turns = 0;
      for (let day = 0; day < 364; day++) {
        for (const { kind, every, offset, seats } of plan) {
          if (day % every !== offset) continue;
          const date = addDays('2026-12-22', day);
          const week = new Set(
            done
              .filter((d) => d.kind !== kind && d.date >= addDays(date, -6))
              .map((d) => d.studentId),
          );
          const result = generateChore({
            date,
            placeIds: Array.from({ length: seats }, (_, i) => (kind === 'kuras' ? `p${i}` : 'p0')),
            activeStudentIds: students,
            unavailableIds: new Set(students.filter(() => random() < 0.05)),
            avoidIds: week,
            history: done.filter((d) => d.kind === kind),
            random,
          });
          if (!result.ok) throw new Error('seharusnya cukup');
          turns += seats;
          doubles += result.value.filter((s) => week.has(s.studentId)).length;
          done.push(...result.value.map((s) => ({ ...s, kind, date })));
        }
      }
      for (const { kind } of plan) {
        const totals = students.map(
          (id) => done.filter((d) => d.kind === kind && d.studentId === id).length,
        );
        expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(2);
      }
      expect(doubles / turns).toBeLessThanOrEqual(0.05);
    }
  });
});
