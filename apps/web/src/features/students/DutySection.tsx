import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui';
import { formatWaDate } from '@/lib/dates';
import type { PastDuty } from './pastDuties';

const VISIBLE = 3;

/** FR-2.4: dasar hitungan "terakhir jaga". Yang diubah catatannya, bukan hasil hitungannya. */
export function DutySection({
  duties,
  canEdit,
  onAdd,
  onEdit,
}: {
  duties: readonly PastDuty[];
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (duty: PastDuty) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? duties : duties.slice(0, VISIBLE);
  const action =
    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 font-semibold text-daun hover:bg-daun/10';

  return (
    <section aria-labelledby="jaga-terakhir" className="mt-5 border-t border-line pt-4">
      <h3 id="jaga-terakhir" className="font-bold">
        Jaga terakhir
      </h3>
      {duties.length === 0 ? (
        <p className="mt-1 text-ink-soft">Belum ada catatan jaga.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {visible.map((d) => (
            <li key={d.night} className="flex items-center justify-between gap-2 py-1.5">
              <span>
                <span className="block">
                  {formatWaDate(d.night)}, Shift {d.shift}
                </span>
                <span className="block text-sm text-ink-soft">
                  {d.manual ? 'Dicatat admin' : 'Dari jadwal'}
                </span>
              </span>
              {canEdit &&
                (d.manual ? (
                  <button type="button" onClick={() => onEdit(d)} className={action}>
                    <Pencil className="size-4" aria-hidden /> Ubah
                    <span className="sr-only"> jaga {formatWaDate(d.night)}</span>
                  </button>
                ) : (
                  <Link to={`/riwayat?malam=${d.night}`} className={action}>
                    <Pencil className="size-4" aria-hidden /> Koreksi
                    <span className="sr-only"> jaga {formatWaDate(d.night)}</span>
                  </Link>
                ))}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 -ml-3 flex flex-wrap">
        {!showAll && duties.length > VISIBLE && (
          <Button variant="quiet" onClick={() => setShowAll(true)}>
            Lihat semua ({duties.length})
          </Button>
        )}
        {canEdit && (
          <button type="button" onClick={onAdd} className={action}>
            <Plus className="size-4" aria-hidden /> Catat jaga yang lalu
          </button>
        )}
      </div>
    </section>
  );
}
