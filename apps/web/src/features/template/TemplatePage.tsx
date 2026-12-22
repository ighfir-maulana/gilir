import { useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Loading, Notice, PageTitle } from '@/components/ui';
import { WaPreview } from '@/components/WaPreview';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { todayWib } from '@/lib/dates';
import {
  missingPlaceholders,
  PLACEHOLDER_LABELS,
  PLACEHOLDERS,
  renderTemplate,
  STARTER_TEMPLATE,
  unknownPlaceholders,
  type Placeholder,
} from '@/lib/waTemplate';
import { saveTemplate } from '@/services/api';
import { useInvalidatingMutation, useShiftTimes, useTemplate } from '@/services/queries';

const SAMPLE = { 1: ['Ahmad', 'Budi'], 2: ['Candra', 'Dimas'], 3: ['Eko', 'Fajar'] } as const;

/** Yang tampil pertama adalah hasil jadinya; penyuntingan dibuka hanya bila diperlukan. */
export function TemplatePage() {
  const { isAdmin } = useSignedIn();
  const template = useTemplate();
  const times = useShiftTimes();
  const toast = useToast();
  /** null = tidak sedang mengubah. */
  const [draft, setDraft] = useState<string | null>(null);
  /** Versi yang dilihat saat mulai menyunting, agar tulisan admin lain tidak tertimpa. */
  const [seen, setSeen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const save = useInvalidatingMutation(saveTemplate);

  if (template.isLoading || times.isLoading) return <Loading />;
  if (template.error) return <Notice tone="danger">{template.error.message}</Notice>;

  const saved = template.data?.body ?? '';
  const body = draft ?? saved;
  const unknown = unknownPlaceholders(body);
  const missing = missingPlaceholders(body);
  const preview = renderTemplate(
    body,
    { night: todayWib(), shifts: SAMPLE },
    times.data ?? { 1: '', 2: '', 3: '' },
  );

  function startEditing() {
    setError(null);
    setSeen(template.data?.updated_at ?? null);
    setDraft(saved || STARTER_TEMPLATE);
  }

  function insert(p: Placeholder) {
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
    try {
      await save.mutateAsync({ body, seen });
      setDraft(null);
      toast('Teks pengumuman disimpan.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageTitle
        action={
          isAdmin &&
          draft === null && (
            <Button variant="secondary" onClick={startEditing}>
              {saved ? 'Ubah teks' : 'Tulis teks'}
            </Button>
          )
        }
      >
        Teks pengumuman WhatsApp
      </PageTitle>
      <p className="-mt-3 mb-5 max-w-prose text-ink-soft">
        Teks ini dipakai setiap kali Anda membagikan jadwal satu malam. Tanggal dan nama diisi
        otomatis.{!isAdmin && ' Hanya admin yang bisa mengubahnya.'}
      </p>

      <div className={draft !== null ? 'grid gap-6 lg:grid-cols-2' : 'max-w-xl'}>
        {draft !== null && (
          <section aria-labelledby="isi">
            <h2 id="isi" className="font-bold">
              Ubah teks
            </h2>
            <p id="petunjuk-teks" className="mt-1 text-ink-soft">
              Bagian seperti <code className="font-sans font-semibold">{'{{shift1}}'}</code> diganti
              otomatis, jadi jangan dihapus. Kalau terhapus, letakkan kursor lalu sisipkan lagi:
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PLACEHOLDERS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => insert(p)}
                  className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${missing.includes(p) ? 'border-warn bg-warn-bg text-warn' : 'border-control bg-paper'}`}
                >
                  + {PLACEHOLDER_LABELS[p]}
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
                  Belum ada di teks: {missing.map((m) => PLACEHOLDER_LABELS[m]).join(', ')}. Tanpa
                  ini, pengumuman tidak lengkap.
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
                disabled={draft === saved || missing.length > 0 || save.isPending}
              >
                {save.isPending ? 'Menyimpan…' : 'Simpan teks'}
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
            <WaPreview text={preview} />
          )}
        </section>
      </div>
    </>
  );
}
