import { formatWaDate } from './dates';

/** Istilah teknis dari server diterjemahkan ke bahasa yang dipakai di layar. */
export function friendly(message: string): string {
  if (/failed to fetch|networkerror|load failed/i.test(message))
    return 'Tidak ada koneksi internet. Periksa jaringan lalu coba lagi.';
  if (message.includes('students_active_nickname_uq'))
    return 'Nama panggilan itu sudah dipakai santri aktif lain.';
  if (message.includes('chore_places_active_name_uq')) return 'Nama tempat itu sudah ada.';
  return message
    .replace(/\s*\((?:BR|FR)-[\d.]+\)/g, '')
    .replace(/\d{4}-\d{2}-\d{2}/g, formatWaDate)
    .replace(/batalkan publikasi dulu/g, 'batalkan pengesahannya dulu')
    .replace(/dipublikasikan/g, 'disahkan')
    .replace(/\b(D|d)raf\b/g, (_, d: string) => (d === 'D' ? 'Rancangan' : 'rancangan'));
}
