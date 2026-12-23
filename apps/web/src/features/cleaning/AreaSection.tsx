import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, ConfirmDialog, Dialog, Field, Notice } from '@/components/ui';
import { addChorePlaces, updateChorePlace, type ChorePlace } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';

type Editing = ChorePlace | 'new';

/** Area bersih mingguan: nama, jumlah orang yang biasa, dan catatan untuk pengumuman. */
export function AreaSection({
  places,
  studentCount,
}: {
  /** Termasuk area yang sudah dihapus, supaya nama yang sama dipakai kembali. */
  places: readonly ChorePlace[];
  studentCount: number;
}) {
  const areas = places.filter((p) => p.is_active);
  const [editing, setEditing] = useState<Editing | null>(null);
  const total = areas.reduce((sum, a) => sum + a.people, 0);

  return (
    <section aria-labelledby="area">
      <div className="flex items-end justify-between gap-3">
        <h2 id="area" className="text-lg font-extrabold">
          Area ({areas.length})
        </h2>
        <Button variant="secondary" onClick={() => setEditing('new')}>
          Tambah area
        </Button>
      </div>
      <p className="mt-1 max-w-prose text-ink-soft">
        Area yang tidak dipakai setiap minggu tetap dimasukkan. Saat membuat jadwal, Anda memilih
        area mana yang dibersihkan.
      </p>
      {areas.length > 0 && (
        <>
          <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
            {areas.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 border-b border-line py-2"
              >
                <span className="min-w-0 wrap-anywhere">
                  <span className="block font-semibold">{a.name}</span>
                  <span className="block text-sm text-ink-soft">
                    {a.people} orang{a.is_scrap && ', antrean rosok'}
                    {a.note && `. ${a.note}`}
                  </span>
                </span>
                <Button variant="quiet" onClick={() => setEditing(a)}>
                  Ubah<span className="sr-only"> {a.name}</span>
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-prose text-ink-soft">
            Semua area butuh {total} orang, yang ikut ada {studentCount}. Kalau tidak pas, jumlah di
            tiap area disesuaikan otomatis.
          </p>
        </>
      )}
      {editing && (
        <AreaDialog
          area={editing === 'new' ? null : editing}
          deleted={places.filter((p) => !p.is_active)}
          after={Math.max(0, ...areas.map((a) => a.sort_order))}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function AreaDialog({
  area,
  deleted,
  after,
  onClose,
}: {
  area: ChorePlace | null;
  deleted: readonly ChorePlace[];
  after: number;
  onClose: () => void;
}) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const mutate = useInvalidatingMutation(async (action: () => Promise<void>) => action());

  async function run(action: () => Promise<void>, done: string) {
    setError(null);
    try {
      await mutate.mutateAsync(action);
      toast(done);
      onClose();
    } catch (e) {
      setDeleting(false);
      setError((e as Error).message);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const people = Number(form.get('people'));
    const note = String(form.get('note')).trim() || null;
    const is_scrap = form.get('scrap') === 'on';
    if (!name) return;
    // Area yang pernah dihapus dipakai kembali, supaya riwayatnya tetap dihitung.
    const former = deleted.find((p) => p.name.trim().toLowerCase() === name.toLowerCase());
    const values = { name, people, note, is_scrap };
    void run(
      () =>
        area
          ? updateChorePlace(area.id, values)
          : former
            ? updateChorePlace(former.id, { ...values, is_active: true, sort_order: after + 1 })
            : addChorePlaces({ kind: 'weekly', places: [values], after }),
      area ? 'Area disimpan.' : `${name} ditambahkan.`,
    );
  }

  if (area && deleting) {
    return (
      <ConfirmDialog
        title={`Hapus area ${area.name}?`}
        confirmLabel="Ya, hapus"
        busy={mutate.isPending}
        onConfirm={() =>
          void run(
            () => updateChorePlace(area.id, { is_active: false }),
            `${area.name} dihapus dari daftar area.`,
          )
        }
        onClose={() => setDeleting(false)}
      >
        Area ini tidak dibagi lagi di jadwal baru. Riwayat dan jadwal yang sudah dibuat tetap ada.
        Kalau hanya libur minggu ini, cukup hilangkan centangnya saat membuat jadwal.
      </ConfirmDialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title={area ? `Ubah ${area.name}` : 'Tambah area'}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="Nama area"
          name="name"
          defaultValue={area?.name}
          maxLength={60}
          placeholder="Contoh: Tangga"
          required
        />
        <Field
          label="Jumlah orang yang biasa"
          name="people"
          type="number"
          inputMode="numeric"
          min={1}
          max={30}
          defaultValue={area?.people ?? 3}
          required
        />
        <label className="block">
          <span className="text-sm font-semibold">Catatan (boleh kosong)</span>
          <textarea
            name="note"
            defaultValue={area?.note ?? ''}
            maxLength={300}
            rows={3}
            className="mt-1 block w-full rounded-lg border border-control bg-paper p-3 text-base"
          />
          <span className="mt-1 block text-sm text-ink-soft">
            Ikut tertulis di pengumuman, di bawah nama area.
          </span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="scrap"
            defaultChecked={area?.is_scrap ?? false}
            className="mt-0.5 size-5 shrink-0 accent-daun"
          />
          <span>
            <span className="block font-semibold">Ini piket rosok</span>
            <span className="block text-sm text-ink-soft">
              Orangnya dipilih dari antrean rosok, dan gilirannya dihitung bersama tab Rosok.
            </span>
          </span>
        </label>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" className="min-h-12 w-full" disabled={mutate.isPending}>
          {area ? 'Simpan' : 'Tambah area'}
        </Button>
      </form>
      {area && (
        <div className="mt-5 border-t border-line pt-3">
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Hapus area
          </Button>
        </div>
      )}
    </Dialog>
  );
}
