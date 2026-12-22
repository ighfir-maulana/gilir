/**
 * PRNG mulberry32: cepat, kecil, dan deterministik untuk seed yang sama.
 * Cukup untuk pengacakan jadwal; BUKAN untuk kebutuhan kriptografi.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Membuat seed 32-bit acak dari sumber kriptografis (untuk disimpan bersama draf). */
export function newSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
