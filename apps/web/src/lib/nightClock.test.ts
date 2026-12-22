import { describe, expect, it } from 'vitest';
import { currentMoment } from './nightClock';

// Waktu ditulis dalam UTC; WIB = UTC+7.
const at = (wib: string) => new Date(`${wib}+07:00`);

describe('currentMoment', () => {
  it('di luar jam jaga mengembalikan null', () => {
    expect(currentMoment(at('2026-12-21T12:00:00'))).toBeNull();
    expect(currentMoment(at('2026-12-21T20:59:00'))).toBeNull();
    expect(currentMoment(at('2026-12-22T04:20:00'))).toBeNull();
  });

  it('menentukan shift dan posisinya', () => {
    expect(currentMoment(at('2026-12-21T21:00:00'))).toEqual({
      night: '2026-12-21',
      shift: 1,
      progress: 0,
    });
    expect(currentMoment(at('2026-12-21T22:15:00'))).toEqual({
      night: '2026-12-21',
      shift: 1,
      progress: 0.5,
    });
  });

  it('setelah tengah malam tetap milik malam sebelumnya', () => {
    expect(currentMoment(at('2026-12-22T00:45:00'))).toEqual({
      night: '2026-12-21',
      shift: 2,
      progress: 0.5,
    });
    expect(currentMoment(at('2026-12-22T03:00:00'))?.shift).toBe(3);
    expect(currentMoment(at('2026-12-22T03:00:00'))?.night).toBe('2026-12-21');
  });
});
