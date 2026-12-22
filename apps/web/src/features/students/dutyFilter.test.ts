import { describe, expect, it } from 'vitest';
import { matchesDuty, NO_FILTER } from './dutyFilter';

const TODAY = '2026-12-22';
const tonight = { lastDate: TODAY, lastShift: 1 };
const past = { lastDate: '2026-12-21', lastShift: 2 };
const never = { lastDate: null, lastShift: null };
const all = [tonight, past, never];
const pick = (filter: Parameters<typeof matchesDuty>[1]) =>
  all.filter((d) => matchesDuty(d, filter, TODAY));

describe('matchesDuty', () => {
  it('tanpa filter menampilkan semua', () => {
    expect(pick(NO_FILTER)).toEqual(all);
  });
  it('memisahkan yang akan, sudah, dan belum pernah jaga', () => {
    expect(pick({ turn: 'upcoming', shift: 'all' })).toEqual([tonight]);
    expect(pick({ turn: 'done', shift: 'all' })).toEqual([past]);
    expect(pick({ turn: 'never', shift: 'all' })).toEqual([never]);
  });
  it('menggabungkan giliran dan shift', () => {
    expect(pick({ turn: 'all', shift: 2 })).toEqual([past]);
    expect(pick({ turn: 'upcoming', shift: 2 })).toEqual([]);
  });
});
