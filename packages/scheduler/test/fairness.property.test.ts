import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, diffDays, generateNight, type Assignment } from '../src';
import { countBy, ids, simulate } from './helpers';

/**
 * Invarian keadilan PRD v2 (G-1..G-3, AC-3, AC-4) diuji pada banyak skenario acak.
 * Aturan keras harus selalu terpenuhi; metrik lunak diuji pada batas yang ditetapkan PRD.
 */
describe('invarian keadilan (property-based)', () => {
  it('aturan keras selalu terpenuhi', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 14, max: 80 }),
        fc.double({ min: 0, max: 0.3, noNaN: true }),
        fc.boolean(),
        fc.integer(),
        (students, absentRate, randomMode, seed) => {
          let sim;
          try {
            sim = simulate({ students, nights: 60, absentRate, randomMode, seed });
          } catch {
            return true; // BR-10: gagal eksplisit saat eligible < 6 diperbolehkan
          }
          const nightsByStudent = new Map<string, string[]>();
          for (const a of sim.history) {
            expect(sim.absences.get(a.night)!.has(a.studentId)).toBe(false);
            nightsByStudent.set(a.studentId, [
              ...(nightsByStudent.get(a.studentId) ?? []),
              a.night,
            ]);
          }
          for (const nights of nightsByStudent.values()) {
            const sorted = [...nights].sort();
            for (let i = 1; i < sorted.length; i++) {
              expect(diffDays(sorted[i - 1]!, sorted[i]!)).toBeGreaterThanOrEqual(2);
            }
          }
          for (const d of sim.drafts) {
            expect(new Set(d.slots.map((s) => s.studentId)).size).toBe(6);
          }
          return true;
        },
      ),
      { numRuns: 60 },
    );
  }, 60_000);

  it.each([
    { absentRate: 0, randomMode: true },
    { absentRate: 0, randomMode: false },
    { absentRate: 0.1, randomMode: true },
  ])('90 malam, 38 santri, izin $absentRate, acak $randomMode: metrik PRD tercapai', (opts) => {
    const sim = simulate({ students: 38, nights: 90, seed: 7, ...opts });
    const totals = [...countBy(sim.history, (a) => a.studentId).values()];
    expect(totals).toHaveLength(38);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(1);

    // G-3 diukur setelah putaran pertama: saat semua santri belum punya riwayat, semuanya
    // bertarget Shift 1 sehingga pelanggaran rotasi tidak terhindarkan (lihat PRD v2 §9.3).
    const firstRound = Math.ceil(38 / 6);
    const steady = sim.drafts.slice(firstRound);
    const rotationBroken = steady
      .flatMap((d) => d.warnings)
      .filter((w) => w.code === 'ROTATION_BROKEN');
    expect(rotationBroken.length / (steady.length * 6)).toBeLessThanOrEqual(0.05);
  });

  it('santri baru dan santri kembali dari cuti tidak dijadwalkan beruntun untuk "mengejar" total', () => {
    const veterans = ids(38);
    const newcomers = ['n1', 'n2', 'n3', 'n4'];
    const history: Assignment[] = [];
    const gapsOf = (who: readonly string[], from: string) => {
      const gaps: number[] = [];
      for (const id of who) {
        const nights = history
          .filter((a) => a.studentId === id && a.night >= from)
          .map((a) => a.night)
          .sort();
        for (let i = 1; i < nights.length; i++) gaps.push(diffDays(nights[i - 1]!, nights[i]!));
      }
      return gaps;
    };
    for (let i = 0; i < 120; i++) {
      const night = addDays('2027-01-01', i);
      const roster = i >= 60 ? [...veterans, ...newcomers] : veterans;
      const onLeave = i >= 20 && i < 50 ? new Set(veterans.slice(0, 3)) : new Set<string>();
      const r = generateNight({
        night,
        activeStudentIds: roster,
        unavailableIds: onLeave,
        history,
        randomMode: false,
      });
      if (!r.ok) throw new Error(r.error.message);
      history.push(...r.value.slots.map((s) => ({ ...s, night })));
    }
    expect(Math.min(...gapsOf(newcomers, '2027-03-02'))).toBeGreaterThanOrEqual(4);
    expect(Math.min(...gapsOf(veterans.slice(0, 3), '2027-02-20'))).toBeGreaterThanOrEqual(4);
  });
});
