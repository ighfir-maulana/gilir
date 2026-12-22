export interface ParsedNames {
  readonly fresh: string[];
  readonly duplicates: string[];
  readonly tooLong: string[];
}

const MAX_LENGTH = 40;

/**
 * Membaca daftar nama yang ditempel dari WhatsApp/Excel: satu nama per baris (atau dipisah koma),
 * nomor urut dan tanda poin di depan dibuang.
 */
export function parseNames(text: string, existing: readonly string[]): ParsedNames {
  const key = (n: string) => n.trim().toLowerCase();
  const seen = new Set(existing.map(key));
  const out: ParsedNames = { fresh: [], duplicates: [], tooLong: [] };
  for (const raw of text.split(/[\n,;\t]+/)) {
    const name = raw
      .replace(/^\s*(?:\d+\s*[.)-]?|[-*•])\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name) continue;
    if (name.length > MAX_LENGTH) out.tooLong.push(name);
    else if (seen.has(key(name))) out.duplicates.push(name);
    else {
      seen.add(key(name));
      out.fresh.push(name);
    }
  }
  return out;
}
