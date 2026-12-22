import { Check } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const ToastContext = createContext<(text: string) => void>(() => undefined);

export const useToast = () => useContext(ToastContext);

/** Konfirmasi singkat setelah tindakan berhasil; dibacakan pembaca layar (WCAG 4.1.3). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const show = useCallback((text: string) => setToast({ id: Date.now(), text }), []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(id);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 top-4 z-30 flex justify-center px-4"
      >
        {toast && (
          <p
            key={toast.id}
            className="flex items-center gap-2 rounded-xl bg-daun-strong px-4 py-3 font-semibold text-white shadow-lg"
          >
            <Check className="size-5 shrink-0" aria-hidden />
            {toast.text}
          </p>
        )}
      </div>
    </ToastContext.Provider>
  );
}
