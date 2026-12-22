import { describe, expect, it } from 'vitest';
import { formatWaDate, todayWib, nightLabel } from './dates';
import {
  missingPlaceholders,
  renderSummary,
  renderTemplate,
  unknownPlaceholders,
} from './waTemplate';

const times = { 1: '21.00 - 23.30', 2: '23.30 - 02.00', 3: '02.00 - Subuh' } as const;
const night = {
  night: '2026-12-20',
  shifts: { 1: ['Ahmad Jo', 'Budi'], 2: ['Candra', 'Dimas'], 3: ['Eko', 'Fajar'] },
} as const;

describe('formatWaDate', () => {
  it('menghasilkan format pengumuman tanpa koma', () => {
    expect(formatWaDate('2026-12-20')).toBe('Minggu 20 Desember 2026');
    expect(formatWaDate('2027-01-01')).toBe('Jumat 1 Januari 2027');
  });
});

describe('todayWib', () => {
  it('memakai WIB, bukan UTC', () => {
    // 20 Des 2026 18.00 UTC = 21 Des 2026 01.00 WIB
    expect(todayWib(new Date('2026-12-20T18:00:00Z'))).toBe('2026-12-21');
  });

  it('memberi label relatif', () => {
    expect(nightLabel('2026-12-21', '2026-12-21')).toBe('Malam ini');
    expect(nightLabel('2026-12-22', '2026-12-21')).toBe('Besok malam');
  });
});

describe('renderTemplate', () => {
  it('mengisi placeholder dan mempertahankan teks Arab serta format WhatsApp', () => {
    const body =
      'السلام عليكم ورحمة ﷲوبركاته\n\n*{{hari_tanggal}}*\nShift 1 : {{shift1}}\nShift 3 : {{ shift3 }}';
    expect(renderTemplate(body, night, times)).toBe(
      'السلام عليكم ورحمة ﷲوبركاته\n\n*Minggu 20 Desember 2026*\nShift 1 : Ahmad Jo & Budi\nShift 3 : Eko & Fajar',
    );
  });

  it('membiarkan placeholder tak dikenal agar terlihat', () => {
    expect(renderTemplate('{{shif1}}', night, times)).toBe('{{shif1}}');
    expect(unknownPlaceholders('{{shif1}} {{shift2}} {{shif1}}')).toEqual(['shif1']);
  });
});

describe('renderSummary', () => {
  it('meringkas beberapa malam dengan jam dan nama', () => {
    expect(renderSummary([night], times)).toBe(
      [
        '*JADWAL JAGA MALAM DAN PARKIR*',
        '',
        '*Minggu 20 Desember 2026*',
        'Shift 1 (21.00 - 23.30): Ahmad Jo & Budi',
        'Shift 2 (23.30 - 02.00): Candra & Dimas',
        'Shift 3 (02.00 - Subuh): Eko & Fajar',
      ].join('\n'),
    );
  });
});

describe('missingPlaceholders', () => {
  it('menemukan bagian wajib yang terhapus', () => {
    expect(missingPlaceholders('{{hari_tanggal}} {{shift1}} {{ shift2 }}')).toEqual(['shift3']);
  });
});
