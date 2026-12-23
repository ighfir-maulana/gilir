import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Field, Notice, SelectField } from '@/components/ui';
import { KINDS } from '@/features/cleaning/ChoreTabs';
import { PlaceField } from '@/features/cleaning/PlaceField';
import { choreTitle, isIncidental } from '@/lib/chores';
import { addDays, formatWaDate, todayWib } from '@/lib/dates';
import type { Student } from '@/services/api';
import {
  deleteChoreDuty,
  saveChoreDuty,
  type ChoreDuty,
  type ChoreKind,
  type ChorePlace,
} from '@/services/chores';
import { useChoreSettings, useInvalidatingMutation } from '@/services/queries';

const EDIT_REASONS = ['Salah tanggal atau tempat', 'Salah orang', 'Ternyata tidak piket'] as const;

/** Menambah, mengubah, atau menghapus satu catatan piket kebersihan di luar jadwal. */
export function ChoreDutyDialog({
  student,
  duty,
  places,
  onClose,
}: {
  student: Student;
  duty: ChoreDuty | null;
  places: readonly ChorePlace[];
  onClose: () => void;
}) {
  const toast = useToast();
  const settings = useChoreSettings();
  const [kind, setKind] = useState<ChoreKind>(duty?.kind ?? 'bathroom');
  const placeOf = (id: string | null) => places.find((p) => p.id === id)?.name ?? '';
  const [placeId, setPlaceId] = useState(duty?.place_id ?? '');
  const [placeName, setPlaceName] = useState(placeOf(duty?.place_id ?? null));
  const [reason, setReason] = useState<string>(EDIT_REASONS[0]);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutate = useInvalidatingMutation(async (action: () => Promise<void>) => action());
  const titleOf = (k: ChoreKind) =>
    choreTitle(k, settings.data?.find((s) => s.kind === k)?.start_weekday, 'tab');
  const incidental = isIncidental(kind);
  // Tempat yang sudah tidak dipakai tetap bisa dipilih selama catatan ini memuatnya.
  const options = places.filter((p) => p.kind === kind && (p.is_active || p.id === duty?.place_id));

  function changeKind(next: ChoreKind) {
    setKind(next);
    const same = next === duty?.kind ? duty.place_id : null;
    setPlaceId(same ?? '');
    setPlaceName(placeOf(same));
  }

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
        saveChoreDuty({
          existing: duty,
          kind,
          studentId: student.id,
          date: String(form.get('date')),
          placeId: incidental ? null : placeId || null,
          placeName: incidental ? placeName.trim() || null : null,
          isLead: form.get('lead') === 'on',
          reason: duty ? reason : '',
        }),
      duty ? 'Catatan piket diperbarui.' : `Piket ${student.nickname} dicatat.`,
    );
  }

  const reasonField = (
    <SelectField label="Alasan" value={reason} onChange={(e) => setReason(e.target.value)}>
      {EDIT_REASONS.map((r) => (
        <option key={r}>{r}</option>
      ))}
    </SelectField>
  );

  if (duty && deleting) {
    return (
      <Dialog open onClose={onClose} title="Hapus catatan piket?">
        <p className="mb-4 text-ink-soft">
          {student.nickname}, {titleOf(duty.kind)}, {formatWaDate(duty.done_on)}. Gilirannya tidak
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
            onClick={() => void run(() => deleteChoreDuty(duty, reason), 'Catatan piket dihapus.')}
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
      title={duty ? `Ubah piket ${student.nickname}` : `Catat piket ${student.nickname}`}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {!duty && (
          <p className="text-ink-soft">
            Untuk piket yang sudah terjadi tetapi tidak ada di aplikasi. Giliran berikutnya dihitung
            dari sini.
          </p>
        )}
        <fieldset>
          <legend className="text-sm font-semibold">Jenis piket</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {KINDS.map((k) => (
              <label
                key={k}
                className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-control px-2 text-center font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-ink"
              >
                <input
                  type="radio"
                  name="kind"
                  checked={kind === k}
                  onChange={() => changeKind(k)}
                  className="sr-only"
                />
                {titleOf(k)}
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          label="Tanggal"
          name="date"
          type="date"
          max={addDays(todayWib(), -1)}
          defaultValue={duty?.done_on}
          required
        />
        {incidental ? (
          <PlaceField
            places={options}
            value={placeName}
            onChange={setPlaceName}
            required={false}
            hint="Kosongkan kalau tidak ingat."
          />
        ) : (
          <SelectField
            label={kind === 'weekly' ? 'Area' : 'Tempat'}
            value={placeId}
            onChange={(e) => setPlaceId(e.target.value)}
          >
            <option value="">Tidak ingat</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectField>
        )}
        {kind === 'weekly' && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              name="lead"
              defaultChecked={duty?.is_lead ?? false}
              className="size-5 shrink-0 accent-daun"
            />
            <span className="font-semibold">Menjadi PJ</span>
          </label>
        )}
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
