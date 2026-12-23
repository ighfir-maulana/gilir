/**
 * Membuat akun pengurus dan tautan masuk sekali pakai.
 *
 * Satu-satunya tempat kunci service role dipakai, dan hanya untuk `generateLink`. Semua izin dan
 * pencatatan dilakukan database dengan identitas pemanggil. Fungsi ini tidak mengirim email:
 * tautan dikembalikan ke admin untuk dikirim lewat WhatsApp.
 */
import { createClient } from '@supabase/supabase-js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const OPTIONS = { auth: { persistSession: false, autoRefreshToken: false } };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const fail = (status: number, error: string) => json(status, { error });

const service = createClient(URL_, SERVICE_KEY, OPTIONS);

async function createLink(type: 'invite' | 'recovery', email: string) {
  const { data, error } = await service.auth.admin.generateLink({ type, email });
  return { token: data?.properties?.hashed_token ?? null, type, error };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (request.method !== 'POST') return fail(405, 'Metode tidak didukung.');

  const authorization = request.headers.get('Authorization') ?? '';
  const { data: auth } = await service.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
  if (!auth?.user) return fail(401, 'Sesi Anda sudah berakhir. Masuk lagi.');

  // Klien ini bertindak sebagai pemanggil, sehingga RLS, izin, dan audit log tetap berlaku.
  const caller = createClient(URL_, SERVICE_KEY, {
    ...OPTIONS,
    accessToken: async () => authorization.replace(/^Bearer\s+/i, ''),
  });
  const { data: isAdmin } = await caller.rpc('is_admin');
  if (isAdmin !== true) return fail(403, 'Hanya admin yang boleh mengelola pengurus.');

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Permintaan tidak terbaca.');
  }

  if (body.action === 'link') {
    const { data: email, error } = await caller.rpc('request_access_link', {
      p_user: body.user_id,
    });
    if (error) return fail(400, error.message);
    const link = await createLink('recovery', email as string);
    if (!link.token) return fail(502, 'Tautan belum bisa dibuat. Coba lagi sebentar lagi.');
    return json(200, { token: link.token, type: link.type });
  }

  if (body.action === 'invite') {
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    const fullName = String(body.full_name ?? '').trim();
    const role = body.role === 'admin' ? 'admin' : body.role === 'operator' ? 'operator' : null;
    // Tanpa sie = sie pemanggil. Boleh tidaknya sie itu diatur pemanggil ditentukan database.
    const section = body.section ?? null;
    if (section !== null && section !== 'security' && section !== 'cleaning')
      return fail(400, 'Sie tidak dikenal.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'Alamat email tidak benar.');
    if (!fullName || fullName.length > 100 || !role)
      return fail(400, 'Nama atau peran belum diisi.');

    // Email yang pernah dipakai (pengurus lama) mendapat tautan pemulihan, bukan undangan baru.
    let link = await createLink('invite', email);
    if (link.error?.code === 'email_exists') link = await createLink('recovery', email);
    if (!link.token) return fail(502, 'Akun belum bisa dibuat. Coba lagi sebentar lagi.');

    // Gagal di sini hanya menyisakan akun tanpa hak akses apa pun; aman untuk diulang.
    const { error } = await caller.rpc('add_staff', {
      p_email: email,
      p_full_name: fullName,
      p_role: role,
      p_section: section,
    });
    if (error) return fail(400, error.message);
    return json(200, { token: link.token, type: link.type });
  }

  return fail(400, 'Permintaan tidak dikenal.');
});
