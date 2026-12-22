import { Copy, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Notice } from '@/components/ui';
import { WaPreview } from '@/components/WaPreview';
import { copyText } from '@/lib/waTemplate';

/**
 * Lihat dulu, lalu kirim. Di ponsel memakai menu Bagikan bawaan; di komputer teks disalin dan
 * pengguna diberi tahu langkah berikutnya. Teks tidak pernah ditaruh di URL.
 */
export function ShareText({
  text,
  target,
  onShared,
}: {
  text: string;
  /** Tujuan pesan, mis. "grup WhatsApp". */
  target: string;
  onShared: () => void;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const area = useRef<HTMLTextAreaElement>(null);
  const canShare =
    typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;

  useEffect(() => {
    if (state === 'manual') area.current?.select();
  }, [state]);

  async function onCopy() {
    setState((await copyText(text)) ? 'copied' : 'manual');
  }

  async function onShare() {
    try {
      await navigator.share({ text });
      onShared();
    } catch (e) {
      // Pengguna menutup menu Bagikan: bukan kesalahan.
      if ((e as Error).name !== 'AbortError') await onCopy();
    }
  }

  return (
    <>
      {state === 'manual' ? (
        <textarea
          ref={area}
          readOnly
          value={text}
          dir="auto"
          rows={10}
          aria-label="Teks pengumuman"
          className="block w-full rounded-lg border border-control bg-kain p-3 text-base"
        />
      ) : (
        <div
          role="region"
          aria-label="Pratinjau pesan"
          tabIndex={0}
          className="max-h-[45dvh] overflow-y-auto rounded-xl"
        >
          <WaPreview text={text} />
        </div>
      )}
      <div className="mt-3" aria-live="polite">
        {state === 'copied' && (
          <Notice tone="ok">
            <strong>Teks sudah tersalin.</strong> Buka {target}, tekan kolom pesan, lalu pilih
            Tempel (Ctrl+V di komputer).
          </Notice>
        )}
        {state === 'manual' && (
          <Notice tone="warn">
            Salin otomatis tidak diizinkan di sini. Teks sudah ditandai: tekan lama, lalu pilih
            Salin.
          </Notice>
        )}
      </div>
      <div className="mt-4 grid gap-2">
        {canShare && (
          <Button onClick={() => void onShare()} className="min-h-12">
            <Share2 className="size-5" aria-hidden /> Kirim ke WhatsApp
          </Button>
        )}
        <Button
          variant={canShare ? 'secondary' : 'primary'}
          onClick={() => void onCopy()}
          className="min-h-12"
        >
          <Copy className="size-5" aria-hidden />
          {state === 'copied' ? 'Salin lagi' : 'Salin teks'}
        </Button>
        {state === 'copied' && !canShare && (
          <a
            href="https://web.whatsapp.com/"
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center justify-center font-semibold text-daun underline"
          >
            Buka WhatsApp Web
          </a>
        )}
      </div>
    </>
  );
}
