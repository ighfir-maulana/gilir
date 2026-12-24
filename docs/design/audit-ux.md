# Alur Kerja Admin dan Audit UI/UX

Diperiksa 22 Desember 2026 di database lokal dengan data uji. Layar sie kebersihan dan tombol diperiksa lagi 23 Desember 2026. Pengguna utama: admin pondok yang bukan orang IT, sering memakai ponsel.

## 1. Alur kerja

| Kapan | Yang dilakukan admin | Langkah |
|---|---|---|
| Sekali di awal | Tempel daftar nama santri, periksa teks pengumuman | Santri → Tambah santri |
| Seminggu sekali | Buat jadwal 7 malam, periksa, sahkan, kirim ringkasan ke grup | Beranda → Buat jadwal → Sahkan 7 malam dan bagikan |
| Setiap sore | Kirim pengumuman malam ini | Beranda → Bagikan ke WhatsApp |
| Ada yang mendadak berhalangan | Ganti orangnya, kirim ulang | Beranda → Ganti santri → pilih nama → Bagikan |
| Santri izin beberapa hari | Catat izin; Beranda meminta pengganti bila ia sudah terjadwal | Santri → tekan nama → Simpan |
| Santri datang atau keluar | Tambah, atau catat sudah keluar | Santri |

Admin tidak perlu menghafal alur ini. Bagian **Yang perlu dikerjakan** di Beranda menampilkan langkah berikutnya, urut dari yang paling mendesak: santri kurang dari 12, ada yang perlu diganti, rancangan menunggu disahkan, jadwal hampir habis, teks pengumuman kosong. Kalau tidak ada, tertulis "Semua beres".

Status jadwal hanya dua: **rancangan** (belum berlaku) dan **sah** (berlaku dan dihitung sebagai giliran).

## 2. Temuan dan perbaikan

| # | Temuan sebelum perbaikan | Dampak | Perbaikan |
|---|---|---|---|
| 1 | Mengganti satu orang di jadwal terbit butuh 5 langkah: batalkan, tulis alasan, tukar, publikasikan, salin | Tinggi | Satu layar, status tetap sah |
| 2 | Santri izin yang sudah terjadwal tidak memicu peringatan | Tinggi | Muncul sebagai tugas di Beranda |
| 3 | 38 santri harus diketik satu per satu | Tinggi | Tempel daftar nama sekaligus |
| 4 | Istilah teknis: draf, publikasi, template, kode aturan, nama tabel database | Tinggi | Bahasa sehari-hari di seluruh layar dan pesan kesalahan |
| 5 | Teks WA bisa gagal tersimpan tanpa pemberitahuan bila data awalnya kosong | Tinggi | Muncul pesan kesalahan |
| 6 | "Tandai keluar" dan "Hapus draf" langsung berjalan | Sedang | Ada konfirmasi yang menjelaskan akibatnya |
| 7 | Menyalin 7 malam mengulang seluruh catatan 7 kali | Sedang | Satu pesan ringkasan |
| 8 | Isian kata sandi tidak bisa dilihat; gangguan internet dilaporkan sebagai salah kata sandi | Sedang | Tombol "Lihat"; pesan dibedakan |
| 9 | Label editor teks kosong bagi pembaca layar | Sedang | Label diperbaiki |
| 10 | Garis kotak isian terlalu samar (1,4:1) | Sedang | 4,0:1 |
| 11 | Judul tab sama di semua halaman | Rendah | Judul per halaman |
| 12 | Lebar layar desktop kurang terpakai | Rendah | Wadah lebih lebar, daftar santri dua kolom |
| 13 | Warna biru-abu bergradasi terasa generik | Sedang | Hijau botol dengan satu aksen kunyit, lihat bagian 3a |
| 14 | Nama tombol "Lihat" di layar masuk berbeda bagi pembaca layar | Rendah | Disamakan |
| 15 | Di ponsel, garis penanda waktu melintasi nama santri sehingga tampak dicoret | Sedang | Bilah tipis di tepi bawah shift |
| 16 | Pilihan aktif hampir hitam, sebagian tombol simpan putih, sebagian tombol hapus hijau | Sedang | Satu aturan warna untuk semua layar, lihat bagian 3a |
| 17 | Penunjuk tetikus tidak berubah di atas tombol | Rendah | Semua yang bisa diklik memakai penunjuk tangan |

## 3. Hasil pengukuran

Alat: axe-core 4, aturan WCAG 2.0, 2.1, dan 2.2 tingkat A dan AA serta *best practice*. Diuji pada 13 keadaan layar (halaman, dialog, dan mode ubah), diulang setelah warna diganti. Layar masuk dan daftar rancangan diuji pada lebar 375 px.

| Lebar layar | Pelanggaran | Sasaran sentuh di bawah 44 px | Bergeser ke samping |
|---|---|---|---|
| 320 px (setara zoom 400%) | 0 | 0 | Tidak |
| 375 px (ponsel) | 0 | 0 | Tidak |
| 1280 px (desktop) | 0 | 0 | Tidak |

## 3a. Warna

Satu warna, hijau botol, dan satu aksen, kuning kunyit. Aksen hanya dipakai untuk yang bermakna: Subuh, siapa yang sedang jaga, jumlah tugas, dan menu aktif. Percobaan tiga warna kuat (merah, hijau, kuning) ditolak karena terlalu ramai. Setiap shift selalu ditandai nomor, jadi warna bukan satu-satunya petunjuk (WCAG 1.4.1).

| Dipakai untuk | Kode | Kontras |
|---|---|---|
| Shift 1, senja | `#3b7268` | Teks putih 5,5:1 |
| Shift 2, tengah malam; kepala halaman | `#063f3a` | Teks putih 11,8:1 |
| Shift 3, Subuh; tanda "Sedang jaga"; jumlah tugas | `#f6b93b` | Teks gelap 9,2:1 |
| Tombol utama | `#0b5a50` | Teks putih 8,1:1 |
| Latar | `#f5f7f5` | Teks utama 15,1:1 |
| Garis menu aktif, benang motif layar masuk | `#f6b93b` | 6,7:1 di atas hijau botol |

Batas minimal WCAG AA: 4,5:1 untuk teks, 3:1 untuk garis kontrol. Garis kotak isian: 4,0:1.

Tombol: hijau untuk tindakan utama, menyimpan, dan pilihan yang aktif; putih bergaris untuk tindakan lain; merah untuk menghapus.

## 4. Posisi terhadap standar

| Standar | Posisi |
|---|---|
| WCAG 2.2 AA | Lolos pemeriksaan otomatis. **Belum bisa disebut sesuai penuh**: alat otomatis hanya menangkap sebagian masalah |
| ISO 9241-110 (prinsip dialog) dan 10 heuristik Nielsen | Dipakai sebagai acuan perbaikan di atas; dinilai sendiri, bukan oleh penilai independen |
| ISO 9241-210 (desain berpusat pada manusia) | **Belum terpenuhi**: mensyaratkan evaluasi dengan pengguna sungguhan |

## 5. Yang belum dilakukan

1. **Uji dengan admin sungguhan** (sekitar 20 menit). Minta ia mengerjakan empat tugas tanpa dibantu: membuat jadwal seminggu, mengumumkan malam ini, mengganti yang berhalangan, mencatat izin. Catat di mana ia ragu. Target: semua selesai tanpa bertanya.
2. Uji dengan pembaca layar (TalkBack atau VoiceOver) dan hanya dengan papan ketik.
3. Uji tombol "Kirim ke WhatsApp" di ponsel Android dan iPhone sungguhan.
4. Lupa kata sandi secara mandiri. Saat ini kata sandi diatur ulang oleh pengelola lewat dashboard Supabase.
