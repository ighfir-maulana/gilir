# Product Requirements Document (PRD)
## Sistem Manajemen & Rotasi Jaga Malam Santri Laki-Laki — Pondok Pesantren

---

### 1. Ringkasan Produk
Aplikasi web untuk mengelola, membagi, dan mempublikasikan jadwal jaga malam harian santri laki-laki Pondok Pesantren secara otomatis, adil, dan bebas biaya operasional jangka panjang.

* **Pengguna Target:**
  * **Publik / Santri:** Melihat jadwal jaga malam harian/mingguan tanpa login.
  * **Pengurus / Admin:** Mengelola data santri & status, men-generate jadwal, mengaktifkan opsi acak teman, dan menyalin template broadcast WhatsApp yang memuat instruksi operasional lengkap.
* **Kapasitas Awal:** 38 santri aktif (dirancang dinamis untuk penambahan/pengurangan jumlah santri kapan saja).
* **Kebutuhan Harian:** 3 shift × 2 santri = **6 santri per hari**.
  * **Shift 1:** `21.00 - 23.30`
  * **Shift 2:** `23.30 - 02.00`
  * **Shift 3:** `02.00 - Subuh`

---

### 2. Tujuan & Prinsip Desain
1. **Keadilan Rotasi Ketat:** Menjamin pola `Shift 1 -> Shift 2 -> Shift 3 -> Shift 1` berjalan otomatis per individu berdasarkan riwayat jaga terakhir.
2. **Pengacakan Terkendali:** Opsi acak teman satu shift hanya mengacak di dalam *pool* santri yang memiliki target shift berikutnya yang sama, serta menghindari pasangan yang sama berulang berturut-turut.
3. **Keamanan & Privasi Informasi:** Halaman publik hanya menampilkan nama santri dan jadwal shift; detail operasional sensitif (detail keamanan fisik) disembunyikan dari publik dan hanya tersedia di dashboard admin / template salin WhatsApp.
4. **Gratis Jangka Panjang (*Zero-Cost Tier*):** Menggunakan arsitektur serverless/statis + database gratis yang stabil untuk trafik skala pondok pesantren.

---

### 3. Rekomendasi Arsitektur & Tech Stack (Gratis Jangka Panjang)
| Lapisan | Teknologi | Alasan Pemilihan |
| :--- | :--- | :--- |
| **Frontend & Hosting** | **React (Vite) + Tailwind CSS** di **Cloudflare Pages** (atau Vercel Hobby) | Gratis selamanya, bandwidth tidak terbatas di Cloudflare Pages, cepat di HP santri, build ringan. |
| **Backend & Database** | **Supabase (PostgreSQL Free Tier)** | Gratis (500 MB database, sangat cukup untuk puluhan ribu riwayat jadwal), mendukung **Row Level Security (RLS)** untuk memisahkan akses publik (read-only) dan admin. |
| **Autentikasi Admin** | **Supabase Auth (Email/Password)** | Login aman untuk pengurus, tidak menyimpan PIN mentah di kode frontend. |
| **Manajemen Ikon & Utilitas** | `lucide-react`, `date-fns` | Ringan dan mendukung lokalisasi tanggal Indonesia. |

---

### 4. Hak Akses & Keamanan Data (RLS Policy)
* **Publik (`anon`):**
  * Hanya diizinkan `SELECT` pada view/tabel jadwal harian yang sudah dipublikasikan (`tanggal`, `shift`, `nama_santri`) tanpa detail catatan internal/kunci.
* **Admin (`authenticated`):**
  * Akses penuh (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) pada tabel `santri`, `jadwal_harian`, `pengaturan_template`, dan `log_perubahan`.
* **SEO & Privasi:** Tambahkan `<meta name="robots" content="noindex, nofollow">` agar halaman web tidak terindeks mesin pencari.

---

### 5. Kebutuhan Fungsional

#### A. Manajemen Data Santri (Admin)
* CRUD data santri (nama lengkap, nama panggilan untuk template WA, status, catatan).
* **Status Santri:**
  * `aktif` — masuk antrean rotasi normal.
  * `baru_masuk` — otomatis diarahkan ke antrean prioritas paling awal atau mulai dari Shift 1.
  * `cuti` / `izin` / `sakit` — sementara dilewati saat generate jadwal, namun riwayat `shift_terakhir` **tidak direset** sehingga saat kembali `aktif`, urutan `1 -> 2 -> 3 -> 1` tetap terjaga.
* Menyimpan metadata otomatis: `shift_terakhir` (`1`, `2`, `3`, atau `NULL` untuk santri baru), `tanggal_jaga_terakhir`, dan `total_jaga`.

#### B. Generator Jadwal Harian (Admin)
* Memilih tanggal jadwal (default: hari ini / besok).
* **Toggle Acak Teman:** `Acak Teman Satu Shift (ON/OFF)`.
  * Jika **OFF**: Pasangan dibentuk berdasarkan urutan antrean paling lama tidak jaga (*round-robin* FIFO).
  * Jika **ON**: Santri di dalam *pool* target shift yang sama diacak menggunakan algoritma *anti-repeat pair*.
* Menampilkan pratinjau (*draft*) sebelum disimpan & dipublikasikan ke halaman publik.
* Admin dapat menukar nama secara manual pada draft jika ada kebutuhan mendesak.

#### C. Template Chat WhatsApp & Privasi (Admin)
* Tombol **1-Klik Copy Format WhatsApp** yang menjaga teks Arab (RTL), spasi, dan format `*bold*` WhatsApp.
* Memuat header tanggal otomatis berbahasa Indonesia (contoh: `*Minggu 20 Desember 2026*`).
* Teks template (quotes & 12 poin NB operasional) disimpan di tabel khusus yang hanya dapat diakses admin (tidak diekspos ke endpoint publik).

---

### 6. Skema Database (PostgreSQL / Supabase)

```sql
-- 1. Tabel Data Santri
CREATE TABLE santri (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama_panggilan TEXT NOT NULL,
  nama_lengkap TEXT,
  status TEXT NOT NULL DEFAULT 'aktif'
    CHECK (status IN ('aktif', 'cuti', 'izin', 'sakit', 'baru_masuk')),
  shift_terakhir INT CHECK (shift_terakhir IN (1, 2, 3)), -- NULL jika belum pernah jaga
  tanggal_jaga_terakhir DATE,
  total_jaga INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Tabel Jadwal Harian (Header per Tanggal)
CREATE TABLE jadwal_harian (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tanggal DATE UNIQUE NOT NULL,
  mode_acak BOOLEAN NOT NULL DEFAULT false,
  is_published BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Tabel Detail Penugasan (6 baris per hari)
CREATE TABLE jadwal_detail (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jadwal_id UUID NOT NULL REFERENCES jadwal_harian(id) ON DELETE CASCADE,
  santri_id UUID NOT NULL REFERENCES santri(id),
  shift INT NOT NULL CHECK (shift IN (1, 2, 3)),
  UNIQUE (jadwal_id, santri_id)
);

-- 4. Tabel Pengaturan Template WA (Khusus Admin - Tidak Diekspos ke Publik)
CREATE TABLE pengaturan_template (
  id INT PRIMARY KEY DEFAULT 1,
  salam_pembuka TEXT NOT NULL,
  judul TEXT NOT NULL,
  quotes TEXT NOT NULL,
  catatan_nb TEXT NOT NULL,
  salam_penutup TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 5. View Publik Aman (Hanya Menampilkan Jadwal Tanpa Detail Kunci/Gerbang)
CREATE VIEW v_jadwal_publik AS
SELECT
  j.tanggal,
  d.shift,
  s.nama_panggilan
FROM jadwal_harian j
JOIN jadwal_detail d ON d.jadwal_id = j.id
JOIN santri s ON s.id = d.santri_id
WHERE j.is_published = true
ORDER BY j.tanggal DESC, d.shift ASC;
```

---

### 7. Pseudocode Algoritma Rotasi & Pengacakan

**Aturan Inti:**
* Target shift berikutnya untuk setiap santri:
  * `shift_terakhir == 1` → `target = 2`
  * `shift_terakhir == 2` → `target = 3`
  * `shift_terakhir == 3` atau `NULL` (`baru_masuk`) → `target = 1`
* Prioritas utama di setiap *pool* adalah santri dengan `tanggal_jaga_terakhir` paling lama (atau `NULL` paling depan).
* Dengan 38 santri aktif: siklus penuh berlangsung sekitar `38 / 6 ≈ 6,33 hari` (~6–7 hari).

```text
FUNCTION generateJadwal(tanggalTarget, modeAcak):
  1. Ambil semua santri dengan status IN ('aktif', 'baru_masuk')
  2. Kelompokkan santri ke 3 pool berdasarkan target shift berikutnya:
       pool[1] = []  // dari shift_terakhir 3 atau NULL
       pool[2] = []  // dari shift_terakhir 1
       pool[3] = []  // dari shift_terakhir 2

  3. Urutkan setiap pool berdasarkan:
       tanggal_jaga_terakhir ASC (NULLS FIRST),
       total_jaga ASC

  4. Ambil riwayat pasangan terakhir (pairSet) dari jadwal hari-hari sebelumnya
     untuk menghindari pasangan yang sama berulang berturut-turut.

  5. hasilShift = { 1: [], 2: [], 3: [] }
     sudahTerpilih = SET()

  6. FOR s IN [1, 2, 3]:
       kandidat = ambil santri di pool[s] yang belum ada di sudahTerpilih

       // Jika pool[s] kurang dari 2 orang (kondisi tepi / santri banyak izin)
       IF length(kandidat) < 2:
         tambah kandidat dari pool lain dengan tanggal_jaga_terakhir paling lama
         (prioritaskan yang tidak mengubah rotasi mayoritas)

       IF modeAcak == FALSE:
         // Ambil 2 teratas yang bukan pasangan berulang
         pilihA = kandidat[0]
         pilihB = cari elemen pertama di kandidat[1..]
                  yang (pilihA, elem) TIDAK ada di pairSet
                  (fallback: kandidat[1] jika semua pernah berpasangan)
       ELSE: // modeAcak == TRUE (hanya di dalam pool target shift yang sama)
         kandidatAcak = shuffle(ambil N kandidat teratas dari pool[s], misal N <= 6)
         pilihA = kandidatAcak[0]
         pilihB = cari elemen di kandidatAcak[1..]
                  yang (pilihA, elem) TIDAK ada di pairSet
                  (fallback: kandidatAcak[1])

       hasilShift[s] = [pilihA, pilihB]
       tambahkan pilihA dan pilihB ke sudahTerpilih

  7. RETURN hasilShift (sebagai draft untuk ditinjau admin)
```

---

### 8. Alur Halaman (Wireframe Teks)

#### A. Halaman Publik (`/`)
```text
+-----------------------------------------------+
|  PONDOK PESANTREN                             |
|  Jadwal Piket Jaga Malam         [Login Admin]|
+-----------------------------------------------+
|  Tanggal: [<] Minggu, 20 Des 2026 [>]         |
|                                               |
|  [Shift 1 : 21.00 - 23.30]                    |
|    • Ahmad Jo                                 |
|    • Budi                                     |
|                                               |
|  [Shift 2 : 23.30 - 02.00]                    |
|    • Candra                                    |
|    • Dimas                                   |
|                                               |
|  [Shift 3 : 02.00 - Subuh]                    |
|    • Eko                                    |
|    • Fajar                                    |
|                                               |
|  *Catatan operasional lengkap dikirim via WA  |
+-----------------------------------------------+
```

#### B. Dashboard Admin (`/admin`)
```text
+-----------------------------------------------+
|  Admin Piket Jaga      [Santri] [Template WA] |
|                                      [Logout] |
+-----------------------------------------------+
|  GENERATE JADWAL                              |
|  Tanggal: [ 2026-12-20 ]                      |
|  [x] Acak teman satu shift (sesama pool)      |
|  [ Generate Draft ]                           |
+-----------------------------------------------+
|  DRAFT / HASIL JADWAL                         |
|  Shift 1: Ahmad Jo   &  Budi      [Tukar]     |
|  Shift 2: Candra      &  Dimas    [Tukar]     |
|  Shift 3: Eko      &  Fajar     [Tukar]     |
|                                               |
|  [ Simpan & Publikasikan ]                    |
|  [ Salin Format WhatsApp ] (ikon copy + notif)|
+-----------------------------------------------+
```

#### C. Halaman Data Santri (`/admin/santri`)
```text
+-----------------------------------------------+
|  Data Santri (Aktif: 38)    [+ Tambah Santri] |
|  Filter: [Semua] [Aktif] [Cuti/Izin/Sakit]    |
+-----------------------------------------------+
|  Nama       | Status | Last Shift | Terakhir  |
|  Ahmad Jo   | Aktif  | Shift 1    | 20 Des    |
|  Budi       | Aktif  | Shift 1    | 20 Des    |
|  Fulan      | Izin   | Shift 3    | 14 Des    |
+-----------------------------------------------+
```

---

### 9. Kriteria Selesai (MVP Checklist)
- [ ] Database Supabase & kebijakan RLS aktif (publik tidak bisa membaca `pengaturan_template`).
- [ ] Admin dapat menambah, mengubah status (`aktif`, `cuti`, `izin`, `sakit`, `baru_masuk`), dan melihat riwayat `shift_terakhir` santri.
- [ ] Algoritma rotasi `1 -> 2 -> 3 -> 1` berjalan akurat dengan opsi **Acak Teman** (`ON/OFF`) dan pencegah pasangan berulang.
- [ ] Tombol **Salin Format WhatsApp** menghasilkan teks utuh termasuk salam Arab dan tanda `*bold*`.
- [ ] Halaman publik terpasang di Cloudflare Pages dan responsif di layar ponsel.