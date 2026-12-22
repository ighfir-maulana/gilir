import { describe, expect, it } from 'vitest';
import { describeAudit } from './auditText';
import { friendly } from './friendly';

const nameOf = () => 'Budi';

describe('describeAudit', () => {
  it('menulis kalimat tanpa nama tabel atau ID', () => {
    const base = { old_data: null, new_data: null, row_key: '2026-12-22' };
    expect(describeAudit({ ...base, action: 'REPLACE', table_name: 'nights' }, nameOf)).toBe(
      'Jadwal Selasa 22 Desember 2026 diganti santrinya',
    );
    expect(
      describeAudit(
        {
          action: 'UPDATE',
          table_name: 'students',
          row_key: 'uuid',
          old_data: { nickname: 'Budi', status: 'active' },
          new_data: { nickname: 'Budi', status: 'alumni' },
        },
        nameOf,
      ),
    ).toBe('Budi dicatat sudah keluar');
  });
});

describe('describeAudit untuk pengurus', () => {
  it('menyebut serah terima dengan jelas', () => {
    const base = { table_name: 'staff', row_key: 'uuid' };
    const row = (is_active: boolean) => ({ full_name: 'Fulan', is_active });
    expect(
      describeAudit(
        { ...base, action: 'UPDATE', old_data: row(true), new_data: row(false) },
        nameOf,
      ),
    ).toBe('Tugas Fulan sebagai pengurus diakhiri');
    expect(
      describeAudit(
        { ...base, action: 'ACCESS_LINK', old_data: null, new_data: { full_name: 'Fulan' } },
        nameOf,
      ),
    ).toBe('Tautan masuk untuk Fulan dibuat');
  });
});

describe('friendly', () => {
  it('menerjemahkan istilah server', () => {
    expect(friendly('Malam 2026-12-20 sudah lewat dan terkunci (BR-09).')).toBe(
      'Malam Minggu 20 Desember 2026 sudah lewat dan terkunci.',
    );
    expect(friendly('Tidak ada draf untuk malam 2026-12-20.')).toContain('rancangan');
    expect(friendly('TypeError: Failed to fetch')).toContain('koneksi internet');
  });
});
