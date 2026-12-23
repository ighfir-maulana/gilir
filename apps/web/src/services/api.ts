/**
 * Satu-satunya lapisan yang berbicara dengan Supabase. Komponen UI memakai hook di
 * `services/queries.ts`, tidak memanggil Supabase langsung.
 */
import { ALGORITHM_VERSION, type NightDraft, type Shift, type Slot } from '@gilir/scheduler';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { AccessToken } from '@/lib/accessLink';
import type { Database } from '@/lib/database.types';
import { friendly } from '@/lib/friendly';
import { supabase, toUserMessage, unwrap } from '@/lib/supabase';

type Tables = Database['public']['Tables'];
export type Student = Tables['students']['Row'];
export type Unavailability = Tables['unavailabilities']['Row'];
export type ManualDuty = Tables['manual_duties']['Row'];
export type Night = Tables['nights']['Row'];
export type StudentStats = Database['public']['Views']['student_stats']['Row'];
export type StaffRole = Database['public']['Enums']['staff_role'];
export type StaffSection = Database['public']['Enums']['staff_section'];
export type UnavailKind = Database['public']['Enums']['unavail_kind'];
export type StaffMember = Database['public']['Functions']['list_staff']['Returns'][number];
export type AuditEntry = Tables['audit_log']['Row'];

export interface NightWithSlots extends Night {
  readonly slots: readonly { shift: Shift; slot: Slot; studentId: string }[];
}

// ---------------------------------------------------------------------------
// Pengurus
// ---------------------------------------------------------------------------
export interface Access {
  readonly role: StaffRole;
  readonly section: StaffSection;
}

/** null = bukan pengurus aktif. */
export async function fetchMyAccess(): Promise<Access | null> {
  const [role, section] = await Promise.all([
    supabase.rpc('current_staff_role').then((r) => unwrap(r)),
    supabase.rpc('current_staff_section').then((r) => unwrap(r)),
  ]);
  return role && section ? { role, section } : null;
}

/** Sie yang pengurusnya boleh diatur admin ini: sienya sendiri, dan sie yang belum berjalan. */
export async function fetchManageableSections(): Promise<StaffSection[]> {
  return unwrap(await supabase.rpc('manageable_sections'));
}

export async function fetchStaff(): Promise<StaffMember[]> {
  return unwrap(await supabase.rpc('list_staff'));
}

/** Akun dan tautan masuk dibuat di server, karena butuh kunci yang tidak boleh ada di browser. */
async function callStaffFunction(body: Record<string, unknown>): Promise<AccessToken> {
  const { data, error } = await supabase.functions.invoke<AccessToken>('pengurus', { body });
  if (error instanceof FunctionsHttpError) {
    const reply = (await (error.context as Response).json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(friendly(reply?.error ?? 'Belum berhasil. Coba lagi sebentar lagi.'));
  }
  if (error || !data) {
    throw new Error('Tidak bisa menghubungi server. Periksa koneksi internet, lalu coba lagi.');
  }
  return data;
}

export const inviteStaff = (input: {
  email: string;
  full_name: string;
  role: StaffRole;
  section: StaffSection;
}) => callStaffFunction({ action: 'invite', ...input });

export const createAccessLink = (userId: string) =>
  callStaffFunction({ action: 'link', user_id: userId });

export async function updateStaff(
  userId: string,
  patch: { role: StaffRole } | { is_active: false },
): Promise<void> {
  const rows = unwrap(
    await supabase.from('staff').update(patch).eq('user_id', userId).select('user_id'),
  );
  if (rows.length === 0) throw new Error('Perubahan belum tersimpan. Muat ulang, lalu coba lagi.');
}

// ---------------------------------------------------------------------------
// Santri
// ---------------------------------------------------------------------------
export async function fetchStudents(): Promise<Student[]> {
  return unwrap(await supabase.from('students').select('*').order('nickname'));
}

export async function createStudent(input: {
  nickname: string;
  full_name: string | null;
}): Promise<void> {
  unwrap(
    await supabase
      .from('students')
      .insert({ nickname: input.nickname.trim(), full_name: input.full_name?.trim() || null }),
  );
}

/** Banyak santri sekaligus; satu gagal = semua batal (satu perintah insert). */
export async function createStudents(nicknames: readonly string[]): Promise<void> {
  unwrap(await supabase.from('students').insert(nicknames.map((nickname) => ({ nickname }))));
}

export async function updateStudent(
  id: string,
  patch: { nickname?: string; full_name?: string | null },
): Promise<void> {
  unwrap(await supabase.from('students').update(patch).eq('id', id));
}

/** BR-12: santri keluar menjadi alumni; riwayat tetap. */
export async function setAlumni(id: string, leftOn: string): Promise<void> {
  unwrap(
    await supabase.from('students').update({ status: 'alumni', left_on: leftOn }).eq('id', id),
  );
}

export async function reactivateStudent(id: string): Promise<void> {
  unwrap(await supabase.from('students').update({ status: 'active', left_on: null }).eq('id', id));
}

export async function fetchStats(): Promise<StudentStats[]> {
  return unwrap(await supabase.from('student_stats').select('*'));
}

// ---------------------------------------------------------------------------
// Ketidaktersediaan
// ---------------------------------------------------------------------------
export async function fetchUnavailabilities(): Promise<Unavailability[]> {
  return unwrap(
    await supabase.from('unavailabilities').select('*').order('starts_on', { ascending: false }),
  );
}

export async function addUnavailability(input: {
  student_id: string;
  kind: UnavailKind;
  starts_on: string;
  ends_on: string | null;
}): Promise<void> {
  unwrap(await supabase.from('unavailabilities').insert(input));
}

/** Mengakhiri periode (mis. santri kembali lebih cepat): ends_on = kemarin dari tanggal kembali. */
export async function endUnavailability(id: string, lastDayAway: string): Promise<void> {
  unwrap(await supabase.from('unavailabilities').update({ ends_on: lastDayAway }).eq('id', id));
}

export async function deleteUnavailability(id: string): Promise<void> {
  unwrap(await supabase.from('unavailabilities').delete().eq('id', id));
}

export function unavailableOn(periods: readonly Unavailability[], night: string): Set<string> {
  return new Set(
    periods
      .filter((p) => p.starts_on <= night && (p.ends_on === null || p.ends_on >= night))
      .map((p) => p.student_id),
  );
}

/** Berhalangan di hari mana pun dalam rentang ini (inklusif). */
export function unavailableBetween(
  periods: readonly Unavailability[],
  from: string,
  to: string,
): Set<string> {
  return new Set(
    periods
      .filter((p) => p.starts_on <= to && (p.ends_on === null || p.ends_on >= from))
      .map((p) => p.student_id),
  );
}

// ---------------------------------------------------------------------------
// Jadwal
// ---------------------------------------------------------------------------
/** Satu permintaan, sehingga revisi dan isi malam selalu berasal dari saat yang sama. */
export async function fetchNights(from: string, to: string): Promise<NightWithSlots[]> {
  const nights = unwrap(
    await supabase
      .from('nights')
      .select('*, assignments(shift, slot, student_id)')
      .gte('night_date', from)
      .lte('night_date', to)
      .order('night_date'),
  );
  return nights.map(({ assignments, ...night }) => ({
    ...night,
    slots: assignments
      .sort((a, b) => a.shift - b.shift || a.slot - b.slot)
      .map((a) => ({ shift: a.shift as Shift, slot: a.slot as Slot, studentId: a.student_id })),
  }));
}

// ---------------------------------------------------------------------------
// Jaga di luar aplikasi (FR-2.4)
// ---------------------------------------------------------------------------
export async function fetchManualDuties(): Promise<ManualDuty[]> {
  return unwrap(
    await supabase.from('manual_duties').select('*').order('night_date', { ascending: false }),
  );
}

export async function saveManualDuty(input: {
  /** Catatan yang diubah; null untuk catatan baru. */
  existing: ManualDuty | null;
  studentId: string;
  night: string;
  shift: Shift;
  reason: string;
}): Promise<void> {
  unwrap(
    await supabase.rpc('save_manual_duty', {
      p_id: input.existing?.id ?? null,
      p_student: input.studentId,
      p_night: input.night,
      p_shift: input.shift,
      p_reason: input.reason,
      p_seen: input.existing?.updated_at ?? null,
    }),
  );
}

export async function deleteManualDuty(duty: ManualDuty, reason: string): Promise<void> {
  unwrap(
    await supabase.rpc('delete_manual_duty', {
      p_id: duty.id,
      p_reason: reason,
      p_seen: duty.updated_at,
    }),
  );
}

/** Malam seperti yang sedang dilihat pengurus; `revision` menolak perubahan dari layar usang. */
export type SeenNight = Pick<Night, 'night_date' | 'revision'>;

export interface DraftToSave {
  readonly draft: NightDraft;
  readonly randomMode: boolean;
  readonly seed: number | null;
  /** Revisi rancangan yang akan ditimpa; null bila malam itu belum punya jadwal. */
  readonly baseRevision: string | null;
}

export async function saveDrafts(drafts: readonly DraftToSave[]): Promise<void> {
  const payload = drafts.map(({ draft, randomMode, seed, baseRevision }) => ({
    night: draft.night,
    base_revision: baseRevision,
    random_mode: randomMode,
    seed,
    algorithm_version: ALGORITHM_VERSION,
    slots: draft.slots.map((s) => ({ shift: s.shift, slot: s.slot, student_id: s.studentId })),
  }));
  unwrap(await supabase.rpc('save_drafts', { p_drafts: payload }));
}

export async function deleteDraft(night: SeenNight): Promise<void> {
  unwrap(
    await supabase.rpc('delete_draft', { p_night: night.night_date, p_revision: night.revision }),
  );
}

export async function publishNights(nights: readonly SeenNight[]): Promise<void> {
  unwrap(
    await supabase.rpc('publish_nights', {
      p_nights: nights.map((n) => n.night_date),
      p_revisions: nights.map((n) => n.revision),
    }),
  );
}

/**
 * FR-4.6: ganti santri dalam satu langkah; status malam tidak berubah.
 * Malam yang sudah berganti tanggal (lewat 00.00) hanya bisa dikoreksi admin (BR-09).
 */
export async function replaceInNight(input: {
  night: SeenNight;
  slots: NightDraft['slots'];
  reason: string;
  isPast: boolean;
}): Promise<void> {
  const args = {
    p_night: input.night.night_date,
    p_revision: input.night.revision,
    p_slots: input.slots.map((s) => ({ shift: s.shift, slot: s.slot, student_id: s.studentId })),
    p_reason: input.reason,
  };
  unwrap(
    input.isPast
      ? await supabase.rpc('correct_past_night', args)
      : await supabase.rpc('replace_in_night', args),
  );
}

export async function unpublishNight(night: string, reason: string): Promise<void> {
  unwrap(await supabase.rpc('unpublish_night', { p_night: night, p_reason: reason }));
}

// ---------------------------------------------------------------------------
// Template & audit
// ---------------------------------------------------------------------------
export type Template = Pick<Tables['wa_template']['Row'], 'body' | 'updated_at'>;

/** null = belum pernah ditulis. */
export async function fetchTemplate(): Promise<Template | null> {
  const { data, error } = await supabase
    .from('wa_template')
    .select('body, updated_at')
    .maybeSingle();
  if (error) throw new Error(toUserMessage(error));
  return data;
}

export async function saveTemplate(input: { body: string; seen: string | null }): Promise<void> {
  unwrap(await supabase.rpc('save_wa_template', { p_body: input.body, p_seen: input.seen }));
}

export async function fetchShiftTimes(): Promise<Record<Shift, string>> {
  const rows = unwrap(await supabase.from('shift_definitions').select('*'));
  const get = (s: Shift) => rows.find((r) => r.shift === s)?.time_range ?? '';
  return { 1: get(1), 2: get(2), 3: get(3) };
}

export async function fetchAudit(limit = 100): Promise<AuditEntry[]> {
  return unwrap(
    await supabase
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit),
  );
}
