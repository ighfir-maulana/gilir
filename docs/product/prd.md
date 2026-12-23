# PRD v2 — Sistem Rotasi Jaga Malam Santri Laki-Laki
## Pondok Pesantren

| Atribut | Nilai |
|---|---|
| Versi | 2.0 |
| Tanggal | 21 Desember 2026 |
| Status | Draf untuk disetujui pengurus |
| Menggantikan | `archive/prd-v1.md` (v1) |
| Dasar perubahan | `archive/prd-v1-review.md` + keputusan pengurus 21 Des 2026 |

### Riwayat Versi
| Versi | Tanggal | Perubahan |
|---|---|---|
| 1.0 | — | Draf awal |
| 2.0 | 21 Des 2026 | Algoritma didesain ulang dan diverifikasi lewat simulasi; aplikasi menjadi khusus admin; model data, keamanan, privasi, dan kebutuhan non-fungsional dilengkapi |

---

## 1. Latar Belakang & Masalah

Pengurus saat ini menyusun jadwal jaga malam santri laki-laki secara manual dan mengumumkannya di grup WhatsApp. Masalahnya:
- **Butuh waktu:** pengurus harus mengingat siapa yang terakhir jaga dan di shift mana.
- **Rawan tidak adil:** ada santri yang terlalu sering atau terlalu jarang jaga, dan pasangan yang itu-itu saja.
- **Format pengumuman WA diketik ulang:** salam, kutipan, dan catatan operasional ditulis ulang setiap hari.

## 2. Tujuan & Metrik Keberhasilan

| ID | Tujuan | Metrik |
|---|---|---|
| G-1 | Jadwal adil | Jeda antar-jaga merata (5–8 malam untuk 38 santri); selisih jumlah jaga antar-santri yang selalu tersedia ≤ 1 (lihat BR-01) |
| G-2 | Istirahat terjamin | 0 kejadian santri jaga dua malam berturut-turut |
| G-3 | Rotasi shift merata | Pelanggaran urutan rotasi ≤ 5% penugasan per 90 hari, diukur setelah putaran pertama (pada putaran pertama semua santri baru bertarget Shift 1; impor riwayat awal FR-2.4 menghindarinya) |
| G-4 | Hemat waktu pengurus | Dari buka aplikasi sampai teks WA tersalin ≤ 2 menit |
| G-5 | Biaya nol | Rp0/bulan untuk hosting dan database |

## 3. Ruang Lingkup

### 3.1 Termasuk MVP
1. Login admin (pengurus).
2. Kelola data santri dan periode ketidaktersediaan (izin/cuti/sakit).
3. Generate draf jadwal untuk 1 hari atau 7 hari, tinjau, tukar manual, lalu publikasikan (finalisasi).
4. Salin teks pengumuman berformat WhatsApp.
5. Kelola template pengumuman WA.
6. Riwayat jadwal, statistik keadilan, dan audit log.

### 3.2 Bukan cakupan MVP (non-goals)
- Halaman publik / akses tanpa login. Jadwal dibagikan lewat grup WA.
- Login santri, notifikasi otomatis, dan integrasi WhatsApp API.
- Mode khusus Ramadan (keputusan: jadwal Ramadan sama dengan hari biasa).
- Pencatatan kehadiran aktual.

### 3.3 Backlog (P2, setelah MVP)
- **Libur pondok:** tabel `holidays`; generator melewati tanggal tersebut.
- **Penanda persetujuan wali** untuk santri pelajar/di bawah umur.
- **Pencatatan kehadiran dan penggantian.**
- **Halaman publik opsional:** tabel snapshot khusus publik, rentang tanggal dibatasi.
- **Ekspor** CSV/gambar dan **PWA offline**.

## 4. Asumsi & Batasan
- Hanya santri laki-laki, satu lokasi.
- Jumlah santri aktif saat ini 38. Sistem harus bekerja untuk 12–150 santri.
- Kebutuhan tetap 3 shift × 2 santri = 6 santri per malam.
- Semua waktu memakai zona **Asia/Jakarta (WIB)**.
- Saat ini tidak ada santri di bawah umur, tetapi ke depan mungkin ada (pondok terbuka untuk pelajar).

## 5. Pengguna & Peran

| Peran | Deskripsi | Hak |
|---|---|---|
| `admin` | Pengurus inti | Semua fitur, termasuk mengelola akun pengurus dan template |
| `operator` | Pengurus piket | Kelola santri & ketidaktersediaan, generate, tukar, publikasi, salin WA |

Akun minimal 2 orang `admin` agar tidak bergantung pada satu orang. Satu akun per orang; dilarang akun bersama.

## 6. Glosarium

| Istilah | Definisi |
|---|---|
| **Malam H** | Malam yang dimulai pada tanggal H pukul 21.00 dan berakhir saat Subuh tanggal H+1. Shift 2 dan 3 secara jam terjadi di tanggal H+1, tetapi tetap tercatat sebagai malam H. |
| **Shift** | 1: 21.00–23.30 · 2: 23.30–02.00 · 3: 02.00–Subuh |
| **Target shift** | Shift berikutnya menurut rotasi: terakhir 1 → 2, terakhir 2 → 3, terakhir 3 atau belum pernah → 1 |
| **Eligible** | Santri aktif, tidak sedang tidak tersedia pada malam H, dan tidak jaga pada malam H-1 |
| **Penugasan** | Satu santri di satu shift pada satu malam |
| **Putaran (pasangan)** | Satu penugasan seseorang. "Dua putaran terakhir" = dua penugasan terakhir orang tersebut |
| **Draf** | Jadwal hasil generate yang belum final; tidak memengaruhi rotasi |
| **Publikasi** | Finalisasi jadwal; sejak itu jadwal menjadi riwayat resmi untuk perhitungan rotasi |

## 7. Aturan Bisnis

| ID | Aturan | Sifat |
|---|---|---|
| BR-01 | **Keadilan beban:** yang dipilih untuk jaga adalah santri eligible yang **paling lama tidak jaga** (belum pernah = terdepan); bila setara, jumlah jaga paling sedikit. Santri baru atau yang kembali dari izin/cuti **tidak "mengejar" total** santri lama: mereka langsung ikut jeda normal. | Keras |
| BR-02 | **Tidak boleh jaga dua malam berturut-turut.** Berlaku juga untuk tukar manual dan generate multi-hari. | Keras |
| BR-03 | **Rotasi shift:** santri ditempatkan di target shift-nya bila memungkinkan. | Lunak (prioritas 1) |
| BR-04 | **Hindari shift sama beruntun:** bila rotasi terpaksa dilanggar, hindari menempatkan santri di shift yang sama dengan penugasan terakhirnya. | Lunak (prioritas 2) |
| BR-05 | **Pasangan tidak berulang:** dua santri tidak boleh dipasangkan lagi jika salah satunya pernah berpasangan dengan yang lain dalam **2 putaran terakhir**. | Lunak (prioritas 3) |
| BR-06 | **Santri baru** (belum punya riwayat) langsung masuk antrean terdepan pada generate berikutnya, dengan target Shift 1. | Keras |
| BR-07 | **Tidak ada bobot per shift.** Berat atau tidaknya shift berbeda tiap orang; keadilan dihitung dari jumlah malam. | Keputusan |
| BR-08 | **Hanya jadwal yang dipublikasikan** yang dihitung sebagai riwayat rotasi dan statistik. | Keras |
| BR-09 | **Jadwal terkunci** setelah malamnya lewat (H < hari ini, WIB) dan tidak dapat diubah. Hanya `admin` yang boleh membuka kunci, dan tindakannya wajib tercatat di audit log beserta alasannya. | Keras |
| BR-10 | Jika santri eligible < 6, generate **gagal dengan pesan jelas** (daftar yang tidak tersedia). Aturan keras tidak dilanggar diam-diam. | Keras |
| BR-11 | Perubahan status atau periode ketidaktersediaan **tidak menghapus riwayat** rotasi. | Keras |
| BR-12 | Santri yang keluar diberi status `alumni` (soft delete). Riwayatnya tetap utuh. | Keras |

Urutan prioritas jika aturan bertabrakan: **aturan keras > BR-03 > BR-04 > BR-05 > pengacakan**.

## 8. Kebutuhan Fungsional

### FR-1 Autentikasi
- FR-1.1 Login email + kata sandi; pendaftaran publik **dinonaktifkan**, akun dibuat lewat undangan admin.
- FR-1.2 Tanpa verifikasi dua langkah (keputusan D-13). Keamanan akun bergantung pada kata sandi kuat dan satu akun per orang.
- FR-1.3 Admin dapat mengundang, menonaktifkan, dan mengubah peran pengurus dari menu Pengurus, tanpa dashboard Supabase.
- FR-1.3a Undangan dan pemulihan kata sandi memakai tautan sekali pakai (1 jam) yang dikirim admin lewat WhatsApp; tidak bergantung pada email (D-15).
- FR-1.3b Admin tidak bisa dilepas sebelum ada admin aktif lain yang sudah pernah masuk. Tidak ada yang bisa melepas dirinya sendiri.
- FR-1.4 Sesi berakhir otomatis setelah 7 hari tidak aktif.

### FR-2 Data Santri
- FR-2.1 Tambah, ubah, dan alumnikan santri. Kolom: nama panggilan (wajib, unik di antara santri aktif), nama lengkap (opsional).
- FR-2.1a Banyak santri dapat ditambahkan sekaligus dengan menempel daftar nama (satu per baris); nomor urut dibuang, nama yang sudah ada dilewati.
- FR-2.2 Kelola **periode ketidaktersediaan**: jenis (`izin`, `cuti`, `sakit`), tanggal mulai, tanggal selesai (opsional = sampai dibatalkan). Santri otomatis kembali eligible setelah periode berakhir.
- FR-2.3 Daftar santri menampilkan: nama, status saat ini (aktif/tidak tersedia/alumni), shift terakhir, tanggal jaga terakhir, total jaga, target shift berikutnya. Semuanya dihitung dari riwayat.
- FR-2.4 Admin dapat mencatat, mengubah, dan menghapus jaga yang terjadi di luar aplikasi (tanggal dan shift). "Jaga terakhir" tetap dihitung dari catatan, tidak pernah diketik langsung. Hanya malam lampau tanpa jadwal sah, paling lama 24 bulan; perubahan dan penghapusan wajib beralasan dan masuk audit log.
- FR-2.4a Malam lampau yang punya jadwal sah dikoreksi admin lewat Riwayat (BR-09). Santrinya bisa diganti, tetapi malamnya tidak bisa dihapus.
- FR-2.5 Filter: semua, aktif, tidak tersedia, alumni. Pencarian nama.

### FR-3 Generate Jadwal
- FR-3.1 Pilih tanggal mulai (default: malam kosong pertama) dan jumlah hari (default 7; pilihan 1–7 atau 14).
- FR-3.2 Toggle **Acak** (ON/OFF). OFF: hasil deterministik. ON: pengacakan dengan seed yang disimpan.
- FR-3.3 Generate 7 hari dilakukan berantai: hasil hari H dipakai sebagai riwayat untuk H+1 (BR-02 berlaku di antara hari-hari draf).
- FR-3.4 Draf ditampilkan beserta **alasan** per santri (contoh: "Budi — target Shift 2, terakhir jaga 6 malam lalu") dan **peringatan** bila ada aturan lunak yang dilanggar.
- FR-3.5 Draf disimpan di server (tidak hilang saat halaman dimuat ulang). Hanya ada satu draf aktif per tanggal.
- FR-3.6 Generate ulang draf diperbolehkan; jadwal yang sudah dipublikasikan tidak bisa ditimpa kecuali dibatalkan dulu (FR-4.3).

### FR-4 Tinjau, Tukar & Publikasi
- FR-4.1 **Tukar** jenis A: menukar posisi dua santri di dalam draf (beda shift, malam yang sama).
- FR-4.2 **Tukar** jenis B: mengganti satu santri di draf dengan santri eligible lain yang belum terjadwal malam itu. Sistem menolak bila melanggar aturan keras dan memberi peringatan bila melanggar aturan lunak.
- FR-4.3 **Publikasi** satu atau beberapa malam sekaligus, dengan dialog konfirmasi. Malam yang sudah dipublikasikan tetapi belum lewat dapat **dibatalkan publikasinya** (kembali ke draf), dengan alasan tercatat.
- FR-4.4 Publikasi bersifat atomik: semua tersimpan atau tidak sama sekali.
- FR-4.6 **Ganti santri** di malam yang belum lewat dalam satu langkah, termasuk malam yang sudah sah, tanpa membatalkan publikasi. Alasan dipilih dari daftar umum dan dicatat di audit log. Hanya santri yang baru masuk yang diperiksa ketat.
- FR-4.7 Santri yang izin atau keluar tetapi masih terjadwal muncul di Beranda sebagai tugas "perlu diganti".
- FR-4.8 Beberapa pengurus boleh bekerja bersamaan. Perubahan dari layar yang sudah usang ditolak dengan pesan, lalu data terbaru ditampilkan; tidak pernah menimpa diam-diam.

### FR-5 Template & Salin WhatsApp
- FR-5.1 Satu template teks dengan placeholder: `{{hari_tanggal}}`, `{{shift1}}`, `{{shift2}}`, `{{shift3}}`, `{{jam_shift1}}`, `{{jam_shift2}}`, `{{jam_shift3}}`. Template berisi salam pembuka, judul, kutipan, 12 poin catatan (NB), dan salam penutup.
- FR-5.2 Pratinjau hasil render sebelum disalin.
- FR-5.3 Tombol **Salin** memakai Clipboard API. Jika tidak didukung, tampilkan teks dalam kotak yang otomatis terseleksi untuk disalin manual. Tampilkan notifikasi "Tersalin".
- FR-5.4 Format tanggal: `Minggu 20 Desember 2026` (tanpa koma, bahasa Indonesia, WIB). Tanda `*` untuk tebal ditulis di template, bukan di placeholder. Nama per shift digabung dengan ` & ` (contoh: `Ahmad Jo & Budi`).
- FR-5.5 Teks Arab, baris baru, dan format `*tebal*` / `_miring_` WhatsApp dipertahankan apa adanya. Tidak menyisipkan karakter kontrol arah.
- FR-5.6 Beberapa malam dibagikan sebagai satu pesan ringkasan (tanggal, jam, nama). Pengumuman lengkap dengan catatan dibagikan per malam.

### FR-6 Riwayat, Statistik & Audit
- FR-6.1 Kalender/riwayat jadwal per tanggal.
- FR-6.2 Statistik per santri: total jaga, jumlah per shift, jeda rata-rata. Plus ringkasan selisih total jaga min–max.
- FR-6.3 Audit log semua perubahan data (siapa, kapan, apa, nilai lama/baru), dicatat oleh trigger database. Hanya `admin` yang dapat membacanya.

## 9. Algoritma Penjadwalan

### 9.1 Prinsip
- Diimplementasikan sebagai **fungsi murni** `generateNight(history, roster, unavailable, date, options, rng) → Draft`, tanpa I/O. Jam dan RNG disuntikkan dari luar.
- Konstanta dapat dikonfigurasi: `SLOTS_PER_SHIFT = 2`, `SHIFTS = [1,2,3]`, `PAIR_LOOKBACK = 2`.
- Setiap draf menyimpan `seed` dan `algorithm_version` agar hasilnya dapat direproduksi.

### 9.2 Langkah per malam H
```text
1. ELIGIBLE = santri aktif
              − yang tidak tersedia pada H
              − yang jaga pada H-1 (riwayat terpublikasi + draf berantai)        [BR-02]
   Jika |ELIGIBLE| < 6 → gagal (BR-10).

2. Urutkan ELIGIBLE berdasarkan:
     tanggal_jaga_terakhir ASC (belum pernah = paling depan), total_jaga ASC,
     tiebreak (acak dengan seed bila Acak=ON; urutan id bila OFF).          [BR-01, BR-06]

3. JENDELA = 6 santri teratas + santri yang tanggal jaga terakhirnya paling lambat
   1 malam setelah santri ke-6 (SELECTION_SLACK_NIGHTS = 1), agar ada ruang memenuhi rotasi.

4. Penempatan (greedy menurut urutan prioritas):
   a. Untuk tiap santri di JENDELA: tempatkan di target shift-nya jika slot
      masih ada DAN tidak melanggar BR-05 dengan santri yang sudah di slot itu.
   b. Slot yang masih kosong diisi santri tersisa berprioritas tertinggi:
      pertama di shift yang tidak melanggar BR-05 dan bukan shift terakhirnya (BR-04);
      jika tidak ada, longgarkan BR-05/BR-04.
5. Kembalikan draf + daftar pelanggaran aturan lunak + alasan per santri.
```

### 9.3 Hasil verifikasi simulasi

> **Revisi algoritma 2.1.0 (implementasi):** versi awal mengurutkan berdasarkan *jumlah jaga paling sedikit*. Simulasi menunjukkan santri baru lalu dijadwalkan **setiap 2 malam selama ±1 bulan** untuk mengejar total santri lama, begitu juga santri yang kembali dari cuti panjang. Urutan diganti menjadi *paling lama tidak jaga* + jendela longgar 1 malam. Hasilnya, santri baru dan yang kembali dari cuti langsung ikut jeda normal (≥ 5 malam), dan pelanggaran rotasi turun ke ±0,6%. Tabel di bawah adalah hasil versi awal; sumber kebenaran kini adalah tes otomatis di `packages/scheduler/test`.

Skrip: [`docs/research/simulasi_v2_0.py`](../research/simulasi_v2_0.py). 38 santri, 365 malam, ketidakhadiran acak:

| Skenario | Total jaga min–max | Jeda min/max (malam) | Pelanggaran rotasi | Shift sama beruntun | Pasangan berulang (K=2) |
|---|---|---|---|---|---|
| 0% izin, acak | 57–58 | 5 / 8 | 38 / 2190 (1,7%) | 9 | 9 |
| 10% izin, acak | 57–58 | 3 / 10 | 62 / 2190 (2,8%) | 15 | 4 |
| 30% izin, acak | 57–58 | 2 / 12 | 73 / 2190 (3,3%) | 28 | 2 |
| 0% izin, tanpa acak | 57–58 | 5 / 8 | 39 / 2190 (1,8%) | 7 | 11 |

Semua aturan keras terpenuhi (jeda minimum ≥ 2 malam) dan semua metrik G-1 s.d. G-3 tercapai. Sebagai pembanding, algoritma v1 menghasilkan pola 3 malam beruntun lalu libur 17 malam.

## 10. Model Data (PostgreSQL / Supabase)

Konvensi: identifier tabel dan kolom dalam bahasa Inggris (`snake_case`); label antarmuka dalam bahasa Indonesia. Skema dikelola sebagai **migrasi** di repo (`supabase/migrations`).

```sql
-- Enum
create type member_status   as enum ('active', 'alumni');
create type unavail_kind    as enum ('izin', 'cuti', 'sakit');
create type schedule_status as enum ('draft', 'published');
create type staff_role      as enum ('admin', 'operator');

-- Pengurus (terhubung ke auth.users)
create table staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null,
  role       staff_role not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- Santri
create table students (
  id          uuid primary key default gen_random_uuid(),
  nickname    text not null check (length(trim(nickname)) between 1 and 40),
  full_name   text check (length(full_name) <= 100),
  status      member_status not null default 'active',
  joined_on   date not null default (now() at time zone 'Asia/Jakarta')::date,
  left_on     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (left_on is null or status = 'alumni')
);
create unique index students_active_nickname_uq
  on students (lower(nickname)) where status = 'active';

-- Periode tidak tersedia
create table unavailabilities (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references students(id),
  kind        unavail_kind not null,
  starts_on   date not null,
  ends_on     date,                        -- null = sampai dibatalkan
  created_by  uuid not null references staff(user_id),
  created_at  timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index on unavailabilities (student_id, starts_on);

-- Definisi shift (bisa diubah tanpa deploy)
create table shift_definitions (
  shift      smallint primary key check (shift between 1 and 3),
  label      text not null,
  time_range text not null                 -- '21.00 - 23.30'
);

-- Jadwal per malam
create table nights (
  night_date        date primary key,
  status            schedule_status not null default 'draft',
  random_mode       boolean not null,
  seed              bigint,
  algorithm_version text not null,
  published_at      timestamptz,
  published_by      uuid references staff(user_id),
  created_by        uuid not null references staff(user_id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((status = 'published') = (published_at is not null))
);

-- Penugasan (tepat 6 per malam saat dipublikasikan; divalidasi di fungsi publish)
create table assignments (
  night_date date not null references nights(night_date) on delete cascade,
  shift      smallint not null references shift_definitions(shift),
  slot       smallint not null check (slot in (1, 2)),
  student_id uuid not null references students(id),
  primary key (night_date, shift, slot),
  unique (night_date, student_id)
);
create index on assignments (student_id, night_date desc);

-- Template WA (singleton)
create table wa_template (
  id         smallint primary key default 1 check (id = 1),
  body       text not null,
  updated_by uuid references staff(user_id),
  updated_at timestamptz not null default now()
);

-- Audit log (diisi trigger, append-only)
create table audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,                -- INSERT/UPDATE/DELETE/PUBLISH/UNPUBLISH/UNLOCK
  table_name text not null,
  row_key    text,
  old_data   jsonb,
  new_data   jsonb,
  reason     text,
  created_at timestamptz not null default now()
);

-- Statistik diturunkan dari riwayat terpublikasi (sumber kebenaran tunggal)
create view student_stats with (security_invoker = true) as
with published as (
  select a.student_id, a.night_date, a.shift
  from assignments a
  join nights n on n.night_date = a.night_date
  where n.status = 'published'
)
select s.id as student_id,
       count(p.night_date)                                 as total_duties,
       max(p.night_date)                                   as last_duty_date,
       (array_agg(p.shift order by p.night_date desc)
          filter (where p.night_date is not null))[1]      as last_shift
from students s
left join published p on p.student_id = s.id
group by s.id;
```

Catatan desain:
- Tidak ada kolom `shift_terakhir`, `total_jaga`, atau `tanggal_jaga_terakhir` yang disimpan. Semuanya dihitung dari riwayat (BR-08, BR-11).
- Data 10 tahun ≈ 22.000 baris penugasan, jadi view biasa sudah cukup cepat.
- Tidak menyimpan tanggal lahir, nomor HP, alamat, atau alasan izin (minimisasi data).
- Trigger `updated_at` dan trigger audit dipasang di semua tabel yang bisa diubah.

## 11. Keamanan

| ID | Kebutuhan |
|---|---|
| SEC-1 | Sign-up publik Supabase **dinonaktifkan**. |
| SEC-2 | Role `anon` **tidak memiliki grant** pada tabel apa pun (`revoke all … from anon`). |
| SEC-3 | Semua tabel memakai RLS aktif. Akses diberikan hanya kepada pengguna yang ada di `staff` dengan `is_active = true`, melalui fungsi helper `is_staff()` / `is_admin()` (`security definer`, `search_path` dikunci). |
| SEC-4 | `wa_template` hanya dapat diubah `admin`. `audit_log` hanya dapat dibaca `admin` dan tidak dapat diubah/dihapus siapa pun dari klien. |
| SEC-5 | Generate (validasi), publikasi, batal publikasi, dan buka kunci dijalankan lewat **fungsi RPC Postgres** dalam satu transaksi dengan `pg_advisory_xact_lock`. Fungsi memvalidasi ulang BR-02, BR-09, BR-10, dan tepat 6 penugasan. |
| SEC-6 | Kata sandi minimal 12 karakter (huruf besar, kecil, angka) dengan perlindungan kata sandi bocor aktif. MFA tidak diwajibkan (D-13). |
| SEC-7 | Header HTTP via Cloudflare Pages `_headers`: CSP ketat, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `frame-ancestors 'none'`, `Permissions-Policy`, `X-Robots-Tag: noindex, nofollow`. |
| SEC-8 | Hanya `anon key` di frontend. `service_role key` tidak pernah ada di klien maupun repo. Rahasia disimpan di GitHub Secrets. |
| SEC-9 | Target verifikasi: OWASP ASVS 4.0 Level 2 untuk seluruh aplikasi (karena semuanya area admin). |

## 12. Privasi & Perlindungan Data (UU PDP No. 27/2022)

| ID | Kebutuhan |
|---|---|
| PRV-1 | **Minimisasi:** hanya nama panggilan, nama lengkap (opsional), status, periode ketidaktersediaan, dan riwayat jaga. |
| PRV-2 | **Data kesehatan:** jenis `sakit` disimpan tanpa keterangan penyakit. UI tidak menyediakan kolom catatan bebas. |
| PRV-3 | **Retensi:** riwayat penugasan disimpan 24 bulan, setelah itu diagregasi. Santri alumni dianonimkan (nama diganti `Alumni-xxxx`) 12 bulan setelah keluar. Dijalankan oleh job terjadwal. |
| PRV-4 | **Pemberitahuan privasi** singkat disampaikan ke santri (dan wali bila di bawah umur): data apa, untuk apa, berapa lama, dan ke siapa menghubungi. |
| PRV-5 | **Hak subjek data:** permintaan koreksi atau penghapusan ditangani admin maksimal 3×24 jam, dan tercatat di audit log. |
| PRV-6 | **Lokasi data:** region Supabase Singapore (`ap-southeast-1`). Dicatat sebagai keputusan transfer data lintas negara. |
| PRV-7 | **Data anak (siap ke depan):** arsitektur memungkinkan penambahan penanda `requires_guardian_consent` dan bukti persetujuan wali tanpa perubahan besar (backlog P2). |
| PRV-8 | Tanpa analytics pihak ketiga, cookie pelacak, atau font/CDN eksternal yang membocorkan IP. |
| PRV-9 | Teks yang disalin ke WA berisi detail operasional. Tanggung jawab kerahasiaan berpindah ke pengelola grup WA (dicatat di threat model). |

## 13. Kebutuhan Non-Fungsional

| ID | Atribut (ISO/IEC 25010) | Target |
|---|---|---|
| NFR-1 | Kinerja | LCP < 2,5 s di ponsel kelas menengah 4G; JS awal < 200 KB gzip; generate 7 hari < 1 s |
| NFR-2 | Usability | Alur "generate → salin WA" ≤ 5 ketukan; mobile-first (lebar 360 px) |
| NFR-3 | Aksesibilitas | WCAG 2.2 AA; `lang="id"`; teks Arab di pratinjau memakai `lang="ar" dir="rtl"` |
| NFR-4 | Kompatibilitas | Chrome Android 2 versi terakhir, Safari iOS 16+, Chrome/Edge desktop |
| NFR-5 | Keandalan | **Backup harian** `pg_dump` terenkripsi lewat GitHub Actions ke penyimpanan privat (RPO ≤ 24 jam, RTO ≤ 1 hari); uji restore tiap 3 bulan |
| NFR-6 | Keandalan | **Anti-pause:** job terjadwal harian melakukan query ringan agar proyek Supabase free tidak di-pause saat libur |
| NFR-7 | Pemeliharaan | Cakupan uji modul algoritma ≥ 90%; TypeScript strict; tanpa `any` |
| NFR-8 | Portabilitas | Skema SQL standar + migrasi di repo; dapat dipindah ke PostgreSQL lain |
| NFR-9 | Observabilitas | Error frontend dicatat tanpa PII; audit log untuk semua aksi admin |
| NFR-10 | Lokalisasi | Bahasa Indonesia; format tanggal `id-ID`; jam `21.00`; zona `Asia/Jakarta` di semua perhitungan "hari ini" |
| NFR-11 | Keberlanjutan | Akun Supabase, Cloudflare, dan GitHub milik email organisasi pondok; minimal 2 pemilik; runbook serah terima pengurus |

## 14. Arsitektur & Standar Pengembangan

| Lapisan | Teknologi |
|---|---|
| Frontend | React + Vite + TypeScript (strict) + Tailwind CSS, `lucide-react` |
| Hosting | Cloudflare Pages |
| Backend | Supabase: PostgreSQL, Auth, RLS, fungsi RPC |
| Validasi | Zod di batas sistem; tipe DB di-generate (`supabase gen types`) |
| Tanggal | `Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta' })` + utilitas kecil (atau `date-fns-tz` bila perlu aritmetika zona) |

Struktur repo:
```
apps/web/            UI: pages, components, hooks, services (akses Supabase terpusat)
packages/scheduler/  Algoritma murni + unit & property-based test
supabase/migrations/ Skema, RLS, fungsi RPC, trigger
supabase/tests/      pgTAP (RLS & fungsi)
docs/                PRD, ADR, runbook, simulasi
.github/workflows/   CI, backup, anti-pause
```

Standar:
- ESLint + Prettier, Conventional Commits, SemVer + `CHANGELOG.md`.
- Proteksi branch `main`: merge lewat PR yang lolos CI.
- CI: lint → typecheck → unit/property test → pgTAP → build → deploy preview.
- Dependabot untuk pembaruan dependensi; lockfile wajib.
- Keputusan besar dicatat sebagai ADR di `docs/adr/`.

## 15. Strategi Pengujian

| Level | Cakupan |
|---|---|
| Unit | Target shift, eligibility, pengurutan, penempatan, aturan BR-01–BR-06 & BR-10, kasus tepi (12 santri, semua baru, eligible tepat 6, eligible 5) |
| Property-based (fast-check) | Simulasi 365 malam dengan izin acak 0–30%: aturan keras selalu terpenuhi; selisih total jaga ≤ 1; pelanggaran rotasi ≤ 5% |
| Database (pgTAP) | `anon` tidak bisa membaca apa pun; pengguna login non-staff ditolak; `operator` tidak bisa mengubah template atau membaca audit; publikasi atomik; jadwal terkunci tidak bisa diubah |
| E2E (Playwright) | Login → generate 7 hari → tukar → publikasi → salin WA, di viewport ponsel |
| Aksesibilitas | axe-core di E2E; tanpa pelanggaran level A/AA |

## 16. Kriteria Penerimaan MVP

- [ ] AC-1: Pengguna yang tidak terdaftar di `staff` tidak dapat membaca atau mengubah data apa pun (dibuktikan pgTAP).
- [ ] AC-2: Pendaftaran publik ditolak; akun pengurus hanya lewat undangan.
- [ ] AC-3: Generate 7 hari untuk 38 santri menghasilkan 42 penugasan tanpa santri jaga dua malam berturut-turut.
- [ ] AC-4: Simulasi 90 hari menghasilkan selisih total jaga ≤ 1 dan pelanggaran rotasi ≤ 5%.
- [ ] AC-5: Santri baru yang ditambahkan muncul di draf generate berikutnya pada Shift 1 (kecuali tidak tersedia).
- [ ] AC-6: Santri dengan periode izin yang mencakup malam H tidak pernah terjadwal pada malam H, dan otomatis eligible lagi setelah periode berakhir.
- [ ] AC-7: Tukar yang melanggar BR-02 ditolak dengan pesan yang jelas.
- [ ] AC-8: Jadwal malam yang sudah lewat tidak dapat diubah oleh `operator`.
- [ ] AC-9: Teks WA tersalin identik dengan pratinjau, termasuk teks Arab dan format `*tebal*`, dan tampil benar di WhatsApp Android & iOS.
- [ ] AC-10: Backup harian berjalan dan berhasil di-restore ke database uji.
- [ ] AC-11: Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95.
- [ ] AC-12: Setiap aksi publikasi, batal publikasi, dan buka kunci tercatat di audit log.

## 17. Risiko & Mitigasi

| Risiko | Kemungkinan | Dampak | Mitigasi |
|---|---|---|---|
| Kebijakan free tier Supabase berubah | Sedang | Tinggi | Migrasi SQL standar, backup harian, ADR rencana pindah |
| Proyek Supabase di-pause saat libur | Tinggi | Sedang | Job anti-pause (NFR-6) |
| Akun hanya dikuasai satu pengurus | Sedang | Tinggi | Minimal 2 admin, email organisasi, runbook (NFR-11) |
| Pengurus sering tukar manual sehingga keadilan turun | Sedang | Sedang | Peringatan pelanggaran & statistik keadilan transparan |
| Santri eligible < 6 (banyak izin) | Rendah | Sedang | BR-10: gagal eksplisit, admin isi manual |
| Kebocoran teks WA ke luar grup | Sedang | Sedang | Di luar sistem; dicatat di threat model |

## 18. Keputusan yang Telah Diambil

| # | Keputusan |
|---|---|
| D-1 | Tidak ada bobot per shift; keadilan = jumlah malam (BR-07) |
| D-2 | Dilarang jaga dua malam berturut-turut (BR-02) |
| D-3 | Tanpa halaman publik di MVP; aplikasi khusus admin |
| D-4 | Santri baru langsung mendapat jatah jaga (BR-06) |
| D-5 | Belum ada santri di bawah umur; desain siap untuk itu (PRV-7) |
| D-6 | Ramadan sama dengan hari biasa; libur pondok masuk backlog |
| D-7 | Default horizon: 1 hari, opsi 7 hari |
| D-8 | Jadwal terkunci setelah malamnya lewat (BR-09) |
| D-9 | Minimal 2 akun admin |
| D-10 | Kehadiran aktual masuk backlog |
| D-11 | Pasangan dianggap berulang bila bertemu dalam 2 putaran terakhir (BR-05) |
| D-13 | Login admin tanpa verifikasi dua langkah (MFA); diganti kebijakan kata sandi kuat |
| D-14 | Admin adalah orang non-IT. Antarmuka memakai istilah "rancangan" dan "sah" (bukan draf/publikasi), dan Beranda selalu menunjukkan langkah berikutnya. Lihat `docs/design/audit-ux.md` |
| D-15 | Serah terima admin: admin lama mengundang lewat tautan WhatsApp, admin baru yang mengakhiri tugas admin lama. Lihat `docs/operations/panduan-serah-terima.md` |
| D-16 | Pengurus dibagi per sie dan jadwalnya saling tertutup. Aturan piket kebersihan ada di [`prd-cleaning.md`](prd-cleaning.md) |
| D-12 | Piket jaga parkir dilakukan oleh santri yang sama dengan jaga malam; tidak ada jadwal terpisah |

## 19. Lampiran — Template WA

### 19.1 Struktur
Template asli pengurus sudah dikonversi ke placeholder dan disimpan di `supabase/seed/wa_template.local.txt`. File ini **sengaja di-gitignore** dan dimuat ke tabel `wa_template` saat setup. Alasannya: isinya memuat detail keamanan fisik, yang tidak boleh ada di repositori.

```text
<salam pembuka Arab>

*PIKET JAGA MALAM DAN PIKET JAGA PARKIR*

*{{hari_tanggal}}*
<2 kutipan>

Shift 1 : {{shift1}}
Shift 2 : {{shift2}}
Shift 3 : {{shift3}}
NB :
<catatan operasional>

Atas amal sholihnya disyukuri

<doa penutup Arab>
```

### 19.2 Contoh hasil render (baris jadwal)
```text
*Minggu 20 Desember 2026*
Shift 1 : Ahmad Jo & Budi
Shift 2 : Candra & Dimas
Shift 3 : Eko & Fajar
```

### 19.3 Catatan
- Karakter `ﷲ` (U+FDF2) dan teks Arab disimpan dan disalin sebagai UTF-8 apa adanya; tidak ada normalisasi Unicode.
- Template asli tidak mencantumkan jam shift, jadi placeholder `{{jam_shiftN}}` bersifat opsional.
- Judul menyebut **"Piket Jaga Parkir"**, dan catatannya menyebut tugas parkir. Jaga parkir dikerjakan oleh santri yang sama dalam shift jaga malam, sehingga tidak ada penjadwalan terpisah (D-12).
