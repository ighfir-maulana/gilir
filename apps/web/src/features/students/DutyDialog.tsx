import type { Shift } from '@gilir/scheduler';
import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Field, Notice } from '@/components/ui';
import { addDays, formatWaDate, todayWib } from '@/lib/dates';
import { deleteManualDuty, saveManualDuty, type ManualDuty, type Student } from '@/services/api';
import { useInvalidatingMutation } from '@/services/queries';

const SHIFTS: readonly Shift[] = [1, 2, 3];
const EDIT_REASONS = ['Salah tanggal atau shift', 'Salah orang', 'Ternyata tidak jaga'] as const;

/** Menambah, mengubah, atau menghapus satu catatan jaga di luar aplikasi. */
export function DutyDialog({
  student,
  duty,
  onClose,
}: {
  student: Student;
  duty: ManualDuty | null;
  onClose: () => void;
}) {
  const yesterday = addDays(todayWib(), -1);
  const toast = useToast();
  const [reason, setReason] = useState<string>(EDIT_REASONS[0]);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutate = useInvalidatingMutation(async (action: () => Promise<void>) => action());

  async function run(action: () => Promise<void>, done: string) {
    setError(null);
    try {
      await mutate.mutateAsync(action);
      toast(done);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(
      () =>
        saveManualDuty({
          existing: duty,
          studentId: student.id,
          night: String(form.get('night')),
          shift: Number(form.get('shift')) as Shift,
          reason: duty ? reason : '',
        }),
      duty ? 'Catatan jaga diperbarui.' : `Jaga ${student.nickname} dicatat.`,
    );
  }

  const reasonField = (
    <label className="block">
      <span className="text-sm font-semibold">Alasan</span>
      <select
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="mt-1 block min-h-11 w-full rounded-lg border border-control bg-paper px-3 text-base"
      >
        {EDIT_REASONS.map((r) => (
          <option key={r}>{r}</option>
        ))}
      </select>
    </label>
  );

  if (duty && deleting) {
    return (
      <Dialog open onClose={onClose} title="Hapus catatan jaga?">
        <p className="mb-4 text-ink-soft">
          {student.nickname}, {formatWaDate(duty.night_date)}, Shift {duty.shift}. Gilirannya tidak
          dihitung lagi. Siapa yang menghapus dan alasannya tersimpan di Riwayat.
        </p>
        {reasonField}
        {error && (
          <div className="mt-4">
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setDeleting(false)}>
            Tidak jadi
          </Button>
          <Button
            variant="danger"
            disabled={mutate.isPending}
            onClick={() => void run(() => deleteManualDuty(duty, reason), 'Catatan jaga dihapus.')}
          >
            Ya, hapus
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={duty ? `Ubah jaga ${student.nickname}` : `Catat jaga ${student.nickname}`}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {!duty && (
          <p className="text-ink-soft">
            Untuk jaga yang sudah terjadi tetapi tidak ada di aplikasi, misalnya sebelum aplikasi
            ini dipakai. Giliran berikutnya dihitung dari sini.
          </p>
        )}
        <Field
          label="Malam tanggal"
          name="night"
          type="date"
          max={yesterday}
          defaultValue={duty?.night_date}
          hint="Tanggal saat jaga dimulai pukul 21.00, walaupun shiftnya lewat tengah malam."
          required
        />
        <fieldset>
          <legend className="text-sm font-semibold">Shift</legend>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {SHIFTS.map((s) => (
              <label
                key={s}
                className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-control font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-ink"
              >
                <input
                  type="radio"
                  name="shift"
                  value={s}
                  defaultChecked={duty?.shift === s}
                  required
                  className="sr-only"
                />
                Shift {s}
              </label>
            ))}
          </div>
        </fieldset>
        {duty && reasonField}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" className="min-h-12 w-full" disabled={mutate.isPending}>
          {mutate.isPending ? 'Menyimpan…' : 'Simpan'}
        </Button>
        {duty && (
          <Button variant="danger" className="w-full" onClick={() => setDeleting(true)}>
            Hapus catatan ini
          </Button>
        )}
      </form>
    </Dialog>
  );
}
