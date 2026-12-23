/**
 * Akses data piket kebersihan: kuras kamar mandi (`bathroom`), bersih mingguan (`weekly`),
 * tandon (`tank`), dan rosok (`scrap`).
 */
import {
  CHORE_ALGORITHM_VERSION,
  WEEKLY_ALGORITHM_VERSION,
  type ChoreSlot,
} from '@gilir/scheduler';
import type { Database } from '@/lib/database.types';
import { supabase, unwrap } from '@/lib/supabase';

type Tables = Database['public']['Tables'];
export type ChoreKind = Database['public']['Enums']['chore_kind'];
export type ChoreSettings = Tables['chore_settings']['Row'];
export type ChorePlace = Tables['chore_places']['Row'];
/** Piket satu orang yang dicatat admin, di luar jadwal. */
export type ChoreDuty = Tables['chore_duties']['Row'];
/** Jenis piket yang tidak diikuti seseorang dan area yang tidak boleh diberikan kepadanya. */
export type ChoreLimits = Tables['chore_limits']['Row'];
/** `placeId` kosong berarti tanpa tempat, yaitu di piket rosok. */
export type ChoreRound = Tables['chore_rounds']['Row'] & { readonly slots: readonly ChoreSlot[] };

export async function fetchChoreSettings(): Promise<ChoreSettings[]> {
  return unwrap(await supabase.from('chore_settings').select('*'));
}

/** Termasuk yang sudah tidak dipakai, karena riwayat masih menyebutnya. */
export async function fetchChorePlaces(): Promise<ChorePlace[]> {
  return unwrap(await supabase.from('chore_places').select('*').order('sort_order').order('name'));
}

/** Seluruh riwayat (paling lama 24 bulan), karena antrean dihitung darinya. */
export async function fetchChoreRounds(): Promise<ChoreRound[]> {
  const rounds = unwrap(
    await supabase
      .from('chore_rounds')
      .select('*, chore_assignments(place_id, student_id)')
      .order('starts_on'),
  );
  return rounds.map(({ chore_assignments, ...round }) => ({
    ...round,
    slots: chore_assignments.map((a) => ({
      placeId: a.place_id ?? '',
      studentId: a.student_id,
    })),
  }));
}

export async function saveChoreSettings(input: {
  kind: ChoreKind;
  patch: Partial<Pick<ChoreSettings, 'start_weekday' | 'due_days' | 'due_time' | 'template'>>;
  /** `updated_at` yang dilihat admin, untuk menolak layar usang. */
  seen: string;
}): Promise<void> {
  const rows = unwrap(
    await supabase
      .from('chore_settings')
      .update(input.patch)
      .eq('kind', input.kind)
      .eq('updated_at', input.seen)
      .select('kind'),
  );
  if (rows.length === 0) {
    throw new Error('Pengaturan ini baru saja diubah admin lain. Periksa yang terbaru dulu.');
  }
}

export async function addChorePlaces(input: {
  kind: ChoreKind;
  places: readonly { name: string; people: number; note?: string | null; is_scrap?: boolean }[];
  after: number;
}): Promise<void> {
  unwrap(
    await supabase
      .from('chore_places')
      .insert(
        input.places.map((p, i) => ({ ...p, kind: input.kind, sort_order: input.after + 1 + i })),
      ),
  );
}

export async function updateChorePlace(
  id: string,
  patch: Partial<
    Pick<ChorePlace, 'name' | 'sort_order' | 'is_active' | 'people' | 'note' | 'is_scrap'>
  >,
): Promise<void> {
  const rows = unwrap(await supabase.from('chore_places').update(patch).eq('id', id).select('id'));
  if (rows.length === 0) throw new Error('Perubahan belum tersimpan. Muat ulang, lalu coba lagi.');
}

/** Tandon menulis nama tempatnya langsung; server mendaftarkan yang belum ada. */
export interface NamedSlot {
  readonly placeName: string;
  readonly studentId: string;
}

const toJson = (slots: readonly (ChoreSlot | NamedSlot)[]) =>
  slots.map((s) => ({
    ...('placeName' in s ? { place_name: s.placeName } : { place_id: s.placeId || null }),
    student_id: s.studentId,
  }));

export async function saveChoreDrafts(input: {
  kind: ChoreKind;
  rounds: readonly { date: string; slots: readonly (ChoreSlot | NamedSlot)[] }[];
  seed: number;
}): Promise<void> {
  const payload = input.rounds.map((r) => ({
    starts_on: r.date,
    base_revision: null,
    seed: input.seed,
    algorithm_version: input.kind === 'weekly' ? WEEKLY_ALGORITHM_VERSION : CHORE_ALGORITHM_VERSION,
    slots: toJson(r.slots),
  }));
  unwrap(await supabase.rpc('save_chore_drafts', { p_kind: input.kind, p_rounds: payload }));
}

export async function publishChoreRounds(rounds: readonly ChoreRound[]): Promise<void> {
  unwrap(
    await supabase.rpc('publish_chore_rounds', {
      p_rounds: rounds.map((r) => r.id),
      p_revisions: rounds.map((r) => r.revision),
    }),
  );
}

export async function replaceInChore(input: {
  round: ChoreRound;
  placeId: string;
  studentId: string;
  reason: string;
  /** Jadwal berikutnya tempat keduanya bertukar giliran; null = hanya mengganti. */
  later: ChoreRound | null;
}): Promise<void> {
  unwrap(
    await supabase.rpc('replace_in_chore', {
      p_round: input.round.id,
      p_place: input.placeId,
      p_student: input.studentId,
      p_reason: input.reason,
      p_revision: input.round.revision,
      p_later_round: input.later?.id ?? null,
      p_later_revision: input.later?.revision ?? null,
    }),
  );
}

/** Menyimpan susunan baru secara utuh; untuk semua jenis selain kuras. */
export async function reviseChoreRound(input: {
  round: ChoreRound;
  slots: readonly ChoreSlot[];
  reason: string;
}): Promise<void> {
  unwrap(
    await supabase.rpc('revise_chore_round', {
      p_round: input.round.id,
      p_slots: toJson(input.slots),
      p_reason: input.reason,
      p_revision: input.round.revision,
    }),
  );
}

export async function deleteChoreRounds(input: {
  rounds: readonly ChoreRound[];
  reason: string;
}): Promise<void> {
  for (const round of input.rounds) {
    unwrap(
      await supabase.rpc('delete_chore_round', {
        p_round: round.id,
        p_reason: input.reason,
        p_revision: round.revision,
      }),
    );
  }
}

export async function recordPastChore(input: {
  kind: ChoreKind;
  date: string;
  slots: readonly (ChoreSlot | NamedSlot)[];
}): Promise<void> {
  unwrap(
    await supabase.rpc('record_past_chore', {
      p_kind: input.kind,
      p_date: input.date,
      p_slots: toJson(input.slots),
    }),
  );
}

export async function fetchChoreDuties(): Promise<ChoreDuty[]> {
  return unwrap(
    await supabase.from('chore_duties').select('*').order('done_on', { ascending: false }),
  );
}

export async function saveChoreDuty(input: {
  /** Catatan yang diubah; null = catatan baru. */
  existing: ChoreDuty | null;
  kind: ChoreKind;
  studentId: string;
  date: string;
  /** Kuras dan mingguan memakai id tempat; tandon nama tempatnya. Null = tidak ingat. */
  placeId: string | null;
  placeName: string | null;
  reason: string;
}): Promise<void> {
  unwrap(
    await supabase.rpc('save_chore_duty', {
      p_id: input.existing?.id ?? null,
      p_kind: input.kind,
      p_student: input.studentId,
      p_date: input.date,
      p_place: input.placeId,
      p_place_name: input.placeName,
      p_reason: input.reason,
      p_seen: input.existing?.updated_at ?? null,
    }),
  );
}

export async function deleteChoreDuty(duty: ChoreDuty, reason: string): Promise<void> {
  unwrap(
    await supabase.rpc('delete_chore_duty', {
      p_id: duty.id,
      p_reason: reason,
      p_seen: duty.updated_at,
    }),
  );
}

export async function fetchChoreLimits(): Promise<ChoreLimits[]> {
  return unwrap(await supabase.from('chore_limits').select('*'));
}

export async function saveChoreLimits(input: {
  studentId: string;
  skipKinds: readonly ChoreKind[];
  avoidPlaces: readonly string[];
  /** Pengaturan yang dilihat admin; null = belum ada. */
  existing: ChoreLimits | null;
}): Promise<void> {
  unwrap(
    await supabase.rpc('save_chore_limits', {
      p_student: input.studentId,
      p_skip_kinds: [...input.skipKinds],
      p_avoid_places: [...input.avoidPlaces],
      p_seen: input.existing?.updated_at ?? null,
    }),
  );
}
