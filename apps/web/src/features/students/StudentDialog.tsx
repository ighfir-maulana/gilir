import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, ConfirmDialog, Dialog, Field, Notice } from '@/components/ui';
import { choreTitle } from '@/lib/chores';
import { addDays, formatShortDate, formatWaDate, todayWib } from '@/lib/dates';
import {
  addUnavailability,
  deleteUnavailability,
  endUnavailability,
  reactivateStudent,
  setAlumni,
  updateStudent,
  type ManualDuty,
  type Student,
  type UnavailKind,
  type Unavailability,
} from '@/services/api';
import { useSignedIn } from '@/features/auth/AuthProvider';
import type { ChoreDuty, ChoreLimits, ChorePlace } from '@/services/chores';
import { useChoreSettings, useInvalidatingMutation } from '@/services/queries';
import { ChoreDutyDialog } from './ChoreDutyDialog';
import { ChoreLimitsDialog, describeLimits } from './ChoreLimitsDialog';
import { DutyDialog } from './DutyDialog';
import { DutySection, type DutyItem } from './DutySection';
import type { PastChore } from './pastChores';
import type { PastDuty } from './pastDuties';

const KIND_LABEL: Record<UnavailKind, string> = { izin: 'Izin', cuti: 'Cuti', sakit: 'Sakit' };

/**
 * Yang paling sering dipakai (izin) di atas; ubah nama dan "sudah keluar" dilipat di bawah.
 * Sie kebersihan mencatat izin dan piketnya sendiri (ADR 0005).
 */
export function StudentDialog({
  student,
  periods,
  scheduledDates,
  duties,
  chores,
  places,
  limits,
  onClose,
}: {
  student: Student;
  periods: readonly Unavailability[];
  /** Rentang tanggal tugas mendatang santri ini, untuk memberi tahu akibat izin/keluar. */
  scheduledDates: readonly (readonly [from: string, to: string])[];
  duties: readonly PastDuty[];
  chores: readonly PastChore[];
  places: readonly ChorePlace[];
  limits: ChoreLimits | null;
  onClose: () => void;
}) {
  const { isAdmin, isSecurity } = useSignedIn();
  const today = todayWib();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [limiting, setLimiting] = useState(false);
  const [recording, setRecording] = useState<{
    duty: ManualDuty | null;
    chore: ChoreDuty | null;
  } | null>(null);
  const settings = useChoreSettings(!isSecurity);
  const mutate = useInvalidatingMutation(async (action: () => Promise<void>) => action());

  async function run(action: () => Promise<void>, done: string) {
    setError(null);
    try {
      await mutate.mutateAsync(action);
      toast(done);
      onClose();
    } catch (e) {
      setLeaving(false);
      setError((e as Error).message);
    }
  }

  function onSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nickname = String(form.get('nickname')).trim();
    const fullName = String(form.get('full_name')).trim() || null;
    void run(
      () => updateStudent(student.id, { nickname, full_name: fullName }),
      'Perubahan nama disimpan.',
    );
  }

  function onAddPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const kind = String(form.get('kind')) as UnavailKind;
    const startsOn = String(form.get('starts_on'));
    const endsOn = String(form.get('ends_on')) || null;
    if (endsOn && endsOn < startsOn) {
      setError('Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    const affected = scheduledDates.filter(
      ([from, to]) => to >= startsOn && (!endsOn || from <= endsOn),
    );
    void run(
      () =>
        addUnavailability({ student_id: student.id, kind, starts_on: startsOn, ends_on: endsOn }),
      affected.length > 0
        ? isSecurity
          ? `Dicatat. Cari pengganti ${student.nickname} di Beranda.`
          : 'Dicatat. Buka Beranda untuk menyesuaikan jadwalnya.'
        : `${KIND_LABEL[kind]} ${student.nickname} dicatat.`,
    );
  }

  const openPeriods = periods.filter((p) => p.ends_on === null || p.ends_on >= today);
  const isAlumni = student.status === 'alumni';

  const items: DutyItem[] = isSecurity
    ? duties.map(({ night, shift, manual }) => ({
        key: night,
        title: `${formatWaDate(night)}, Shift ${shift}`,
        detail: manual ? 'Dicatat admin' : 'Dari jadwal',
        edit: manual
          ? () => setRecording({ duty: manual, chore: null })
          : { href: `/riwayat?malam=${night}` },
      }))
    : chores.map(({ kind, date, placeId, source }) => ({
        key: `${kind} ${date} ${'duty' in source ? source.duty.id : source.roundId}`,
        title: `${choreTitle(kind, settings.data?.find((x) => x.kind === kind)?.start_weekday, 'tab')}, ${formatWaDate(date)}`,
        detail: [
          places.find((p) => p.id === placeId)?.name,
          'duty' in source ? 'dicatat admin' : 'dari jadwal',
        ]
          .filter(Boolean)
          .join(', '),
        edit:
          'duty' in source
            ? () => setRecording({ duty: null, chore: source.duty })
            : { href: `/riwayat?piket=${kind}&jadwal=${source.roundId}` },
      }));

  if (recording) {
    const close = () => setRecording(null);
    return isSecurity ? (
      <DutyDialog key="jaga" student={student} duty={recording.duty} onClose={close} />
    ) : (
      <ChoreDutyDialog
        key="piket"
        student={student}
        duty={recording.chore}
        places={places}
        onClose={close}
      />
    );
  }
  if (limiting) {
    return (
      <ChoreLimitsDialog
        student={student}
        existing={limits}
        places={places}
        onClose={() => setLimiting(false)}
      />
    );
  }
  if (leaving) {
    return (
      <ConfirmDialog
        title={`${student.nickname} sudah keluar dari pondok?`}
        confirmLabel="Ya, sudah keluar"
        busy={mutate.isPending}
        onConfirm={() =>
          void run(
            () => setAlumni(student.id, today),
            scheduledDates.length > 0
              ? `Dicatat. Cari pengganti ${student.nickname} di Beranda.`
              : `${student.nickname} tidak dijadwalkan lagi.`,
          )
        }
        onClose={() => setLeaving(false)}
      >
        Ia tidak akan dijadwalkan lagi. Riwayat jaganya tetap tersimpan, dan bisa diaktifkan kembali
        kapan saja.
      </ConfirmDialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title={student.nickname}>
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      {isAlumni ? (
        <div>
          <p className="text-ink-soft">Sudah keluar, jadi tidak ikut dijadwalkan.</p>
          {isSecurity && (
            <Button
              className="mt-4 w-full"
              disabled={mutate.isPending}
              onClick={() =>
                void run(() => reactivateStudent(student.id), `${student.nickname} aktif kembali.`)
              }
            >
              Aktifkan kembali
            </Button>
          )}
        </div>
      ) : (
        <>
          {openPeriods.length > 0 && (
            <ul className="mb-5 space-y-2">
              {openPeriods.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-kain px-3 py-2"
                >
                  <span>
                    <strong>{KIND_LABEL[p.kind]}</strong> mulai {formatShortDate(p.starts_on)}{' '}
                    {p.ends_on ? `sampai ${formatShortDate(p.ends_on)}` : 'sampai kembali'}
                  </span>
                  {p.starts_on > today ? (
                    <Button
                      variant="secondary"
                      disabled={mutate.isPending}
                      onClick={() => void run(() => deleteUnavailability(p.id), 'Izin dibatalkan.')}
                    >
                      Batalkan
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={mutate.isPending}
                      onClick={() =>
                        void run(
                          // Dimulai hari ini lalu dibatalkan: tidak ada hari yang terpakai.
                          () =>
                            p.starts_on === today
                              ? deleteUnavailability(p.id)
                              : endUnavailability(p.id, addDays(today, -1)),
                          `${student.nickname} bisa dijadwalkan lagi.`,
                        )
                      }
                    >
                      Sudah kembali
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={onAddPeriod}>
            <fieldset>
              <legend className="font-bold">
                {isSecurity ? 'Catat tidak bisa jaga' : 'Catat berhalangan'}
              </legend>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {Object.entries(KIND_LABEL).map(([value, label]) => (
                  <label
                    key={value}
                    className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-control font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-ink"
                  >
                    <input
                      type="radio"
                      name="kind"
                      value={value}
                      defaultChecked={value === 'izin'}
                      className="sr-only"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field
                label="Mulai tanggal"
                name="starts_on"
                type="date"
                defaultValue={today}
                required
              />
              <Field
                label="Sampai tanggal"
                name="ends_on"
                type="date"
                hint="Kosongkan kalau belum tahu."
              />
            </div>
            <Button type="submit" className="mt-3 min-h-12 w-full" disabled={mutate.isPending}>
              Simpan
            </Button>
          </form>

          <DutySection
            heading={isSecurity ? 'Jaga terakhir' : 'Piket terakhir'}
            empty={isSecurity ? 'Belum ada catatan jaga.' : 'Belum ada catatan piket.'}
            addLabel={isSecurity ? 'Catat jaga yang lalu' : 'Catat piket yang lalu'}
            items={items}
            canEdit={isAdmin}
            onAdd={() => setRecording({ duty: null, chore: null })}
          />

          {!isSecurity && (
            <section aria-labelledby="ikut" className="mt-5 border-t border-line pt-4">
              <h3 id="ikut" className="font-bold">
                Piket yang diikuti
              </h3>
              <p className="mt-1 text-ink-soft">
                {describeLimits(
                  limits,
                  places,
                  settings.data?.find((x) => x.kind === 'weekly')?.start_weekday,
                ) ?? 'Ikut semua piket, di semua area.'}
              </p>
              {isAdmin && (
                <Button variant="secondary" className="mt-3" onClick={() => setLimiting(true)}>
                  Atur piket dan area
                </Button>
              )}
            </section>
          )}

          {isSecurity && (
            <>
              <details className="mt-5 border-t border-line pt-2">
                <summary className="min-h-11 content-center font-semibold">Ubah nama</summary>
                <form onSubmit={onSaveProfile} className="space-y-3 pb-3">
                  <Field
                    label="Nama panggilan"
                    name="nickname"
                    defaultValue={student.nickname}
                    maxLength={40}
                    required
                    hint="Tampil di pengumuman WhatsApp."
                  />
                  <Field
                    label="Nama lengkap (boleh kosong)"
                    name="full_name"
                    defaultValue={student.full_name ?? ''}
                    maxLength={100}
                  />
                  <Button type="submit" variant="secondary" disabled={mutate.isPending}>
                    Simpan nama
                  </Button>
                </form>
              </details>
              <div className="border-t border-line pt-3">
                <Button variant="danger" onClick={() => setLeaving(true)}>
                  Sudah keluar dari pondok
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
