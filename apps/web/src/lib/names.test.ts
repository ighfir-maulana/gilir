import { describe, expect, it } from 'vitest';
import { parseNames } from './names';

describe('parseNames', () => {
  it('membuang nomor urut, tanda poin, dan baris kosong', () => {
    expect(parseNames('1. Budi\n2) Ahmad  Jo\n\n- Candra\n• Dimas, Eko', []).fresh).toEqual([
      'Budi',
      'Ahmad Jo',
      'Candra',
      'Dimas',
      'Eko',
    ]);
  });
  it('memisahkan nama ganda (tanpa peduli huruf besar) dan nama terlalu panjang', () => {
    const r = parseNames(`budi\nCandra\ncandra\n${'a'.repeat(41)}`, ['Budi']);
    expect(r.fresh).toEqual(['Candra']);
    expect(r.duplicates).toEqual(['budi', 'candra']);
    expect(r.tooLong).toHaveLength(1);
  });
});
