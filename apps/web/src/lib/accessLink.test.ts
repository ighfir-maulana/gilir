import { describe, expect, it } from 'vitest';
import { buildAccessUrl, parseAccessHash } from './accessLink';
import { checkPassword } from './password';

describe('tautan masuk', () => {
  it('menaruh token hanya di bagian yang tidak dikirim ke server', () => {
    const url = new URL(buildAccessUrl('https://contoh.id', { token: 'a+b/c=', type: 'invite' }));
    expect(url.pathname + url.search).toBe('/aktivasi');
    expect(parseAccessHash(url.hash)).toEqual({ token: 'a+b/c=', type: 'invite' });
  });
  it('menolak tautan yang terpotong atau jenisnya tidak dikenal', () => {
    expect(parseAccessHash('')).toBeNull();
    expect(parseAccessHash('#type=invite')).toBeNull();
    expect(parseAccessHash('#token=x&type=magiclink')).toBeNull();
  });
});

describe('checkPassword', () => {
  it('menunjukkan syarat mana yang belum terpenuhi', () => {
    const missing = (v: string) =>
      checkPassword(v)
        .filter((r) => !r.met)
        .map((r) => r.label);
    expect(missing('subuh')).toEqual(['12 huruf atau lebih', 'Ada huruf besar', 'Ada angka']);
    expect(missing('SarungHijau27')).toEqual([]);
  });
});
