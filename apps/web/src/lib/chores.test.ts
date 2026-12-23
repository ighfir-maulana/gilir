import { createSeededRandom, generateChore } from '@gilir/scheduler';
import { describe, expect, it } from 'vitest';
import type { ChoreDuty, ChoreLimits, ChoreRound } from '@/services/chores';
import type { Unavailability } from '@/services/api';
import {
  adminStep,
  busyBetween,
  forbiddenPlaces,
  participants,
  incidentalTemplate,
  recordedHistory,
  renderIncidentalText,
  changeWeekly,
  CHORE_TEMPLATE,
  choreSteps,
  isOverdue,
  nextStart,
  renderChoreText,
  renderWeeklyText,
  WEEKLY_TEMPLATE,
  replacementOptions,
} from './chores';
import { matchNames } from './names';
import { missingPlaceholders } from './waTemplate';

const round = (
  starts_on: string,
  people: string[],
  status: 'draft' | 'published' = 'published',
): ChoreRound => ({
  id: starts_on,
  kind: 'bathroom',
  starts_on,
  due_on: new Date(Date.parse(starts_on) + 2 * 86_400_000).toISOString().slice(0, 10),
  due_time: '03:00:00',
  status,
  seed: 1,
  algorithm_version: 'test',
  revision: 'r',
  published_at: null,
  published_by: null,
  created_by: 'x',
  created_at: '',
  slots: people.map((studentId, i) => ({ placeId: `p${i}`, studentId })),
});
const away = (student_id: string, starts_on: string, ends_on: string | null) =>
  ({ student_id, starts_on, ends_on }) as Unavailability;

// 2026-12-22 adalah hari Selasa.
const TUESDAY = '2026-12-22';
const base = {
  today: TUESDAY,
  now: `${TUESDAY}T09:00`,
  placeCount: 2,
  activeIds: ['a', 'b', 'c', 'd', 'e'],
  periods: [],
};

describe('waktu', () => {
  it('batas dini hari menutup putaran pada jamnya', () => {
    const r = round(TUESDAY, ['a']);
    expect(isOverdue(r, '2026-12-24T02:59')).toBe(false);
    expect(isOverdue(r, '2026-12-24T03:00')).toBe(true);
  });

  it('usulan tanggal jatuh di hari mulai dan tidak menabrak jadwal yang ada', () => {
    expect(nextStart(TUESDAY, 2, [])).toBe(TUESDAY);
    expect(nextStart('2026-12-23', 2, [])).toBe('2026-12-29');
    expect(nextStart(TUESDAY, 2, [round('2026-12-29', [])])).toBe('2027-01-05');
  });
});

describe('choreSteps', () => {
  const kinds = (input: Partial<Parameters<typeof choreSteps>[0]>) =>
    choreSteps({ ...base, rounds: [], ...input }).map((s) => s.kind);

  it('menuntun dari awal', () => {
    expect(kinds({ placeCount: 0 })).toEqual(['add-places']);
    expect(kinds({ placeCount: 9 })).toEqual(['too-few-students']);
    expect(kinds({})).toEqual(['create']);
    expect(kinds({ rounds: [round(TUESDAY, ['a', 'b'], 'draft')] })).toEqual(['approve']);
    expect(kinds({ rounds: [round(TUESDAY, ['a', 'b'])] })).toEqual(['create']);
    expect(kinds({ rounds: [round('2026-12-29', ['a', 'b'])] })).toEqual([]);
  });

  it('meminta pengganti bila izin menyentuh rentang piket', () => {
    const rounds = [round('2026-12-29', ['a', 'b'])];
    expect(kinds({ rounds, periods: [away('a', '2026-12-31', null)] })).toEqual(['replace']);
    expect(kinds({ rounds, periods: [away('a', '2027-01-01', null)] })).toEqual([]);
    expect(kinds({ rounds, activeIds: ['a', 'c', 'd'] })).toEqual(['replace']);
  });
});

describe('replacementOptions', () => {
  const rounds = [
    round('2026-12-15', ['e', 'd']),
    round(TUESDAY, ['a', 'b']),
    round('2026-12-29', ['c', 'x']),
  ];
  const options = (periods: Unavailability[] = [], busy: string[] = []) =>
    replacementOptions({
      ...base,
      round: rounds[1]!,
      placeId: 'p0',
      studentId: 'a',
      rounds,
      periods,
      nameOf: (id) => id.toUpperCase(),
      extraHistory: [],
      busyIds: new Set(busy),
    });

  it('CR-03: mengutamakan tukar giliran dengan jadwal berikutnya', () => {
    const [first, ...rest] = options();
    expect(first).toMatchObject({ studentId: 'c', later: { id: '2026-12-29' } });
    expect(first!.detail).toContain('A menguras');
    // d dan e sama lamanya, tetapi e baru saja mengerjakan tempat ini.
    expect(rest.map((o) => o.studentId)).toEqual(['d', 'e']);
  });

  it('tidak menukar giliran bila yang berhalangan masih izin saat itu', () => {
    const list = options([away('a', TUESDAY, null)]);
    expect(list.map((o) => o.studentId)).toEqual(['d', 'e', 'c']);
    expect(list.every((o) => o.later === null)).toBe(true);
  });

  it('menandai yang sedang izin', () => {
    expect(options([away('d', TUESDAY, TUESDAY)]).find((o) => o.studentId === 'd')!.blocked).toBe(
      'Sedang izin, cuti, atau sakit',
    );
  });
});

describe('renderChoreText', () => {
  const message = {
    starts_on: TUESDAY,
    due_on: '2026-12-24',
    due_time: '03:00:00',
    lines: [
      { place: 'Kamar 1', name: 'Ahmad' },
      { place: 'Kamar 2', name: 'Budi' },
    ],
  };

  it('mengisi tanggal, batas waktu, dan daftar', () => {
    expect(missingPlaceholders(CHORE_TEMPLATE.starter, CHORE_TEMPLATE)).toEqual([]);
    const text = renderChoreText(CHORE_TEMPLATE.starter, [message]);
    expect(text).toContain('Selasa 22 Desember 2026\n\nKamar 1 : Ahmad\nKamar 2 : Budi');
    expect(text).toContain('Batas waktu: Kamis 24 Desember 2026 pukul 03.00');
    expect(text).not.toContain('{{');
  });

  it('meringkas beberapa minggu', () => {
    const text = renderChoreText('tidak dipakai', [message, message]);
    expect(text.match(/Kamar 1 : Ahmad/g)).toHaveLength(2);
    expect(text).not.toContain('tidak dipakai');
  });
});

describe('bersih mingguan', () => {
  const slot = (placeId: string, studentId: string) => ({ placeId, studentId });
  const slots = [slot('p0', 'a'), slot('p0', 'b'), slot('p1', 'c'), slot('p1', 'd')];
  const week: ChoreRound = {
    ...round(TUESDAY, []),
    kind: 'weekly',
    due_on: TUESDAY,
    due_time: '23:59:00',
    slots,
  };
  const steps = (input: Partial<Parameters<typeof choreSteps>[0]>) =>
    choreSteps({
      ...base,
      rounds: [week],
      activeIds: ['a', 'b', 'c', 'd'],
      weeklyPlaces: [
        { placeId: 'p0', people: 2 },
        { placeId: 'p1', people: 2 },
      ],
      ...input,
    });

  it('CR-08: meminta penyesuaian untuk yang berhalangan dan yang belum tercantum', () => {
    expect(steps({})).toEqual([]);
    const [step] = steps({
      activeIds: ['a', 'b', 'c', 'd', 'e'],
      periods: [away('a', TUESDAY, null)],
    });
    if (step?.kind !== 'adjust') throw new Error('seharusnya menyesuaikan');
    const { removed, added, slots: next } = step.items[0]!.adjustment;
    expect([removed, added]).toEqual([['a'], ['e']]);
    expect(next).toEqual([slot('p0', 'b'), slot('p0', 'e'), slot('p1', 'c'), slot('p1', 'd')]);
  });

  it('CR-05: orang baru tidak mendapat area yang sama di minggu-minggu berikutnya', () => {
    const second = { ...week, id: 'w2', starts_on: '2026-12-29', due_on: '2026-12-29' };
    const [step] = steps({ rounds: [week, second], activeIds: ['a', 'b', 'c', 'd', 'e'] });
    if (step?.kind !== 'adjust') throw new Error('seharusnya menyesuaikan');
    const places = step.items.map(
      (i) => i.adjustment.slots.find((s) => s.studentId === 'e')!.placeId,
    );
    expect(new Set(places).size).toBe(2);
  });

  it('CR-13: pengawas dikeluarkan, dan yang areanya terlarang dipindahkan', () => {
    const limits = [
      { student_id: 'b', skip_kinds: ['weekly'], avoid_places: [], updated_at: '' },
      { student_id: 'c', skip_kinds: [], avoid_places: ['p1'], updated_at: '' },
    ] satisfies ChoreLimits[];
    const activeIds = participants(['a', 'b', 'c', 'd'], limits, 'weekly');
    expect(activeIds).toEqual(['a', 'c', 'd']);
    expect(participants(['b'], limits, 'bathroom')).toEqual(['b']);
    const [step] = steps({ activeIds, forbidden: forbiddenPlaces(limits) });
    if (step?.kind !== 'adjust') throw new Error('seharusnya menyesuaikan');
    const { removed, added, misplaced, slots: next } = step.items[0]!.adjustment;
    expect([removed, added, misplaced]).toEqual([['b'], [], ['c']]);
    expect(next).toEqual([slot('p0', 'a'), slot('p0', 'c'), slot('p1', 'd')]);
  });

  it('CR-13: yang tidak boleh di semua area minggu ini tidak terus ditawarkan', () => {
    const forbidden = new Map([['e', new Set(['p0', 'p1'])]]);
    expect(steps({ activeIds: ['a', 'b', 'c', 'd', 'e'], forbidden })).toEqual([]);
  });

  it('menukar, memindah, dan mengeluarkan orang', () => {
    expect(changeWeekly(slots, { type: 'swap', studentId: 'a', withId: 'd' })).toEqual([
      slot('p0', 'd'),
      slot('p0', 'b'),
      slot('p1', 'c'),
      slot('p1', 'a'),
    ]);
    expect(changeWeekly(slots, { type: 'move', studentId: 'a', placeId: 'p1' })[0]).toEqual(
      slot('p1', 'a'),
    );
    expect(changeWeekly(slots, { type: 'remove', studentId: 'c' })).toHaveLength(3);
  });

  it('menulis pengumuman per area', () => {
    const message = {
      starts_on: TUESDAY,
      areas: [{ name: 'Tangga', note: 'Bawa kain', people: ['Ahmad', 'Budi'] }],
    };
    expect(missingPlaceholders(WEEKLY_TEMPLATE.starter, WEEKLY_TEMPLATE)).toEqual([]);
    expect(renderWeeklyText(WEEKLY_TEMPLATE.starter, [message])).toContain(
      'Selasa 22 Desember 2026\n\n*Tangga:*\nBawa kain\nAhmad\nBudi\n\n',
    );
    expect(renderWeeklyText('x', [message, message])).not.toContain('Bawa kain');
  });

  it('membaca nama dari pengumuman lama', () => {
    const people = [
      { id: '1', name: 'Ahmad' },
      { id: '2', name: 'Budi Kecil' },
    ];
    expect(matchNames('*Ahmad* (PJ)\n2. budi  kecil\n\nCandra', people)).toEqual({
      ids: ['1', '2'],
      unknown: ['Candra'],
    });
  });
});

describe('adminStep', () => {
  it('meminta admin kedua yang benar-benar sudah masuk', () => {
    const admin = (name: string, hasSignedIn: boolean) => ({ name, hasSignedIn });
    expect(adminStep([admin('A', true), admin('B', true)])).toBeNull();
    expect(adminStep([admin('A', true), admin('B', false)])?.waitingFor).toBe('B');
    expect(adminStep([admin('A', true)])?.waitingFor).toBeNull();
  });
});

describe('tandon dan rosok', () => {
  it('CR-04: yang punya piket lain di hari itu tidak bisa dipilih', () => {
    const kuras = round(TUESDAY, ['a', 'b']);
    const mingguan: ChoreRound = { ...round(TUESDAY, ['c']), kind: 'weekly' };
    const all = [kuras, mingguan];
    expect(busyBetween(all, [], 'tank', '2026-12-24', '2026-12-24')).toEqual(new Set(['a', 'b']));
    expect(busyBetween(all, [], 'tank', '2026-12-25', '2026-12-25').size).toBe(0);
    expect(busyBetween(all, [], 'bathroom', TUESDAY, TUESDAY).size).toBe(0);
    const duty = { kind: 'scrap', student_id: 'd', done_on: TUESDAY } as ChoreDuty;
    expect(busyBetween([], [duty], 'tank', TUESDAY, TUESDAY)).toEqual(new Set(['d']));
  });

  it('tidak mengingatkan untuk membuat jadwal, tetapi tetap meminta pengganti', () => {
    const tank: ChoreRound = { ...round('2026-12-29', ['a', 'b']), kind: 'tank' };
    const steps = (rounds: ChoreRound[], periods: Unavailability[] = []) =>
      choreSteps({ ...base, placeCount: 0, incidental: true, rounds, periods }).map((s) => s.kind);
    expect(steps([])).toEqual([]);
    expect(steps([{ ...tank, status: 'draft' }])).toEqual(['approve']);
    expect(steps([tank], [away('a', '2026-12-29', null)])).toEqual(['replace']);
  });

  it('menulis pengumuman per tempat', () => {
    const spec = incidentalTemplate('tank');
    expect(missingPlaceholders(spec.starter, spec)).toEqual([]);
    expect(
      renderIncidentalText(spec.starter, {
        starts_on: TUESDAY,
        areas: [{ name: 'Tandon 1', people: ['Ahmad', 'Budi'] }],
      }),
    ).toContain('*PIKET TANDON*\nSelasa 22 Desember 2026\n\n*Tandon 1:*\nAhmad\nBudi\n');
    // Rosok tidak memakai tempat.
    expect(
      renderIncidentalText(incidentalTemplate('scrap').starter, {
        starts_on: TUESDAY,
        areas: [{ name: '', people: ['Ahmad', 'Budi'] }],
      }),
    ).toContain('*PIKET ROSOK*\nSelasa 22 Desember 2026\n\nAhmad\nBudi\n');
  });
});

describe('catatan per orang', () => {
  it('ikut dihitung sebagai giliran, walaupun tempatnya tidak diingat', () => {
    const duty = {
      kind: 'bathroom',
      student_id: 'b',
      done_on: '2026-12-15',
      place_id: null,
    } as ChoreDuty;
    const history = recordedHistory([duty]);
    expect(history).toEqual([{ date: '2026-12-15', placeId: '', studentId: 'b' }]);
    const result = generateChore({
      date: TUESDAY,
      placeIds: ['p1'],
      activeStudentIds: ['a', 'b'],
      unavailableIds: new Set(),
      history,
      random: createSeededRandom(1),
    });
    expect(result.ok && result.value).toEqual([{ placeId: 'p1', studentId: 'a' }]);
  });
});
