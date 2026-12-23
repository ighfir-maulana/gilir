export interface ParsedNames {
  readonly fresh: string[];
  readonly duplicates: string[];
  readonly tooLong: string[];
}

const MAX_LENGTH = 40;

function cleanName(raw: string): string {
  return raw
    .replace(/^\s*(?:\d+\s*[.)-]?|[-*•])\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mencocokkan nama yang ditempel dari pengumuman lama, tanpa membedakan huruf besar atau tebal. */
export function matchNames(
  text: string,
  people: readonly { id: string; name: string }[],
): { ids: string[]; unknown: string[] } {
  const key = (n: string) => n.replace(/\s+/g, ' ').trim().toLowerCase();
  const byName = new Map(people.map((p) => [key(p.name), p.id]));
  const out = { ids: [] as string[], unknown: [] as string[] };
  for (const raw of text.split(/[\n,;\t]+/)) {
    const name = cleanName(raw.replaceAll('*', '').replace(/\(pj\)/i, ''));
    if (!name) continue;
    const id = byName.get(key(name));
    if (id) out.ids.push(id);
    else out.unknown.push(name);
  }
  return out;
}

/**
 * Membaca daftar nama yang ditempel dari WhatsApp/Excel: satu nama per baris (atau dipisah koma),
 * nomor urut dan tanda poin di depan dibuang.
 */
export function parseNames(text: string, existing: readonly string[]): ParsedNames {
  const key = (n: string) => n.trim().toLowerCase();
  const seen = new Set(existing.map(key));
  const out: ParsedNames = { fresh: [], duplicates: [], tooLong: [] };
  for (const raw of text.split(/[\n,;\t]+/)) {
    const name = cleanName(raw);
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
