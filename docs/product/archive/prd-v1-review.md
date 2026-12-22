# Review Kritis PRD — Sistem Piket Jaga Malam Pondok Pesantren

> Dokumen yang direview: `prd-v1.md`
> Tanggal review: 21 Desember 2026
> Acuan: UU No. 27/2022 tentang Pelindungan Data Pribadi (UU PDP), prinsip GDPR (sebagai pembanding), OWASP ASVS 4.0 / OWASP Top 10, ISO/IEC 25010 (kualitas perangkat lunak), WCAG 2.2 AA, ISO 8601 (tanggal/waktu), prinsip Clean Code / SOLID, dokumentasi resmi Supabase.

Tingkat keparahan: 🔴 **Kritis** (harus diperbaiki sebelum coding) · 🟠 **Tinggi** · 🟡 **Sedang** · 🔵 **Rendah / saran**

---

## 0. Ringkasan Eksekutif

PRD ini **sudah bagus untuk ukuran proyek internal**: tujuannya jelas, skalanya realistis, sudah memikirkan privasi (view publik, template admin-only), dan memilih stack gratis yang masuk akal. Namun ada **5 masalah kritis** yang, jika tidak diperbaiki sebelum coding, akan menyebabkan sistem tidak adil, tidak aman, atau kehilangan data:

| # | Masalah | Dampak |
|---|---|---|
| 1 | 🔴 **Algoritma rotasi cacat secara matematis** (dibuktikan lewat simulasi) | Setiap santri jaga **3 malam berturut-turut lalu libur 17 malam** — bukan rotasi adil yang dimaksud |
| 2 | 🔴 **RLS `authenticated` = admin** | Siapa pun yang bisa sign-up di Supabase Auth langsung mendapat akses CRUD penuh |
| 3 | 🔴 **View publik di Supabase bypass RLS** secara default | Rawan kebocoran kolom/tabel lain; desain view perlu diubah |
| 4 | 🔴 **State turunan disimpan manual** (`shift_terakhir`, `total_jaga`) | Edit/hapus/regenerate jadwal → data rotasi rusak permanen |
| 5 | 🔴 **Risiko free tier tidak dimitigasi** | Proyek Supabase free di-*pause* bila tidak aktif ±7 hari & **tanpa backup otomatis** |

Selain itu terdapat celah di aspek privasi (data anak/santri di bawah umur, data kesehatan "sakit"), definisi tanggal lintas tengah malam, kebutuhan non-fungsional yang belum ada sama sekali, dan kriteria penerimaan yang belum terukur.

---

## 1. Algoritma Rotasi & Keadilan 🔴

### 1.1 Bukti simulasi: algoritma menghasilkan pola "3 malam beruntun"

Saya mensimulasikan pseudocode Bagian 7 persis seperti tertulis (38 santri, semua mulai `NULL`, 60 hari, mode acak OFF):

```
ukuran pool [shift1, shift2, shift3] hari 1–8 : (38,0,0) (34,2,2) (34,2,2) (34,2,2) ...
ukuran pool hari 53–60                       : (34,2,2) (34,2,2) ... (tidak pernah seimbang)
distribusi jeda antar-jaga                   : 1 hari → 236 kali, 17 hari → 86 kali
contoh santri #0 jaga pada hari              : 1,2,3, 20,21,22, 39,40,41, 58,59,60
total_jaga min/max setelah 60 hari           : 9 / 12
```

**Penyebab:** aturan "target shift = shift_terakhir + 1" ditambah "prioritas paling lama tidak jaga" membuat santri yang kemarin jaga Shift 1 menjadi **satu-satunya** isi pool Shift 2 hari ini, dan pool Shift 3 besok. Pool tidak pernah seimbang (34/2/2), sehingga orang yang sama terkunci 3 malam berturut-turut. Ini bertentangan dengan tujuan "keadilan" dan berbahaya bagi kesehatan/belajar santri (kurang tidur 3 hari beruntun).

Klaim PRD "siklus penuh ≈ 6,33 hari" juga keliru: yang terjadi adalah siklus 19 hari dengan beban terkonsentrasi.

### 1.2 Saran desain algoritma (dua tahap: *siapa* lalu *shift apa*)

Pisahkan dua keputusan yang di PRD tercampur:

1. **Tahap Seleksi (siapa yang jaga malam ini) — keadilan beban.**
   Ambil 6 santri eligible dengan prioritas `tanggal_jaga_terakhir ASC NULLS FIRST, total_jaga ASC, tie-breaker stabil (id/urutan)`. Ini menjamin jeda merata (~6–7 hari untuk 38 orang) dan selisih `total_jaga` maksimal 1.
2. **Tahap Penempatan (shift berapa) — rotasi 1→2→3→1.**
   Dari 6 orang terpilih, tempatkan ke 3 shift × 2 slot dengan **meminimalkan biaya** (assignment problem). Biaya = 0 jika shift = target rotasinya, besar jika melanggar; tambahkan penalti untuk pasangan berulang. Untuk 6 orang, cukup brute-force (6!/(2!2!2!) = 90 kombinasi) — sederhana, deterministik, mudah dites.
3. **Mode Acak** cukup mengacak urutan di antara kandidat dengan biaya sama (tie), menggunakan **seed yang disimpan** di `jadwal_harian.seed` agar hasil bisa direproduksi/diaudit.

Alternatif yang lebih sederhana lagi: **antrean tetap (round-robin) dengan offset shift** — urutan santri diurutkan sekali; hari ke-*d* mengambil indeks `6d … 6d+5`, dan shift ditentukan `(putaran + posisi) mod 3`. Karena 38 tidak habis dibagi 6, putaran bergeser alami sehingga tiap orang bergilir shift. Kelemahannya: kurang fleksibel terhadap izin/santri baru.

### 1.3 Hal yang belum terdefinisi di algoritma

| Item | Masalah | Saran |
|---|---|---|
| "Pasangan berulang berturut-turut" | Ambigu: berturut-turut per hari? per putaran? | Definisikan: "pasangan yang sama tidak boleh terjadi dalam *K* penugasan terakhir masing-masing" (mis. K=3) |
| Anti-repeat di mode OFF | Bertentangan dengan "FIFO murni" | Tegaskan prioritas: Keadilan beban > Rotasi shift > Anti-repeat pasangan > Acak |
| `N <= 6` pada mode acak | Angka ajaib tanpa dasar | Jadikan konstanta terkonfigurasi atau hapus (lihat 1.2) |
| Fallback "pool lain" | "Prioritaskan yang tidak mengubah rotasi mayoritas" tidak bisa diimplementasi | Dengan model biaya (1.2) fallback terjadi otomatis dan terukur |
| Santri eligible < 6 | Tidak ada perilaku | Generator harus mengembalikan error/peringatan eksplisit, admin isi manual |
| `baru_masuk` "prioritas paling awal" | Santri baru langsung jaga malam pertama; tidak adil bagi yang lama? | Pilihan: masukkan dengan `tanggal_jaga_terakhir` = hari ini (masuk antrean belakang) atau setelah masa orientasi N hari. Putuskan dengan pengurus |
| Panjang shift tidak sama | Shift 3 (02.00–Subuh) di Jawa Timur ±1j50m–2j30m, bergantung musim; Shift 1&2 = 2j30m | Putuskan apakah "keadilan" dihitung per malam atau per jam; tetapkan jam Subuh (statis/tabel bulanan) |
| Swap manual | Dampak swap terhadap rotasi tidak didefinisikan | Rotasi dihitung dari jadwal *final yang dipublikasikan*, bukan draft |
| Ketidakhadiran nyata | Santri dijadwalkan tapi tidak hadir/diganti | Tambahkan status kehadiran (`hadir`, `diganti_oleh`, `absen`) agar statistik adil |

### 1.4 Kriteria keadilan yang terukur (usulan untuk acceptance test)

Setelah simulasi 90 hari dengan 38 santri aktif:
- Selisih `total_jaga` antar santri aktif **≤ 1**.
- Tidak ada santri jaga **2 malam berturut-turut** (kecuali eligible < 6).
- Pelanggaran urutan rotasi shift **≤ 5%** penugasan, dan tidak ada yang mendapat shift yang sama 2 kali berturut-turut.
- Pasangan identik tidak terulang dalam 3 putaran terakhir.

---

## 2. Keamanan 🔴

### 2.1 `authenticated` ≠ admin (Kritis)
Di Supabase, role `authenticated` diberikan ke **siapa saja yang berhasil login**, dan secara default **sign-up publik aktif** (endpoint `/auth/v1/signup` dapat dipanggil langsung meskipun UI tidak menyediakan form). Dengan policy di Bagian 4, orang luar bisa mendaftar sendiri lalu mengubah/menghapus semua data.

**Saran:**
- Matikan *Allow new users to sign up* di dashboard Supabase; akun pengurus dibuat lewat *invite*.
- Policy RLS berbasis peran eksplisit, misal tabel `admin_users(user_id)` atau klaim `app_metadata.role = 'admin'` (tidak bisa diubah user sendiri, berbeda dengan `user_metadata`):
  ```sql
  create policy admin_all on santri for all to authenticated
    using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
  ```
- Pertimbangkan dua peran: `admin` (kelola santri & template) dan `operator` (generate & publish).

### 2.2 View publik & RLS (Kritis)
View PostgreSQL di Supabase secara default dijalankan dengan hak **pemilik view** (`postgres`), sehingga **mengabaikan RLS** tabel di bawahnya. Supabase Security Advisor menandai ini sebagai *security definer view*. Ada dua jebakan:
- Jika `security_invoker = true` dipakai, `anon` butuh `SELECT` ke tabel `santri` → kolom lain (`nama_lengkap`, `status`, catatan) ikut terbuka bila tidak dibatasi.
- Jika tetap default, view aman *hanya* selama definisinya benar; tidak ada lapisan pertahanan kedua.

**Saran (pilih satu, dokumentasikan alasannya):**
- (a) Tabel denormal khusus publik `jadwal_publik(tanggal, shift, slot, nama_tampil)` yang **diisi saat publish** oleh fungsi; `anon` hanya `SELECT` tabel itu. Paling sederhana & paling aman (prinsip *least privilege*, juga snapshot nama tidak berubah bila santri di-rename).
- (b) Fungsi `rpc get_jadwal_publik(dari date, sampai date)` `SECURITY DEFINER` dengan `search_path` dikunci dan rentang tanggal dibatasi.
- Cabut semua grant default: `revoke all on all tables in schema public from anon;` lalu beri grant eksplisit.
- Hapus `ORDER BY` dari definisi view (pengurutan di query klien).

### 2.3 Operasi generate & publish harus atomik di server
PRD menyiratkan algoritma berjalan di frontend lalu menulis banyak tabel. Risiko: race condition (2 pengurus generate bersamaan), data setengah tersimpan bila koneksi putus, dan logika bisnis bisa dimanipulasi dari browser.
**Saran:** `publish` dijalankan sebagai **satu fungsi Postgres (RPC) dalam satu transaksi** dengan `pg_advisory_xact_lock` atau `SELECT … FOR UPDATE`; validasi invarian di database (6 orang, 2 per shift, santri eligible, tanggal belum terkunci).

### 2.4 Autentikasi & sesi
- Aktifkan **MFA TOTP** (didukung Supabase) minimal untuk peran admin.
- Kebijakan kata sandi (panjang ≥ 12, cek kebocoran — fitur *leaked password protection*).
- Satu akun per pengurus (jangan akun bersama) agar audit log bermakna.
- Prosedur **serah terima pengurus** (pergantian periode kepengurusan): cabut akses, rotasi akun.

### 2.5 Hardening web (OWASP)
- Header keamanan via `_headers` Cloudflare Pages: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `X-Frame-Options: DENY`/`frame-ancestors 'none'`, HSTS.
- `<meta robots noindex>` **bukan kontrol akses** — tambahkan juga header `X-Robots-Tag: noindex, nofollow` dan `robots.txt`; pahami bahwa halaman tetap terbuka bagi siapa pun yang tahu URL.
- Anon key Supabase memang publik; keamanan sepenuhnya bergantung pada RLS → wajib ada **tes otomatis RLS** (lihat §7).
- Rate limiting pada endpoint login (bawaan Supabase, verifikasi konfigurasinya).

---

## 3. Privasi & Perlindungan Data (UU PDP) 🟠

### 3.1 Klasifikasi data
| Data | Kategori | Catatan |
|---|---|---|
| Nama panggilan, nama lengkap | Data pribadi umum | |
| Jadwal jaga (siapa, kapan, malam hari) | Data pribadi + **informasi keamanan fisik** | Memberi tahu orang luar jam & orang yang berjaga |
| Status `sakit` | **Data kesehatan = data pribadi spesifik** (UU PDP Pasal 4 ayat 2) | Butuh perlindungan lebih ketat |
| Kolom `catatan` (teks bebas) | Berpotensi berisi data sensitif | Risiko tak terkendali |
| Santri di bawah 18 tahun (jika ada) | **Data anak** (UU PDP Pasal 25) | Butuh persetujuan orang tua/wali |

### 3.2 Saran
1. **Minimisasi data:** halaman publik cukup `nama_panggilan` (sudah benar). Pertimbangkan apakah perlu publik total, atau dilindungi **kode akses bersama sederhana / tautan rahasia** yang dibagikan di grup WA — mengurangi risiko orang luar memetakan penjaga malam.
2. **Batasi jendela waktu publik:** misalnya hanya H-1 s.d. H+7; riwayat lama tidak bisa ditelusuri publik.
3. **Gabungkan `cuti/izin/sakit`** di level yang dilihat sebagian besar admin menjadi `tidak_tersedia` + `alasan` opsional yang dibatasi; atau jangan simpan alasan kesehatan sama sekali (cukup "izin").
4. Hapus/batasi kolom `catatan` bebas, atau beri peringatan UI "jangan tulis data kesehatan/sensitif".
5. **Kebijakan retensi:** misalnya detail jadwal > 12 bulan dianonimkan/diagregasi; santri keluar → status `alumni`, data dihapus/dianonimkan setelah N bulan.
6. **Pemberitahuan privasi** singkat di halaman publik & persetujuan/pemberitahuan ke santri/wali (dasar pemrosesan: kepentingan sah lembaga untuk pengelolaan asrama).
7. **Lokasi data:** Supabase memungkinkan memilih region (mis. Singapore `ap-southeast-1`) — catat sebagai keputusan (transfer data lintas negara, UU PDP Pasal 56).
8. **Hak subjek data:** prosedur sederhana untuk koreksi/hapus data atas permintaan santri/wali.
9. **Template WA** berisi detail operasional sensitif (gerbang, kunci) yang akhirnya tetap tersebar di grup WA. Catat di *threat model* bahwa batas privasi sebenarnya adalah grup WA; sistem hanya mencegah kebocoran via web.

---

## 4. Model Data & Skema Database 🔴/🟠

### 4.1 Masalah utama: data turunan disimpan sebagai sumber kebenaran 🔴
`shift_terakhir`, `tanggal_jaga_terakhir`, `total_jaga` di tabel `santri` adalah **turunan** dari `jadwal_detail`. Jika admin mengedit/menghapus jadwal lama, men-generate ulang tanggal yang sama, atau unpublish, nilai-nilai ini tidak konsisten dan **tidak ada cara memulihkannya** (tidak ada definisi kapan nilai ini diperbarui: saat draft? saat publish?).

**Saran:** jadikan `jadwal_detail` (yang dipublikasikan) **satu-satunya sumber kebenaran**, lalu hitung statistik lewat view/fungsi:
```sql
create view v_statistik_santri as
select s.id,
       max(j.tanggal)                                   as tanggal_jaga_terakhir,
       (array_agg(d.shift order by j.tanggal desc))[1]  as shift_terakhir,
       count(d.*)                                       as total_jaga
from santri s
left join jadwal_detail d on d.santri_id = s.id
left join jadwal_harian j on j.id = d.jadwal_id and j.status = 'published'
group by s.id;
```
Dengan 38 santri × 6/hari, data 10 tahun ≈ 22.000 baris — performanya tidak masalah. Bila perlu cache, gunakan materialized view yang di-refresh di fungsi publish.

### 4.2 Perbaikan skema lain
| Temuan | Saran |
|---|---|
| `log_perubahan` disebut di §4 tetapi **tidak didefinisikan** | Definisikan `audit_log(id, actor_id, aksi, tabel, row_id, data_lama jsonb, data_baru jsonb, created_at)` diisi oleh trigger (bukan oleh frontend) |
| Tidak ada konstrain "tepat 2 orang per shift" | Tambah kolom `slot SMALLINT CHECK (slot IN (1,2))` + `UNIQUE (jadwal_id, shift, slot)` |
| `is_published` boolean | Ganti `status` (`draft`,`published`,`archived`) + `published_at`, `published_by`; draft sebaiknya disimpan agar tidak hilang saat refresh |
| `status` santri campur aduk siklus hidup & ketersediaan | Pisahkan: `status_keanggotaan` (`aktif`, `alumni`/`keluar`) dan tabel `ketidaktersediaan(santri_id, mulai, selesai, jenis)` dengan rentang tanggal → otomatis kembali aktif, bisa izin di masa depan, ada riwayat |
| `baru_masuk` redundan dengan `shift_terakhir IS NULL` | Hapus status ini; "baru" diturunkan dari tidak adanya riwayat / `tanggal_masuk` |
| Tidak ada santri keluar | `santri_id REFERENCES santri` tanpa `ON DELETE` → hapus santri gagal/merusak riwayat. Gunakan *soft delete* (`deleted_at` / status `alumni`) |
| `pengaturan_template.id INT DEFAULT 1` | Tambah `CHECK (id = 1)` agar benar-benar singleton; atau gunakan satu kolom `body TEXT` dengan placeholder (`{{tanggal}}`, `{{shift1}}`) agar fleksibel |
| Tidak ada `updated_at`, `created_by`, `updated_by` | Tambahkan di semua tabel + trigger `updated_at` |
| `created_at` nullable | `NOT NULL DEFAULT now()` |
| `CHECK` teks untuk enum | Gunakan Postgres `ENUM` atau tabel referensi (lebih mudah dikelola via migrasi) |
| Jam shift hardcoded di dokumen | Tabel `shift_definisi(no, label, jam_mulai, jam_selesai)` agar bisa berubah (Ramadan, libur) |
| Tidak ada jejak acak | `jadwal_harian.seed`, `algoritma_versi` untuk reprodusibilitas & audit |
| Penamaan campur (Indonesia/Inggris) | Tetapkan konvensi: misal identifier kode & DB dalam bahasa Inggris (`students`, `duty_schedules`), label UI bahasa Indonesia, plus **glosarium** di PRD |
| Tidak ada index | Index `jadwal_detail(santri_id)`, `jadwal_harian(tanggal)` (UNIQUE sudah membuat index) |
| Tidak ada migrasi | Skema dikelola via **Supabase CLI migrations** di repo, bukan klik di dashboard |

### 4.3 Waktu & tanggal 🟠
- Shift 2 dan 3 **melewati tengah malam**. Definisikan: `tanggal` = "malam dari tanggal X" (shift 3 tanggal 20 sebenarnya terjadi tanggal 21 dini hari). Tampilkan di UI sebagai "Malam Minggu, 20 Des → Senin dini hari".
- Tetapkan zona waktu tunggal **`Asia/Jakarta` (WIB)** di semua lapisan; "hari ini" dihitung di WIB, bukan zona perangkat/server (Cloudflare & Supabase berjalan di UTC).
- Simpan `DATE` untuk tanggal malam, dan `TIMESTAMPTZ` untuk semua timestamp; format pertukaran data ISO 8601.

---

## 5. Kebutuhan Fungsional yang Belum Ada 🟠

1. **Generate multi-hari / mingguan.** PRD menyebut publik melihat jadwal mingguan, tapi generator hanya per hari. Generate seminggu sekaligus harus mensimulasikan hari sebelumnya secara berantai.
2. **Siklus hidup jadwal:** edit setelah publish, unpublish, koreksi, dan **penguncian** tanggal yang sudah lewat. Apa yang terjadi bila jadwal hari ini diubah setelah ada yang sudah jaga?
3. **Hari libur / pengecualian:** libur pondok, mudik, Ramadan (jam berubah, sahur), malam tanpa jaga, kebutuhan jaga berbeda (mis. 3 orang/shift saat acara).
4. **Kehadiran & penggantian** (lihat §1.3) dan rekap: siapa sering absen, siapa sering menggantikan.
5. **Laporan keadilan** di dashboard: distribusi `total_jaga`, histogram shift per santri, jeda rata-rata — transparansi meningkatkan kepercayaan santri.
6. **Ekspor** (CSV/PDF/gambar) untuk ditempel di papan pengumuman.
7. **Definisi "Tukar":** tukar antar-shift di hari yang sama? ganti dengan santri yang tidak terjadwal? Perlu validasi (tidak boleh santri sama dua kali, santri tidak tersedia).
8. **Template WA:** spesifikasi placeholder, pratinjau, fallback salin manual bila Clipboard API gagal (Clipboard API butuh HTTPS & gesture pengguna; beberapa WebView in-app tidak mendukung). Catatan: teks Arab di clipboard aman sebagai Unicode biasa, tetapi uji tampilan di WA Android/iOS; hindari karakter kontrol arah (RLM/LRM) yang tidak perlu.
9. **Manajemen akun pengurus** (undang, cabut, reset) — saat ini tidak ada.
10. **Impor awal data santri** (CSV) dan **inisialisasi `shift_terakhir`** dari jadwal manual yang selama ini berjalan, agar transisi tidak membuat semua orang mulai dari Shift 1 (lihat hasil simulasi hari 1: pool 38/0/0).

---

## 6. Kebutuhan Non-Fungsional (belum ada sama sekali) 🟠

Usulan bagian baru, dipetakan ke ISO/IEC 25010:

| Atribut | Target usulan |
|---|---|
| **Kinerja** | Halaman publik LCP < 2,5 s di 3G/4G ponsel kelas bawah; bundle JS awal < 150 KB gz; generate < 1 s |
| **Ketersediaan** | Best-effort free tier; halaman publik tetap tampil (cache/PWA) bila Supabase down, dengan label "data terakhir diperbarui …" |
| **Aksesibilitas** | WCAG 2.2 AA: kontras, ukuran target sentuh ≥ 24px, navigasi keyboard, label ARIA, `lang="id"` (dan `lang="ar" dir="rtl"` untuk teks Arab) |
| **Kompatibilitas** | Chrome Android 2 versi terakhir, Safari iOS 16+, WebView in-app WhatsApp |
| **Keamanan** | OWASP ASVS Level 1 minimum, Level 2 untuk area admin |
| **Privasi** | Sesuai §3; tidak ada analytics pihak ketiga/cookie pelacak di halaman publik |
| **Pemeliharaan** | Lihat §7 |
| **Backup & DR** | RPO ≤ 24 jam, RTO ≤ 1 hari; backup harian terenkripsi |
| **Observabilitas** | Log error frontend (mis. Sentry free tier, tanpa PII) + audit log admin |
| **Lokalisasi** | Bahasa Indonesia, format tanggal `id-ID`, angka jam `21.00` |

### 6.1 Risiko "Gratis Jangka Panjang" 🔴
| Risiko | Mitigasi |
|---|---|
| Proyek Supabase Free **di-pause setelah ±7 hari tidak aktif** (misal saat libur pondok) | Cron GitHub Actions/Cloudflare Cron Trigger yang melakukan query ringan harian; dokumentasikan cara *restore* |
| Free tier **tidak ada backup otomatis yang bisa diunduh / PITR** | GitHub Actions terjadwal `pg_dump` → simpan terenkripsi (age/GPG) ke repo privat atau Cloudflare R2 (free 10 GB); uji restore berkala |
| Batas & kebijakan free tier bisa berubah | Hindari fitur proprietary berlebihan; skema = SQL standar + migrasi di repo → bisa pindah ke Postgres lain (Neon, self-host) |
| Ketergantungan pada satu orang (bus factor) | Akun organisasi (bukan email pribadi), dokumentasi runbook, minimal 2 pemilik akun |
| Vercel Hobby melarang penggunaan komersial | Tidak relevan untuk pondok, tapi Cloudflare Pages tetap pilihan utama yang tepat |

> Catatan: angka batas free tier (500 MB DB, kebijakan pause) harus diverifikasi ulang pada dokumentasi resmi saat implementasi karena dapat berubah.

---

## 7. Standar Kode, Arsitektur & Kualitas

### 7.1 Arsitektur yang disarankan
```
apps/web            React + Vite + TS (UI saja, tanpa logika bisnis inti)
packages/scheduler  Fungsi MURNI generateSchedule(input, rng, config) → output
supabase/migrations Skema, RLS, fungsi RPC (publish atomik), trigger audit
supabase/tests      Tes RLS (pgTAP)
```
- **Algoritma sebagai fungsi murni** (tanpa I/O, tanpa `Date.now()`/`Math.random()` langsung; jam & RNG di-*inject*) → mudah dites, deterministik, bisa dipakai di frontend (pratinjau) dan diverifikasi ulang di server.
- **Validasi input** dengan skema (mis. Zod) di batas sistem; tipe DB di-generate (`supabase gen types typescript`).
- Pisahkan lapisan: UI → hooks/service → repository (Supabase client). Hindari panggilan Supabase tersebar di komponen.

### 7.2 Praktik clean code & tooling
- TypeScript `strict: true`, ESLint + Prettier, aturan import, tanpa `any`.
- **Conventional Commits**, Semantic Versioning, `CHANGELOG.md`, branch protection di `main`.
- CI (GitHub Actions): lint → typecheck → unit test → tes RLS → build → deploy preview.
- Dependabot/Renovate + `npm audit`; kunci versi (lockfile).
- ADR (Architecture Decision Record) untuk keputusan besar (pilihan algoritma, view vs tabel publik, region data).
- Pertimbangkan mengganti `date-fns` dengan `Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta' })` (bawaan browser, 0 KB) — atau `date-fns-tz` jika aritmetika zona waktu diperlukan.

### 7.3 Strategi pengujian
| Level | Isi |
|---|---|
| Unit | Fungsi target shift, pengurutan prioritas, anti-repeat, kasus tepi (eligible < 6, semua `NULL`, satu pool kosong) |
| **Property-based** (fast-check) | Simulasi 365 hari dengan izin acak → invarian §1.4 selalu terpenuhi |
| Basis data | **pgTAP**: `anon` tidak bisa membaca `santri`/`pengaturan_template`; user non-admin tidak bisa menulis; publish atomik |
| E2E | Playwright: login admin, generate, swap, publish, salin WA, halaman publik di viewport ponsel |
| Aksesibilitas | axe-core di E2E |

---

## 8. UX & Konten

- Wireframe publik bagus dan sederhana. Tambahkan: tombol **"Hari ini"**, penanda "malam ini/besok", status "belum dipublikasikan" bila kosong, dan waktu terakhir diperbarui.
- Fitur **"Cari nama saya"** / tampilan "jadwal saya berikutnya" sangat membantu santri (tetap tanpa login, cukup filter klien).
- Dashboard admin: tampilkan **alasan** di balik draft (mis. "Budi: target Shift 2, terakhir jaga 7 hari lalu") dan **peringatan** pelanggaran rotasi/pasangan berulang — membuat algoritma transparan dan mengurangi swap manual.
- Konfirmasi sebelum publish & sebelum menimpa jadwal yang sudah ada.
- PWA (installable, cache offline) cocok untuk santri yang membuka dari WA.
- Header "Minggu 20 Desember 2026" — sudah benar (20 Des 2026 jatuh hari Minggu); pastikan dihasilkan dari zona WIB.

---

## 9. Kritik terhadap Struktur Dokumen PRD

PRD saat ini bercampur antara *kebutuhan* (apa) dan *solusi* (bagaimana: SQL, pseudocode). Untuk standar PRD yang baik, tambahkan/ubah:

1. **Latar belakang & masalah saat ini** (bagaimana jadwal dibuat sekarang, apa sakitnya) dan **metrik keberhasilan** (mis. waktu pengurus membuat jadwal turun dari X menit ke < 2 menit; komplain ketidakadilan = 0).
2. **Persona & user stories** dengan format "Sebagai … saya ingin … agar …" + kriteria penerimaan Given/When/Then.
3. **Ruang lingkup & non-goals** eksplisit (mis. tidak ada login santri, tidak ada notifikasi otomatis di v1, tidak ada integrasi WA API).
4. **Asumsi & batasan** (jumlah santri min/max, hanya santri laki-laki, satu lokasi).
5. **Aturan bisnis bernomor** (BR-01, BR-02 …) yang bisa dirujuk dari tes.
6. **Prioritas MoSCoW** dan rilis bertahap (MVP → v1.1).
7. **Glosarium** (pool, putaran, rotasi, pasangan berulang, publish).
8. **Risiko & mitigasi**, **stakeholder & pemilik keputusan**, **pertanyaan terbuka**.
9. Pindahkan SQL & pseudocode ke dokumen desain teknis/ADR terpisah.
10. Riwayat versi dokumen.

---

## 10. Pertanyaan Terbuka untuk Pengurus (perlu dijawab sebelum coding)

1. Apakah "adil" berarti jumlah malam sama, atau juga jumlah tiap jenis shift sama (Shift 3 dianggap lebih berat)?
2. Bolehkah santri jaga dua malam berturut-turut dalam kondisi apa pun?
3. Santri baru: langsung masuk antrean, atau ada masa orientasi?
4. Apakah ada santri di bawah 18 tahun? (menentukan kebutuhan persetujuan wali)
5. Apakah jadwal publik perlu benar-benar terbuka untuk umum, atau cukup untuk anggota grup WA (tautan/kode akses)?
6. Berapa hari ke depan jadwal biasanya diumumkan? Kapan jadwal dianggap final/terkunci?
7. Bagaimana aturan Ramadan, libur pondok, dan acara khusus?
8. Siapa saja pengurus yang perlu akses, dan siapa pemilik akun Supabase/Cloudflare?
9. Apakah perlu mencatat kehadiran aktual?
10. Pasangan "berulang" dihitung dalam berapa putaran terakhir?

---

### 10.1 Keputusan yang sudah dijawab (21 Des 2026)

| # | Jawaban | Konsekuensi desain |
|---|---|---|
| 1 | Berat atau tidaknya Shift 3 tergantung orangnya | **Tidak ada bobot per shift.** Adil = jumlah malam sama (selisih `total_jaga` ≤ 1). Rotasi 1→2→3 tetap dijalankan agar tiap orang merasakan semua shift secara merata. Preferensi pribadi tidak dimodelkan di v1; cukup lewat swap manual oleh admin. |
| 2 | Tidak boleh jaga 2 malam berturut-turut | **Aturan keras (BR):** santri yang jaga pada malam H-1 tidak eligible untuk malam H. Swap manual juga harus ditolak bila melanggar. Jika kandidat eligible < 6, generator berhenti dengan error yang jelas, tidak melanggar diam-diam. Pada generate multi-hari, aturan berlaku berantai. |
| 3 | Halaman publik tidak wajib; prioritas = alat admin untuk broadcast di grup WA | **Halaman publik dikeluarkan dari MVP.** Role `anon` tidak diberi akses apa pun, sehingga view publik, `noindex`, dan risiko pemetaan penjaga malam (§2.2, §3) hilang. Sistem menjadi aplikasi admin saja. Fokus MVP: generate → tinjau/swap → salin format WA. Halaman publik (bila nanti diperlukan) masuk P2 dengan opsi §2.2(a). |
| 4 | Santri baru langsung kebagian jaga begitu dimasukkan ke database | Santri tanpa riwayat (`tanggal_jaga_terakhir` NULL) berada **paling depan** antrean dan target rotasinya Shift 1. Tidak perlu status `baru_masuk`; status "baru" cukup diturunkan dari tidak adanya riwayat. Catatan: bila banyak santri baru masuk bersamaan (misal 10 orang), mereka akan mengisi 1–2 malam pertama. Ini sesuai keinginan. |
| 5 | Saat ini belum ada santri di bawah umur, tetapi ke depan mungkin ada (pondok terbuka untuk pelajar) | **Privacy by design:** tidak menyimpan tanggal lahir/umur di v1 (minimisasi data). Siapkan kebijakan & catatan desain agar nanti bisa ditambah penanda `perlu_persetujuan_wali` dan prosedur persetujuan orang tua/wali (UU PDP Pasal 25) tanpa mengubah arsitektur. Karena halaman publik ditiadakan, eksposur data sudah minimal. |
| 6 | Ramadan sama seperti biasa; libur pondok jadi fitur masa depan | Tidak ada mode khusus Ramadan. **Libur pondok masuk backlog P2.** Skema v1 tidak perlu berubah karena jadwal tetap dibuat per tanggal; nanti cukup ditambah tabel `hari_libur` yang dilewati generator. |

## 11. Prioritas Tindak Lanjut

| Prioritas | Tindakan |
|---|---|
| **P0 – sebelum coding** | Desain ulang algoritma (§1.2) + kriteria terukur (§1.4) + aturan keras "tidak boleh 2 malam beruntun"; RLS berbasis peran & matikan sign-up (§2.1); `anon` tanpa akses (publik ditunda, §10.1); `jadwal_detail` sebagai sumber kebenaran (§4.1); definisi tanggal/WIB (§4.3); jawab pertanyaan §10 |
| **P1 – MVP** | Publish atomik via RPC; audit log trigger; ketidaktersediaan berbasis rentang tanggal; backup & anti-pause; header keamanan; tes RLS & property-based; privasi (data sakit, retensi, notice) |
| **P2 – setelah MVP** | Libur pondok (`hari_libur`), penanda persetujuan wali untuk santri pelajar/di bawah umur, halaman publik (opsional), Generate mingguan, kehadiran & penggantian, laporan keadilan, PWA, ekspor, MFA wajib, jam Subuh dinamis |

---

### Lampiran A — Skrip simulasi
Simulasi dijalankan dengan Python, mengikuti pseudocode §7 PRD (mode acak OFF, 38 santri, 60 hari). Hasil kunci: pool `(34,2,2)` permanen, jeda antar-jaga hanya bernilai **1 hari** atau **17 hari**, `total_jaga` 9–12. Skrip dapat dijadikan dasar *property-based test* untuk algoritma baru.
