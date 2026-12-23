import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatWaDate } from '@/lib/dates';

/** Satu putaran yang bisa dibuka-tutup di dalam daftar. */
export function RoundRow({
  date,
  summary,
  open,
  onToggle,
  children,
}: {
  date: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li className="border-b border-line">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 py-3 text-left hover:bg-paper/70"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{formatWaDate(date)}</span>
          <span className="block text-ink-soft">{summary}</span>
        </span>
        <ChevronDown
          aria-hidden
          className={`size-5 shrink-0 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="pb-5">{children}</div>}
    </li>
  );
}
