import { useRef, useState, type ReactNode } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Notice } from '@/components/ui';
import { WaPreview } from '@/components/WaPreview';
import { missingPlaceholders, unknownPlaceholders, type TemplateSpec } from '@/lib/waTemplate';

/** Yang tampil pertama adalah hasil jadinya; penyuntingan dibuka hanya bila diperlukan. */
export function TemplateEditor({
  saved,
  version,
  spec,
  canEdit,
  preview,
  save,
  header,
}: {
  saved: string;
  /** Penanda versi, agar tulisan admin lain tidak tertimpa. */
  version: string | null;
  spec: TemplateSpec;
  canEdit: boolean;
  preview: (body: string) => string;
  save: (input: { body: string; seen: string | null }) => Promise<void>;
  /** Judul dan penjelasan; menerima tombol "Ubah teks". */
  header: (action: ReactNode) => ReactNode;
}) {
  const toast = useToast();
  /** null = tidak sedang mengubah. */
  const [draft, setDraft] = useState<string | null>(null);
  const [seen, setSeen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const body = draft ?? saved;
  const unknown = unknownPlaceholders(body, spec);
  const missing = missingPlaceholders(body, spec);

  function startEditing() {
    setError(null);
    setSeen(version);
    setDraft(saved || spec.starter);
  }

  function insert(p: string) {
    const el = area.current;
    if (!el) return;
    const token = `{{${p}}}`;
    const at = el.selectionStart;
    setDraft(body.slice(0, at) + token + body.slice(el.selectionEnd));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + token.length, at + token.length);
    });
  }

  async function onSave() {
    setError(null);
    setSaving(true);
    try {
      await save({ body, seen });
      setDraft(null);
      toast('Teks pengumuman disimpan.');
    } catch (e) {
      setError((e as Error).message);
    }
    setSaving(false);
  }

  return (
    <>
      {header(
        canEdit && draft === null && (
          <Button variant="secondary" onClick={startEditing}>
            {saved ? 'Ubah teks' : 'Tulis teks'}
          </Button>
        ),
      )}
      <div className={draft !== null ? 'grid gap-6 lg:grid-cols-2' : 'max-w-xl'}>
        {draft !== null && (
          <section aria-labelledby="isi">
            <h2 id="isi" className="font-bold">
              Ubah teks
            </h2>
            <p id="petunjuk-teks" className="mt-1 text-ink-soft">
              Bagian seperti{' '}
              <code className="font-sans font-semibold">{`{{${spec.required[1]}}}`}</code> diganti
              otomatis, jadi jangan dihapus. Kalau terhapus, letakkan kursor lalu sisipkan lagi:
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(spec.labels).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => insert(p)}
                  className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${missing.includes(p) ? 'border-warn bg-warn-bg text-warn' : 'border-control bg-paper hover:border-daun hover:bg-daun/5'}`}
                >
                  + {label}
                </button>
              ))}
            </div>
            <textarea
              ref={area}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              dir="auto"
              rows={16}
              aria-labelledby="isi"
              aria-describedby="petunjuk-teks"
              className="mt-3 block w-full rounded-lg border border-control bg-paper p-3 text-base"
            />
            <div className="mt-3 space-y-2" aria-live="polite">
              {missing.length > 0 && (
                <Notice tone="warn">
                  Belum ada di teks: {missing.map((m) => spec.labels[m]).join(', ')}. Tanpa ini,
                  pengumuman tidak lengkap.
                </Notice>
              )}
              {unknown.length > 0 && (
                <Notice tone="warn">
                  Sepertinya salah ketik: {unknown.map((u) => `{{${u}}}`).join(', ')}. Hapus, lalu
                  pakai tombol di atas.
                </Notice>
              )}
              {error && <Notice tone="danger">{error}</Notice>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() => void onSave()}
                disabled={draft === saved || missing.length > 0 || saving}
              >
                {saving ? 'Menyimpan…' : 'Simpan teks'}
              </Button>
              <Button variant="secondary" onClick={() => setDraft(null)}>
                Tidak jadi
              </Button>
            </div>
          </section>
        )}
        <section aria-labelledby="pratinjau">
          <h2 id="pratinjau" className="mb-2 font-bold">
            Contoh hasilnya
          </h2>
          {body.trim() === '' ? (
            <p className="rounded-xl border-2 border-dashed border-control p-5 text-ink-soft">
              Belum ada teks pengumuman.
            </p>
          ) : (
            <WaPreview text={preview(body)} />
          )}
        </section>
      </div>
    </>
  );
}
