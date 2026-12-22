import { describe, expect, it } from 'vitest';
import type { ManualDuty, NightWithSlots } from '@/services/api';
import { pastDuties } from './pastDuties';

const night = (night_date: string, status: 'draft' | 'published') =>
  ({
    night_date,
    status,
    slots: [{ shift: 2, slot: 1, studentId: 'a' }],
  }) as unknown as NightWithSlots;
const record = { student_id: 'a', night_date: '2026-12-01', shift: 3 } as ManualDuty;

describe('pastDuties', () => {
  it('menggabungkan jadwal sah dan catatan, terbaru di atas; rancangan dan malam ini tidak dihitung', () => {
    const nights = [
      night('2026-12-10', 'published'),
      night('2026-12-15', 'draft'),
      night('2026-12-22', 'published'),
    ];
    const other = { ...record, student_id: 'b' };
    expect(pastDuties('a', '2026-12-22', nights, [record, other])).toEqual([
      { night: '2026-12-10', shift: 2, manual: null },
      { night: '2026-12-01', shift: 3, manual: record },
    ]);
  });
});
