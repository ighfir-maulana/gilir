import { CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';

export interface StepView {
  readonly title: string;
  readonly body: ReactNode;
  readonly action: ReactNode;
}

/** Jawaban untuk "sekarang saya harus apa?". Tugas teratas paling mendesak. */
export function StepList({
  steps,
  done,
}: {
  steps: readonly StepView[];
  /** Tambahan kalimat saat tidak ada tugas. */
  done: string | null;
}) {
  if (steps.length === 0) {
    return (
      <p className="flex items-center gap-2 text-daun-strong">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        <span>
          Semua beres.
          {done && ` ${done}`}
        </span>
      </p>
    );
  }
  return (
    <section aria-labelledby="tugas">
      <h2 id="tugas" className="flex items-center gap-2 text-lg font-extrabold">
        Yang perlu dikerjakan{' '}
        <span className="grid h-7 min-w-7 place-items-center rounded-full bg-kunyit px-2 text-sm tabular-nums">
          {steps.length}
        </span>
      </h2>
      <ol className="mt-2 divide-y divide-line rounded-2xl border-2 border-ink bg-paper">
        {steps.map(({ title, body, action }, i) => (
          <li key={i} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:px-5">
            <div>
              <h3 className="text-lg leading-snug font-bold">{title}</h3>
              <p className="mt-0.5 text-ink-soft">{body}</p>
            </div>
            {action}
          </li>
        ))}
      </ol>
    </section>
  );
}
