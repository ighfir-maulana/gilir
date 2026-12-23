import type { ChoreKind } from '@/services/chores';
import { CHORE_WORDS } from './chores';
import type { AuditEntry } from '@/services/api';
import { formatWaDate } from './dates';

const NIGHT_ACTIONS: Record<string, string> = {
  PUBLISH: 'disahkan',
  UNPUBLISH: 'dibatalkan pengesahannya',
  REPLACE: 'diganti santrinya',
  CORRECT: 'dikoreksi',
};
const CHORE_ACTIONS: Record<string, string> = {
  PUBLISH: 'disahkan',
  REPLACE: 'diganti orangnya',
  CORRECT: 'dikoreksi',
  RECORD: 'dicatat',
  DELETE: 'dihapus',
};
const ROW_ACTIONS: Record<string, string> = {
  INSERT: 'ditambahkan',
  UPDATE: 'diubah',
  DELETE: 'dihapus',
};

function field(data: AuditEntry['new_data'], key: string): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const value = data[key];
  return typeof value === 'string' ? value : null;
}

function isActive(data: AuditEntry['new_data']): boolean | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return typeof data.is_active === 'boolean' ? data.is_active : null;
}

/** Baris log audit sebagai kalimat; nama tabel dan ID internal tidak ditampilkan. */
export function describeAudit(
  entry: Pick<AuditEntry, 'action' | 'table_name' | 'row_key' | 'old_data' | 'new_data'>,
  nameOf: (id: string) => string,
): string {
  const get = (key: string) => field(entry.new_data, key) ?? field(entry.old_data, key);
  const verb = ROW_ACTIONS[entry.action] ?? 'diubah';
  switch (entry.table_name) {
    case 'nights':
      return `Jadwal ${entry.row_key ? formatWaDate(entry.row_key) : ''} ${NIGHT_ACTIONS[entry.action] ?? verb}`;
    case 'students': {
      const name = get('nickname') ?? 'Santri';
      const before = field(entry.old_data, 'status');
      const after = field(entry.new_data, 'status');
      if (before === 'active' && after === 'alumni') return `${name} dicatat sudah keluar`;
      if (before === 'alumni' && after === 'active') return `${name} diaktifkan kembali`;
      return `Santri ${name} ${verb}`;
    }
    case 'unavailabilities':
      return `Izin ${nameOf(get('student_id') ?? '')} ${verb}`;
    case 'manual_duties': {
      const night = get('night_date');
      return `Catatan jaga ${nameOf(get('student_id') ?? '')}${night ? ` pada ${formatWaDate(night)}` : ''} ${verb}`;
    }
    case 'chore_duties': {
      const day = get('done_on');
      return `Catatan ${CHORE_WORDS[(get('kind') ?? 'bathroom') as ChoreKind].title.toLowerCase()} ${nameOf(get('student_id') ?? '')}${day ? ` pada ${formatWaDate(day)}` : ''} ${verb}`;
    }
    case 'chore_limits':
      return `Piket yang diikuti ${nameOf(get('student_id') ?? '')} ${entry.action === 'DELETE' ? 'dikembalikan seperti semula' : 'diubah'}`;
    case 'staff': {
      const name = get('full_name') ?? '';
      if (entry.action === 'ACCESS_LINK') return `Tautan masuk untuk ${name} dibuat`;
      const [before, after] = [isActive(entry.old_data), isActive(entry.new_data)];
      if (before === true && after === false) return `Tugas ${name} sebagai pengurus diakhiri`;
      if (before === false && after === true) return `${name} kembali menjadi pengurus`;
      return `Pengurus ${name} ${verb}`;
    }
    case 'chore_rounds':
      return `${CHORE_WORDS[(get('kind') ?? 'bathroom') as ChoreKind].title} ${entry.row_key ? formatWaDate(entry.row_key) : ''} ${CHORE_ACTIONS[entry.action] ?? verb}`;
    case 'chore_places':
      return `Tempat ${get('name') ?? ''} ${verb}`;
    case 'chore_settings':
      return `Waktu atau teks pengumuman ${CHORE_WORDS[(get('kind') ?? 'bathroom') as ChoreKind].title.toLowerCase()} ${verb}`;
    case 'wa_template':
      return `Teks pengumuman ${verb}`;
    default:
      return `Data ${verb}`;
  }
}
