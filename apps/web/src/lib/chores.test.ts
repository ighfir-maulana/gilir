import { describe, expect, it } from 'vitest';
import type { ChoreRound } from '@/services/chores';
import type { Unavailability } from '@/services/api';
import {
  CHORE_TEMPLATE,
  choreSteps,
  isOverdue,
  nextStart,
  renderChoreText,
  replacementOptions,
} from './chores';
import { missingPlaceholders } from './waTemplate';

const round = (
  starts_on: string,
  people: string[],
  status: 'draft' | 'published' = 'published',
): ChoreRound => ({
  id: starts_on,
  kind: 'bathroom',
  starts_on,
  due_on: new Date(Date.parse(starts_on) + 2 * 86_400_000).toISOString().slice(0, 10),
  due_time: '03:00:00',
  status,
  seed: 1,
  algorithm_version: 'test',
  revision: 'r',
  published_at: null,
  published_by: null,
  created_by: 'x',
  created_at: '',
  slots: people.map((studentId, i) => ({ placeId: `p${i}`, studentId })),
});
const away = (student_id: string, starts_on: string, ends_on: string | null) =>
  ({ student_id, starts_on, ends_on }) as Unavailability;

// 2026-12-22 adalah hari Selasa.
const TUESDAY = '2026-12-22';
const base = {
  today: TUESDAY,
  now: `${TUESDAY}T09:00`,
  placeCount: 2,
  activeIds: ['a', 'b', 'c', 'd', 'e'],
  periods: [],
  admins: null,
};

describe('waktu', () => {
  it('batas dini hari menutup putaran pada jamnya', () => {
    const r = round(TUESDAY, ['a']);
    expect(isOverdue(r, '2026-12-24T02:59')).toBe(false);
    expect(isOverdue(r, '2026-12-24T03:00')).toBe(true);
  });

  it('usulan tanggal jatuh di hari mulai dan tidak menabrak jadwal yang ada', () => {
    expect(nextStart(TUESDAY, 2, [])).toBe(TUESDAY);
    expect(nextStart('2026-12-23', 2, [])).toBe('2026-12-29');
    expect(nextStart(TUESDAY, 2, [round('2026-12-29', [])])).toBe('2027-01-05');
  });
});

describe('choreSteps', () => {
  const kinds = (input: Partial<Parameters<typeof choreSteps>[0]>) =>
    choreSteps({ ...base, rounds: [], ...input }).map((s) => s.kind);

  it('menuntun dari awal', () => {
    expect(kinds({ placeCount: 0 })).toEqual(['add-places']);
    expect(kinds({ placeCount: 9 })).toEqual(['too-few-students']);
    expect(kinds({})).toEqual(['create']);
    expect(kinds({ rounds: [round(TUESDAY, ['a', 'b'], 'draft')] })).toEqual(['approve']);
    expect(kinds({ rounds: [round(TUESDAY, ['a', 'b'])] })).toEqual(['create']);
    expect(kinds({ rounds: [round('2026-12-29', ['a', 'b'])] })).toEqual([]);
  });

  it('meminta pengganti bila izin menyentuh rentang piket', () => {
    const rounds = [round('2026-12-29', ['a', 'b'])];
    expect(kinds({ rounds, periods: [away('a', '2026-12-31', null)] })).toEqual(['replace']);
    expect(kinds({ rounds, periods: [away('a', '2027-01-01', null)] })).toEqual([]);
    expect(kinds({ rounds, activeIds: ['a', 'c', 'd'] })).toEqual(['replace']);
  });
});

describe('replacementOptions', () => {
  const rounds = [
    round('2026-12-15', ['e', 'd']),
    round(TUESDAY, ['a', 'b']),
    round('2026-12-29', ['c', 'x']),
  ];
  const options = (periods: Unavailability[] = []) =>
    replacementOptions({
      ...base,
      round: rounds[1]!,
      placeId: 'p0',
      studentId: 'a',
      rounds,
      periods,
      nameOf: (id) => id.toUpperCase(),
    });

  it('CR-03: mengutamakan tukar giliran dengan jadwal berikutnya', () => {
    const [first, ...rest] = options();
    expect(first).toMatchObject({ studentId: 'c', later: { id: '2026-12-29' } });
    expect(first!.detail).toContain('A menguras');
    // d dan e sama lamanya, tetapi e baru saja mengerjakan tempat ini.
    expect(rest.map((o) => o.studentId)).toEqual(['d', 'e']);
  });

  it('tidak menukar giliran bila yang berhalangan masih izin saat itu', () => {
    const list = options([away('a', TUESDAY, null)]);
    expect(list.map((o) => o.studentId)).toEqual(['d', 'e', 'c']);
    expect(list.every((o) => o.later === null)).toBe(true);
  });

  it('menandai yang sedang izin', () => {
    expect(options([away('d', TUESDAY, TUESDAY)]).find((o) => o.studentId === 'd')!.blocked).toBe(
      'Sedang izin, cuti, atau sakit',
    );
  });
});

describe('renderChoreText', () => {
  const message = {
    starts_on: TUESDAY,
    due_on: '2026-12-24',
    due_time: '03:00:00',
    lines: [
      { place: 'Kamar 1', name: 'Ahmad' },
      { place: 'Kamar 2', name: 'Budi' },
    ],
  };

  it('mengisi tanggal, batas waktu, dan daftar', () => {
    expect(missingPlaceholders(CHORE_TEMPLATE.starter, CHORE_TEMPLATE)).toEqual([]);
    const text = renderChoreText(CHORE_TEMPLATE.starter, [message]);
    expect(text).toContain('Selasa 22 Desember 2026\n\nKamar 1 : Ahmad\nKamar 2 : Budi');
    expect(text).toContain('Batas waktu: Kamis 24 Desember 2026 pukul 03.00');
    expect(text).not.toContain('{{');
  });

  it('meringkas beberapa minggu', () => {
    const text = renderChoreText('tidak dipakai', [message, message]);
    expect(text.match(/Kamar 1 : Ahmad/g)).toHaveLength(2);
    expect(text).not.toContain('tidak dipakai');
  });
});
