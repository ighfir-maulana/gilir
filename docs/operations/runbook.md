# Runbook Operasional

## 1. Setup produksi (sekali)

1. Buat akun Supabase, Cloudflare, dan GitHub memakai **email organisasi pondok**, dengan minimal 2 pemilik (NFR-11).
2. Buat proyek Supabase di region **Singapore (`ap-southeast-1`)** (PRV-6).
3. Di dashboard Supabase → Authentication:
   - **Matikan** "Allow new users to sign up" (SEC-1).
   - Panjang kata sandi minimal 12 dengan huruf besar, kecil, dan angka; aktifkan *leaked password protection* (SEC-6).
   - Set *Site URL* ke domain Cloudflare Pages.
4. Terapkan migrasi:
   ```powershell
   supabase link --project-ref <ref>
   supabase db push
   ```
   **Jangan** menjalankan `seed.sql` di produksi.
   Lalu pasang fungsi server untuk menu Pengurus: `supabase functions deploy pengurus`.
5. Buat admin pertama: Authentication → Users → *Add user* → *Create new user*, isi email dan kata sandi kuat, centang *Auto Confirm User*. (Jangan *Invite user*: tautan bawaan Supabase tidak mengarah ke halaman pembuatan kata sandi aplikasi.) Lalu jalankan di SQL Editor:
   ```sql
   insert into public.staff (user_id, full_name, role, section)
   select id, 'Nama Admin', 'admin', 'security' from auth.users where email = 'email@admin';
   ```
   Pengurus berikutnya ditambahkan dari menu **Pengurus** di aplikasi, termasuk admin pertama sie kebersihan: **Tambah pengurus**, lalu pilih sienya.
6. Isi data awal dari aplikasi:
   - Sie ketertiban & keamanan: daftar santri di menu **Santri**, teks pengumuman di menu **Teks WA**.
   - Sie kebersihan: tempat, area, waktu, dan teks pengumuman di menu **Atur**. Piket yang sudah berjalan dicatat di **Riwayat → Catat yang lalu**, supaya giliran pertama tidak mulai dari nol.
7. Cloudflare Pages: hubungkan repo. Build command `pnpm --filter @gilir/web build`, output `apps/web/dist`. Isi env `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (publishable/anon key saja, **jangan** service role), serta `VITE_ORG_NAME` untuk nama lembaga.
8. Perbarui `connect-src` di `apps/web/public/_headers` ke URL proyek Supabase bila perlu.

## 2. Backup dan anti-pause

Kedua workflow ada di [`ops/`](../../ops/README.md) dan dipasang di repositori **privat** terpisah. Artifact di repositori publik bisa diunduh orang lain.

| Secret | Untuk |
|---|---|
| `SUPABASE_DB_URL` | Backup. Tombol **Connect** di dashboard → **Session pooler** (GitHub Actions tidak mendukung koneksi langsung yang memakai IPv6) |
| `BACKUP_AGE_PUBLIC_KEY` | Enkripsi backup. Buat dengan `age-keygen -pq=false -o kunci-privat.txt` (jenis klasik, karena `age` di GitHub Actions belum mengenal kunci `age1pq…`); **kunci privat disimpan offline oleh 2 admin** |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Anti-pause |

## 3. Restore backup (uji tiap 3 bulan)

Pulihkan ke proyek **kosong**, jangan menimpa yang sedang dipakai.

1. Buka backup:
   ```powershell
   age -d -i kunci-privat.txt -o backup.tar.gz gilir-<stamp>.tar.gz.age
   tar -xzf backup.tar.gz
   ```
2. Pasang struktur dari migrasi, bukan dari `schema.sql`, supaya jadwal retensi (pg_cron) ikut terpasang:
   ```powershell
   supabase link --project-ref <ref-baru>
   supabase db push
   ```
3. Muat data dalam satu transaksi. Tabel `shift_definitions` dikosongkan dulu karena sudah diisi migrasi:
   ```powershell
   psql "<db-url-tujuan>" -1 -v ON_ERROR_STOP=1 -c "truncate public.shift_definitions cascade" -f data.sql
   ```
4. Cocokkan jumlah baris tiap tabel, lalu hapus `backup.tar.gz`, `schema.sql`, dan `data.sql`. Isinya data pribadi yang tidak terkunci.

## 4. Serah terima pengurus

Pergantian admin harian dilakukan sendiri oleh admin lewat menu Pengurus: lihat [panduan serah terima](panduan-serah-terima.md). Bagian ini untuk pemegang akun teknis.

**Pemegang akun teknis berganti:** undang pemegang baru di Supabase (Organization → Team), Cloudflare (Manage Account → Members), dan GitHub (Settings → Collaborators); pastikan ia bisa masuk; baru keluarkan yang lama. Serahkan juga kunci privat backup.

**Darurat, tidak ada admin yang bisa masuk:** di SQL Editor Supabase, beri kata sandi sementara:

```sql
update auth.users
set encrypted_password = extensions.crypt('GANTI-dengan-sandi-acak-1', extensions.gen_salt('bf'))
where email = 'email@admin';
```

Pastikan orangnya benar lewat telepon atau tatap muka. Setelah masuk, ia segera mengganti kata sandinya di Pengurus → namanya → "Ganti kata sandi saya". Kalau akunnya sudah tidak aktif, jalankan juga `update public.staff set is_active = true, role = 'admin' where user_id = (select id from auth.users where email = 'email@admin');`

**Batas yang disengaja:** sesama admin setara, jadi seorang admin bisa membuat tautan masuk untuk admin lain. Setiap pembuatan tautan tercatat di Riwayat beserta pembuatnya.

### Pindah proyek atau region

Region proyek Supabase tidak bisa diubah; buat proyek baru lalu salin.

1. `supabase link --project-ref <baru>`, `supabase db push`, `supabase functions deploy pengurus`.
2. Tutup pendaftaran publik dan samakan aturan kata sandi serta *Site URL* **sebelum** situs diarahkan.
3. Salin data: `supabase db dump --linked --project-ref <lama> --data-only -s auth,public` (cukup `auth.users` dan `auth.identities` dari skema auth), muat dalam satu transaksi, lalu bandingkan `md5` isi tiap tabel di kedua proyek.
4. Build dan deploy web dengan URL dan kunci baru; perbarui GitHub Secrets. Hapus berkas salinan, dan hapus proyek lama setelah yakin.

## 5. Permintaan subjek data (PRV-5)

Koreksi nama: ubah di menu Santri. Penghapusan: tandai alumni. Data dianonimkan otomatis 12 bulan kemudian; untuk penghapusan segera, admin menjalankan `update students set nickname = 'Alumni-…', full_name = null where id = …`. Semua perubahan tercatat di audit log.

## 6. Memperbarui aplikasi

Baca [CHANGELOG](../../CHANGELOG.md) dulu, lalu kerjakan berurutan saat pengurus tidak sedang memakai aplikasi.

1. **Cadangkan** data, dan pastikan berkasnya bisa dibuka (bagian 3, langkah 1).
2. Ambil versi terbaru, lalu periksa di komputer sendiri: `pnpm install`, `pnpm check`, dan `supabase test db`.
3. Perbarui database. Lihat dulu daftar migrasi yang akan dijalankan:
   ```powershell
   supabase db push --dry-run
   supabase db push
   ```
4. Kalau isi `supabase/functions/` berubah: `supabase functions deploy pengurus`.
5. **Segera** setelah itu, terbitkan web. Versi web lama bisa menolak menyimpan bila fungsi databasenya sudah berganti. Dengan Cloudflare Pages yang terhubung ke repo, penerbitan berjalan otomatis saat `main` berubah, jadi kerjakan langkah 3 sebelum menggabungkan perubahan ke `main`.
6. Buka aplikasinya, masuk, dan pastikan Beranda tampil. Pengurus cukup memuat ulang halaman.

Migrasi tidak bisa dibatalkan dengan perintah. Kalau hasilnya salah, pulihkan backup ke proyek kosong (bagian 3).
