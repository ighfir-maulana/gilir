/** Akses data piket kebersihan. Jenis yang ada baru kuras kamar mandi. */
import { CHORE_ALGORITHM_VERSION, type ChoreSlot } from '@gilir/scheduler';
import type { Database } from '@/lib/database.types';
import { supabase, unwrap } from '@/lib/supabase';

type Tables = Database['public']['Tables'];
export type ChoreSettings = Tables['chore_settings']['Row'];
export type ChorePlace = Tables['chore_places']['Row'];
export type ChoreRound = Tables['chore_rounds']['Row'] & { readonly slots: readonly ChoreSlot[] };

const KIND = 'bathroom';

export async function fetchChoreSettings(): Promise<ChoreSettings> {
  return unwrap(await supabase.from('chore_settings').select('*').eq('kind', KIND).single());
}

/** Termasuk yang sudah tidak dipakai, karena riwayat masih menyebutnya. */
export async function fetchChorePlaces(): Promise<ChorePlace[]> {
  return unwrap(
    await supabase
      .from('chore_places')
      .select('*')
      .eq('kind', KIND)
      .order('sort_order')
      .order('name'),
  );
}

/** Seluruh riwayat (paling lama 24 bulan), karena antrean dihitung darinya. */
export async function fetchChoreRounds(): Promise<ChoreRound[]> {
  const rounds = unwrap(
    await supabase
      .from('chore_rounds')
      .select('*, chore_assignments(place_id, student_id)')
      .eq('kind', KIND)
      .order('starts_on'),
  );
  return rounds.map(({ chore_assignments, ...round }) => ({
    ...round,
    slots: chore_assignments.map((a) => ({ placeId: a.place_id, studentId: a.student_id })),
  }));
}

export async function saveChoreSettings(input: {
  patch: Pick<ChoreSettings, 'start_weekday' | 'due_days' | 'due_time'> | { template: string };
  /** `updated_at` yang dilihat admin, untuk menolak layar usang. */
  seen: string;
}): Promise<void> {
  const rows = unwrap(
    await supabase
      .from('chore_settings')
      .update(input.patch)
      .eq('kind', KIND)
      .eq('updated_at', input.seen)
      .select('kind'),
  );
  if (rows.length === 0) {
    throw new Error('Pengaturan ini baru saja diubah admin lain. Periksa yang terbaru dulu.');
  }
}

export async function addChorePlaces(input: {
  names: readonly string[];
  after: number;
}): Promise<void> {
  unwrap(
    await supabase
      .from('chore_places')
      .insert(
        input.names.map((name, i) => ({ kind: KIND, name, sort_order: input.after + 1 + i })),
      ),
  );
}

export async function updateChorePlace(
  id: string,
  patch: { name: string } | { is_active: boolean },
): Promise<void> {
  const rows = unwrap(await supabase.from('chore_places').update(patch).eq('id', id).select('id'));
  if (rows.length === 0) throw new Error('Perubahan belum tersimpan. Muat ulang, lalu coba lagi.');
}

const toJson = (slots: readonly ChoreSlot[]) =>
  slots.map((s) => ({ place_id: s.placeId, student_id: s.studentId }));

export async function saveChoreDrafts(input: {
  rounds: readonly { date: string; slots: readonly ChoreSlot[] }[];
  seed: number;
}): Promise<void> {
  const payload = input.rounds.map((r) => ({
    starts_on: r.date,
    base_revision: null,
    seed: input.seed,
    algorithm_version: CHORE_ALGORITHM_VERSION,
    slots: toJson(r.slots),
  }));
  unwrap(await supabase.rpc('save_chore_drafts', { p_kind: KIND, p_rounds: payload }));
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
  date: string;
  slots: readonly ChoreSlot[];
}): Promise<void> {
  unwrap(
    await supabase.rpc('record_past_chore', {
      p_kind: KIND,
      p_date: input.date,
      p_slots: toJson(input.slots),
    }),
  );
}
