/**
 * Pencocokan satu-satu berbiaya total terkecil (algoritma Hungaria, O(n³)).
 * `cost[i][j]` = biaya memberi pekerjaan `j` kepada orang `i`; matriks harus persegi.
 * Mengembalikan pekerjaan untuk tiap orang.
 */
export function minCostMatching(cost: readonly (readonly number[])[]): number[] {
  const n = cost.length;
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  /** personOf[j] = orang (1-based) yang memegang pekerjaan j; 0 = belum ada. */
  const personOf = new Array<number>(n + 1).fill(0);
  const previous = new Array<number>(n + 1).fill(0);

  for (let person = 1; person <= n; person++) {
    personOf[0] = person;
    let job = 0;
    const slack = new Array<number>(n + 1).fill(Infinity);
    const visited = new Array<boolean>(n + 1).fill(false);
    do {
      visited[job] = true;
      const current = personOf[job]!;
      let delta = Infinity;
      let next = 0;
      for (let j = 1; j <= n; j++) {
        if (visited[j]) continue;
        const reduced = cost[current - 1]![j - 1]! - u[current]! - v[j]!;
        if (reduced < slack[j]!) {
          slack[j] = reduced;
          previous[j] = job;
        }
        if (slack[j]! < delta) {
          delta = slack[j]!;
          next = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (visited[j]) {
          u[personOf[j]!]! += delta;
          v[j]! -= delta;
        } else {
          slack[j]! -= delta;
        }
      }
      job = next;
    } while (personOf[job] !== 0);
    while (job !== 0) {
      personOf[job] = personOf[previous[job]!]!;
      job = previous[job]!;
    }
  }

  const result = new Array<number>(n).fill(0);
  for (let j = 1; j <= n; j++) result[personOf[j]! - 1] = j - 1;
  return result;
}
