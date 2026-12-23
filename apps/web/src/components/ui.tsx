import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { X } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-daun text-white hover:bg-daun-strong disabled:bg-daun/50',
  secondary:
    'bg-paper text-ink border border-control hover:border-daun hover:bg-daun/5 disabled:border-line disabled:bg-paper disabled:text-ink-soft/60',
  quiet: 'text-daun hover:bg-daun/10 disabled:text-ink-soft/60',
  danger:
    'bg-paper text-danger border border-danger/40 hover:bg-danger-bg disabled:bg-paper disabled:opacity-60',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-[0.9375rem] font-semibold transition-colors disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function Field({
  label,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      <input
        className="mt-1 block min-h-11 w-full rounded-lg border border-control bg-paper px-3 text-base"
        {...props}
      />
      {hint && <span className="mt-1 block text-sm text-ink-soft">{hint}</span>}
    </label>
  );
}

export function SelectField({
  label,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      <select
        className="mt-1 block min-h-11 w-full rounded-lg border border-control bg-paper px-3 text-base"
        {...props}
      />
    </label>
  );
}

export function Notice({
  tone,
  children,
}: {
  tone: 'warn' | 'danger' | 'ok';
  children: ReactNode;
}) {
  const styles = {
    warn: 'bg-warn-bg text-warn',
    danger: 'bg-danger-bg text-danger',
    ok: 'bg-daun/10 text-daun-strong',
  }[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-lg px-4 py-3 ${styles}`}>
      {children}
    </div>
  );
}

/** Dialog native (lembar bawah di ponsel): fokus, Escape, dan latar modal ditangani browser (aksesibel). */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-paper pb-[env(safe-area-inset-bottom)] sm:m-auto sm:w-[min(34rem,calc(100vw-2rem))] sm:rounded-2xl p-0 text-ink backdrop:bg-ink/50"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-kain hover:text-ink"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}

/** Judul tab per halaman (WCAG 2.4.2). */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Gilir`;
  }, [title]);
}

export function PageTitle({ children, action }: { children: string; action?: ReactNode }) {
  useDocumentTitle(children);
  return (
    <div className="mb-5 flex items-end justify-between gap-3">
      <h1 className="text-2xl font-extrabold tracking-tight">{children}</h1>
      {action}
    </div>
  );
}

/** Tindakan yang sulit dibatalkan selalu ditanyakan dulu, dengan akibatnya. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  return (
    <Dialog open onClose={onClose} title={title}>
      <div className="text-ink-soft">{children}</div>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Tidak jadi
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

export function PasswordField({
  label,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type' | 'className'> & { label: string }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="relative mt-1">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          required
          className="block min-h-11 w-full rounded-lg border border-control bg-paper pr-28 pl-3 text-base"
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 px-3 text-sm font-semibold text-daun hover:underline"
        >
          {visible ? 'Sembunyikan' : 'Lihat'}
          <span className="sr-only"> kata sandi</span>
        </button>
      </div>
    </div>
  );
}

export function Loading() {
  return (
    <p role="status" className="py-10 text-center text-ink-soft">
      Memuat…
    </p>
  );
}
