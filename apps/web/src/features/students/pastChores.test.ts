import { describe, expect, it } from 'vitest';
import type { ChoreDuty, ChoreRound } from '@/services/chores';
import { pastChores } from './pastChores';

const round = (id: string, starts_on: string, status: 'draft' | 'published' = 'published') =>
  ({
    id,
    kind: 'bathroom',
    status,
    starts_on,
    due_on: starts_on,
    due_time: '21:00:00',
    slots: [{ placeId: 'p1', studentId: 'a', isLead: true }],
  }) as unknown as ChoreRound;
const duty = {
  student_id: 'a',
  kind: 'weekly',
  done_on: '2026-12-11',
  place_id: null,
  is_lead: true,
} as ChoreDuty;

describe('pastChores', () => {
  it('menggabungkan jadwal sah yang sudah lewat dan catatan, terbaru di atas', () => {
    const rounds = [
      round('lama', '2026-12-08'),
      round('rancangan', '2026-12-10', 'draft'),
      round('lewat', '2026-12-15'),
      round('hari ini', '2026-12-22'),
    ];
    const other = { ...duty, student_id: 'b' };
    const past = pastChores('a', '2026-12-22T20:00', rounds, [duty, other]);
    expect(past.map((p) => p.source)).toEqual([
      { roundId: 'lewat' },
      { duty },
      { roundId: 'lama' },
    ]);
    // PJ hanya ada di bersih-bersih mingguan.
    expect(past.map((p) => p.isLead)).toEqual([false, true, false]);
  });
});
