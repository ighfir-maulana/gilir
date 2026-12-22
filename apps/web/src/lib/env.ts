import { z } from 'zod';

const EnvSchema = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_ANON_KEY: z.string().min(20),
  /** Nama lembaga yang tampil di aplikasi. Tidak ditulis di kode karena jadwal jaga bersifat sensitif. */
  VITE_ORG_NAME: z
    .string()
    .optional()
    .transform((v) => v?.trim() || 'Pondok Pesantren'),
});

const parsed = EnvSchema.safeParse(import.meta.env);
if (!parsed.success) {
  throw new Error(
    'Konfigurasi tidak lengkap: VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY wajib diisi (lihat .env.example).',
  );
}

export const env = parsed.data;
