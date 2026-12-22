import { Check, Circle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, Notice, PasswordField, useDocumentTitle } from '@/components/ui';
import { parseAccessHash } from '@/lib/accessLink';
import { checkPassword } from '@/lib/password';
import { supabase } from '@/lib/supabase';

/**
 * FR-1.3: membuat kata sandi dari tautan sekali pakai. Token baru dipakai saat tombol ditekan,
 * jadi membuka atau memuat ulang halaman tidak menghanguskannya.
 */
export function ActivationPage({ onDone }: { onDone: () => void }) {
  const [access] = useState(() => parseAccessHash(window.location.hash));
  const [password, setPassword] = useState('');
  const [verified, setVerified] = useState(false);
  const [expired, setExpired] = useState(access === null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rules = checkPassword(password);
  useDocumentTitle('Buat kata sandi');

  async function submit(): Promise<void> {
    if (!access) return;
    if (!verified) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: access.token,
        type: access.type,
      });
      if (error) {
        if (error.status && error.status < 500 && error.status !== 429) return setExpired(true);
        return setError('Belum berhasil. Periksa koneksi internet, lalu coba lagi.');
      }
      setVerified(true);
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      return setError(
        error.code === 'weak_password'
          ? 'Kata sandi ini mudah ditebak. Pilih yang lain.'
          : error.code === 'same_password'
            ? 'Kata sandi ini sama dengan yang lama. Pilih yang lain.'
            : 'Kata sandi belum tersimpan. Tekan tombolnya sekali lagi.',
      );
    }
    // Perangkat lain yang masih masuk dengan kata sandi lama dikeluarkan.
    await supabase.auth.signOut({ scope: 'others' });
    onDone();
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (rules.some((r) => !r.met)) {
      return setError('Kata sandi belum memenuhi semua syarat di atas.');
    }
    setBusy(true);
    try {
      await submit();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <div aria-hidden className="sarung mb-8 h-24 rounded-2xl" />
      {expired ? (
        <>
          <h1 className="text-3xl font-extrabold tracking-tight">Tautan tidak berlaku</h1>
          <p className="mt-2 text-ink-soft">
            Tautan ini sudah dipakai, sudah lewat 1 jam, atau terpotong saat disalin. Minta admin
            membuatkan tautan baru.
          </p>
          <Button variant="secondary" onClick={onDone} className="mt-6">
            Ke halaman masuk
          </Button>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-extrabold tracking-tight">Buat kata sandi</h1>
          <p className="mt-2 text-ink-soft">
            Untuk masuk ke aplikasi Jaga Malam. Gabungkan beberapa kata dan angka supaya mudah
            diingat, dan jangan beri tahu siapa pun.
          </p>
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <PasswordField
              label="Kata sandi baru"
              name="password"
              autoComplete="new-password"
              aria-describedby="syarat"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <ul id="syarat" className="space-y-1">
              {rules.map(({ label, met }) => (
                <li
                  key={label}
                  className={`flex items-center gap-2 ${met ? 'font-semibold text-daun-strong' : 'text-ink-soft'}`}
                >
                  {met ? (
                    <Check className="size-4" aria-hidden />
                  ) : (
                    <Circle className="size-4" aria-hidden />
                  )}
                  {label}
                  <span className="sr-only">{met ? '(sudah)' : '(belum)'}</span>
                </li>
              ))}
            </ul>
            {error && <Notice tone="danger">{error}</Notice>}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Menyimpan…' : 'Simpan dan masuk'}
            </Button>
          </form>
        </>
      )}
    </main>
  );
}
