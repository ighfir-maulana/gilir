import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { env } from './env';
import { friendly } from './friendly';

/** Klien tunggal. Hanya anon key yang boleh ada di frontend (SEC-8); keamanan dijaga RLS. */
export const supabase = createClient<Database>(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Mengubah error Supabase/Postgres menjadi pesan yang bisa ditampilkan ke pengurus. */
export function toUserMessage(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    if ('code' in error && error.code === '42501')
      return 'Anda tidak punya izin untuk tindakan ini.';
    return friendly(error.message);
  }
  return 'Terjadi kesalahan. Periksa koneksi lalu coba lagi.';
}

/**
 * Mengembalikan data atau melempar pesan yang ramah. Supabase selalu mengisi `data` saat sukses
 * untuk query daftar; untuk RPC `void` nilainya null dan memang tidak dipakai.
 */
export function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw new Error(toUserMessage(result.error));
  return result.data as T;
}
