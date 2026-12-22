import { useState, type FormEvent } from 'react';
import { Button, Field, Notice, PasswordField, useDocumentTitle } from '@/components/ui';
import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';

export function LoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useDocumentTitle('Masuk');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')),
      password: String(form.get('password')),
    });
    setBusy(false);
    // Pesan sama untuk email/kata sandi salah agar tidak membocorkan akun yang ada.
    if (error) {
      setError(
        error.code === 'invalid_credentials'
          ? 'Email atau kata sandi salah. Tekan "Lihat" untuk memeriksa ketikan Anda.'
          : error.status === 429
            ? 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.'
            : 'Belum bisa masuk. Periksa koneksi internet, lalu coba lagi.',
      );
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <div aria-hidden className="sarung mb-8 h-24 rounded-2xl" />
      <h1 className="text-3xl font-extrabold tracking-tight">Jaga Malam</h1>
      <p className="mt-1 text-ink-soft">{env.VITE_ORG_NAME}. Khusus pengurus.</p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="username" required />
        <PasswordField label="Kata sandi" name="password" />
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Masuk…' : 'Masuk'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-ink-soft">
        Lupa kata sandi atau belum punya akun? Minta tautan masuk kepada admin lain di pondok.
      </p>
    </main>
  );
}
