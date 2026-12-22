import { describe, expect, it } from 'vitest';
import { nextSteps, type PlannedNight } from './nextSteps';

const today = '2026-12-22';
const activeIds = Array.from({ length: 12 }, (_, i) => `s${i}`);
const night = (night_date: string, status: 'draft' | 'published', ids = ['s0', 's1']) =>
  ({ night_date, status, slots: ids.map((studentId) => ({ studentId })) }) satisfies PlannedNight;
const base = {
  today,
  tonight: today,
  nights: [] as PlannedNight[],
  activeIds,
  unavailableOn: () => new Set<string>(),
  hasMessage: true,
  admins: null as { name: string; hasSignedIn: boolean }[] | null,
};
const kinds = (o: Partial<typeof base>) => nextSteps({ ...base, ...o }).map((s) => s.kind);

describe('nextSteps', () => {
  it('aplikasi baru: mulai dari memasukkan santri, belum menawarkan membuat jadwal', () => {
    expect(kinds({ activeIds: [], hasMessage: false })).toEqual(['add-students', 'write-message']);
  });
  it('belum ada jadwal: buat jadwal', () => {
    expect(kinds({})).toEqual(['create']);
  });
  it('ada rancangan: sahkan dulu, jangan menawarkan membuat lagi', () => {
    expect(kinds({ nights: [night(today, 'draft')] })).toEqual(['approve']);
  });
  it('santri izin atau keluar yang terjadwal harus diganti lebih dulu', () => {
    const nights = [night('2026-12-24', 'published', ['s0', 'keluar'])];
    const steps = nextSteps({ ...base, nights, unavailableOn: () => new Set(['s0']) });
    expect(steps).toEqual([
      { kind: 'replace', night: '2026-12-24', studentId: 's0' },
      { kind: 'replace', night: '2026-12-24', studentId: 'keluar' },
    ]);
  });
  it('hanya satu admin yang bisa masuk: minta admin kedua, paling akhir', () => {
    const lama = { name: 'Lama', hasSignedIn: true };
    const baru = { name: 'Baru', hasSignedIn: false };
    const last = (admins: (typeof lama)[]) => nextSteps({ ...base, admins }).at(-1);
    expect(last([lama])).toEqual({ kind: 'add-admin', waitingFor: null });
    expect(last([lama, baru])).toEqual({ kind: 'add-admin', waitingFor: 'Baru' });
    expect(last([lama, { ...baru, hasSignedIn: true }])?.kind).toBe('create');
  });
  it('jadwal masih panjang: tidak ada tugas; tinggal besok: ingatkan', () => {
    expect(kinds({ nights: [night('2026-12-26', 'published')] })).toEqual([]);
    expect(kinds({ nights: [night('2026-12-23', 'published')] })).toEqual(['create']);
  });
});
