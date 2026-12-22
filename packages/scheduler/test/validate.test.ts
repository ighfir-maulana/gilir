import { describe, expect, it } from 'vitest';
import { validateNight, type NightSlot } from '../src';
import { ids } from './helpers';

const roster = ids(10);
const slots: NightSlot[] = [
  { shift: 1, slot: 1, studentId: 's000' },
  { shift: 1, slot: 2, studentId: 's001' },
  { shift: 2, slot: 1, studentId: 's002' },
  { shift: 2, slot: 2, studentId: 's003' },
  { shift: 3, slot: 1, studentId: 's004' },
  { shift: 3, slot: 2, studentId: 's005' },
];
const base = {
  night: '2026-12-20',
  slots,
  activeStudentIds: roster,
  unavailableIds: new Set<string>(),
  otherNights: [],
};
const codes = (r: ReturnType<typeof validateNight>) => r.hard.map((h) => h.code);

describe('validateNight', () => {
  it('lolos untuk malam yang valid', () => {
    expect(validateNight(base).hard).toEqual([]);
  });

  it('menolak malam yang tidak lengkap', () => {
    expect(codes(validateNight({ ...base, slots: slots.slice(1) }))).toContain('INCOMPLETE_NIGHT');
  });

  it('menolak santri ganda', () => {
    const dup = slots.map((s, i) => (i === 5 ? { ...s, studentId: 's000' } : s));
    expect(codes(validateNight({ ...base, slots: dup }))).toContain('DUPLICATE_STUDENT');
  });

  it('menolak santri tidak aktif dan tidak tersedia', () => {
    const r = validateNight({
      ...base,
      activeStudentIds: roster.slice(1),
      unavailableIds: new Set(['s001']),
    });
    expect(codes(r)).toEqual(expect.arrayContaining(['NOT_ACTIVE', 'UNAVAILABLE']));
  });

  it('BR-02: menolak jaga berturut-turut, baik malam sebelum maupun sesudah', () => {
    for (const night of ['2026-12-19', '2026-12-21']) {
      const r = validateNight({
        ...base,
        otherNights: [{ night, shift: 2, slot: 1, studentId: 's004' }],
      });
      expect(r.hard.find((h) => h.code === 'CONSECUTIVE_NIGHT')?.studentIds).toEqual(['s004']);
    }
  });

  it('memberi peringatan lunak untuk pasangan berulang dan rotasi', () => {
    const r = validateNight({
      ...base,
      otherNights: [
        { night: '2026-12-15', shift: 1, slot: 1, studentId: 's000' },
        { night: '2026-12-15', shift: 1, slot: 2, studentId: 's001' },
      ],
    });
    const soft = r.soft.map((w) => w.code);
    expect(soft).toContain('PAIR_REPEAT');
    expect(soft).toContain('SAME_SHIFT_REPEAT');
    expect(soft).toContain('ROTATION_BROKEN');
  });
});
