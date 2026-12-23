# PRD — Piket Kebersihan

| Atribut | Nilai |
|---|---|
| Versi | 0.2 |
| Tanggal | 23 Desember 2026 |
| Status | Aturan disepakati; tahap 1 (hak akses per sie), tahap 2 (kuras kamar mandi), tahap 3 (bersih-bersih mingguan), dan tahap 4 (tandon dan rosok) selesai dibuat. Versi 0.2 memuat revisi sie kebersihan: PJ dan aturan teman sekelompok dihapus, area digilir lebih panjang, dan ada batasan per orang |
| Melengkapi | [`prd.md`](prd.md). Aturan jaga malam di sana tidak berubah |

Nama tempat, nama orang, dan teks pengumuman asli tidak ditulis di sini ([ADR 0004](../adr/0004-keep-deployment-details-out-of-the-repository.md)). Semuanya diisi pengurus di aplikasi.

## 1. Masalah

Sie kebersihan membagi empat macam piket dengan tangan. Tiga pengumuman mingguan yang dianalisis menunjukkan bahwa pembagiannya belum merata dan nama yang sama ditulis dengan ejaan berbeda.

## 2. Pengguna

Pengurus terbagi dalam dua **sie**. Satu akun milik satu sie, dan tiap sie punya admin dan operator sendiri.

| | Sie Ketertiban & Keamanan | Sie Kebersihan |
|---|---|---|
| Jadwal, riwayat, dan teks jaga malam | Kelola | Tidak terlihat |
| Jadwal, riwayat, dan teks kebersihan | Tidak terlihat | Kelola |
| Izin, cuti, dan sakit | Kelola | Kelola |
| Daftar santri | Kelola | Lihat |
| Pengurus | Sie sendiri | Sie sendiri |

## 3. Jenis piket

| Piket | Pola | Yang ikut |
|---|---|---|
| Kuras kamar mandi | Mingguan, dengan batas waktu beberapa hari | Bergiliran, 1 orang per tempat |
| Bersih-bersih mingguan | Mingguan | Semua yang tidak berhalangan dan bukan pengawas, dibagi ke area |
| Tandon | Sesuai keadaan | Bergiliran; jumlah orang diisi pengurus |
| Rosok | Sesuai keadaan | Bergiliran; pengurus hanya mengisi jumlah orang, tanpa tempat |

## 4. Aturan

| ID | Aturan | Sifat |
|---|---|---|
| CR-01 | Tiap jenis piket punya **antrean sendiri**. Yang dipilih adalah yang paling lama belum kebagian (belum pernah = terdepan), lalu yang jumlahnya paling sedikit. Antrean tidak hangus oleh waktu. | Keras |
| CR-02 | Yang sedang izin, cuti, atau sakit tidak dijadwalkan. | Keras |
| CR-03 | Yang berhalangan digantikan dan **tetap di depan antrean**, sehingga mendapat giliran berikutnya. | Keras |
| CR-04 | Satu orang tidak mendapat dua piket kebersihan di hari yang sama, dan sebisanya tidak dua piket bergiliran dalam seminggu. Kalau bertabrakan dengan antrean (CR-01), antrean yang menang. Bersih-bersih mingguan tidak dihitung karena diikuti semua orang. | Hari: keras. Minggu: lunak |
| CR-05 | Tempat yang sama tidak berulang dalam **2 giliran terakhir** orang itu. Untuk area mingguan, dalam **8 kali ikut terakhir**. Kalau tidak terhindarkan, dipilih yang paling lama berlalu. | Lunak |
| CR-06 | Dicabut di versi 0.2 (teman sekelompok tidak sama). | — |
| CR-07 | Dicabut di versi 0.2 (satu PJ per area). | — |
| CR-08 | Semua santri ikut, kecuali yang diatur di CR-13. | Keputusan |
| CR-09 | Semua tempat kuras berbobot sama. Tempat kecil boleh digabung menjadi satu tempat. | Keputusan |
| CR-10 | Tidak ada pemeriksaan bentrok dengan jaga malam, karena jadwal kedua sie saling tertutup. Jaga dini hari tidak membebaskan dari piket pagi. | Keputusan |
| CR-11 | Area, jumlah orang, dan catatan diatur pengurus. Area bisa dimatikan untuk satu minggu; pilihan area disalin dari minggu sebelumnya, dan jumlah orangnya menyesuaikan yang hadir. | Keras |
| CR-12 | Rosok bisa berdiri sendiri atau menjadi area mingguan. Keduanya mengisi antrean rosok yang sama, dan antrean itu didahulukan daripada CR-05. | Keras |
| CR-13 | Admin bisa menandai jenis piket yang tidak diikuti seseorang (misalnya pengawas) dan area mingguan yang tidak boleh diberikan kepadanya. Alasannya tidak disimpan, karena bisa berupa data kesehatan. | Keras |

## 5. Target keadilan

Diukur untuk 38 santri dengan 0–10% berhalangan. Angka dari simulasi awal; tes otomatis mesin pembagi menjadi acuan setelah dibuat.

| Ukuran | Target |
|---|---|
| Kuras: selisih jumlah giliran dalam setahun | ≤ 2 |
| Kuras: jarak antar-giliran | 4–5 minggu, paling lama 7 |
| Kuras: tempat berulang dalam 2 giliran | 0 |
| Tandon dan rosok: selisih jumlah giliran dalam setahun | ≤ 2 |
| Dua piket bergiliran dalam seminggu | ≤ 5% giliran |
| Mingguan: area berulang dalam 8 kali ikut, selain area rosok | ≤ 1% giliran |
| Mingguan: area terlarang yang diberikan | 0 |

Area rosok hanya bisa memenuhi jarak 8 kali bila orangnya paling banyak sepersembilan dari yang ikut.

## 6. Tahapan

1. Hak akses per sie.
2. Kuras kamar mandi.
3. Bersih-bersih mingguan dengan area.
4. Tandon dan rosok.

Di luar cakupan versi pertama: foto bukti, poin, denda, dan login santri.
