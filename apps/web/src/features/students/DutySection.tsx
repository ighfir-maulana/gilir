import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui';

const VISIBLE = 3;

export interface DutyItem {
  readonly key: string;
  readonly title: string;
  readonly detail: string;
  /** Catatan admin diubah di sini; yang berasal dari jadwal dikoreksi di Riwayat. */
  readonly edit: (() => void) | { readonly href: string };
}

/** FR-2.4: dasar hitungan giliran. Yang diubah catatannya, bukan hasil hitungannya. */
export function DutySection({
  heading,
  empty,
  addLabel,
  items,
  canEdit,
  onAdd,
}: {
  heading: string;
  empty: string;
  addLabel: string;
  items: readonly DutyItem[];
  canEdit: boolean;
  onAdd: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? items : items.slice(0, VISIBLE);
  const action =
    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 font-semibold text-daun hover:bg-daun/10';

  return (
    <section aria-labelledby="tugas-terakhir" className="mt-5 border-t border-line pt-4">
      <h3 id="tugas-terakhir" className="font-bold">
        {heading}
      </h3>
      {items.length === 0 ? (
        <p className="mt-1 text-ink-soft">{empty}</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {visible.map(({ key, title, detail, edit }) => (
            <li key={key} className="flex items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 wrap-anywhere">
                <span className="block">{title}</span>
                <span className="block text-sm text-ink-soft">{detail}</span>
              </span>
              {canEdit &&
                (typeof edit === 'function' ? (
                  <button type="button" onClick={edit} className={action}>
                    <Pencil className="size-4" aria-hidden /> Ubah
                    <span className="sr-only"> {title}</span>
                  </button>
                ) : (
                  <Link to={edit.href} className={action}>
                    <Pencil className="size-4" aria-hidden /> Koreksi
                    <span className="sr-only"> {title}</span>
                  </Link>
                ))}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 -ml-3 flex flex-wrap">
        {!showAll && items.length > VISIBLE && (
          <Button variant="quiet" onClick={() => setShowAll(true)}>
            Lihat semua ({items.length})
          </Button>
        )}
        {canEdit && (
          <button type="button" onClick={onAdd} className={action}>
            <Plus className="size-4" aria-hidden /> {addLabel}
          </button>
        )}
      </div>
    </section>
  );
}
