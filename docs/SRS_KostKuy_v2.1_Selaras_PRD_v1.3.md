# Software Requirements Specification (SRS)
# KostKuy – Aplikasi Pengelolaan Kost

| Informasi | Detail |
|---|---|
| Versi | 2.1 |
| Tanggal | 22 Desember 2026 |
| Status | Draft revisi – perlu validasi stakeholder |
| Proyek | Final Project Kelompok 12 – FWD |
| Produk | KostKuy |
| Dokumen acuan | PRD KostKuy v1.3, 22 Desember 2026 |
| Platform | Web responsif |
| Pengguna utama | Pemilik kost dan penyewa |

> **Kendali konsistensi:** Dokumen ini merupakan turunan kebutuhan dari PRD KostKuy v1.3. SRS menjabarkan kebutuhan produk menjadi kebutuhan sistem yang dapat dianalisis, dirancang, dan diuji. SRS ini tidak menetapkan keputusan bisnis baru. Hal yang belum diputuskan pada PRD tetap ditandai sebagai keputusan terbuka dan harus dikonfirmasi stakeholder.

---

## Riwayat Perubahan

| Versi | Tanggal | Keterangan |
|---|---|---|
| 1.0 | 12 November 2026 | SRS awal |
| 2.0 | 23 November 2026 | Revisi menyeluruh agar selaras dengan PRD KostKuy v1.2 |
| 2.1 | 22 Desember 2026 | Selaras dengan PRD KostKuy v1.3: pembayaran online Midtrans menggantikan unggah bukti transfer; reservasi kamar dengan DP oleh calon penyewa; kredit sewa menggantikan deposit; pengajuan pindah kamar oleh penyewa; status kamar Dipesan; kunci pilihan periode H-15. Kebutuhan baru SRS-FR-RSV-01 s.d. 05 dan SRS-FR-TEN-07 |

## Daftar Isi

1. Pendahuluan
2. Gambaran Umum Sistem
3. Aktor dan Hak Akses
4. Kebutuhan Fungsional
5. Kebutuhan Non-Fungsional
6. Aturan Bisnis dan Validasi Sistem
7. Model dan Status Data
8. Pemodelan Sistem
9. Kebutuhan Antarmuka dan Integrasi
10. Kriteria Penerimaan Sistem
11. Ketertelusuran Kebutuhan
12. Keputusan Terbuka dan Batasan

---

# 1. Pendahuluan

## 1.1 Tujuan Dokumen

Dokumen Software Requirements Specification (SRS) ini menjelaskan kebutuhan fungsional dan non-fungsional aplikasi KostKuy. Dokumen digunakan sebagai acuan bagi tim pengembang, penguji, dan stakeholder dalam memahami perilaku sistem serta memeriksa kesesuaian implementasi dengan kebutuhan produk.

## 1.2 Ruang Lingkup Produk

KostKuy adalah aplikasi web responsif untuk membantu satu pemilik mengelola satu properti kost. Sistem mencakup pengelolaan kamar, tipe kamar, fasilitas, akun penyewa, riwayat hunian, pengajuan pindah kamar, tagihan, pembayaran online melalui payment gateway dan pembayaran tunai, kredit sewa, reservasi kamar dengan uang muka (DP) oleh calon penyewa, notifikasi dalam aplikasi, keluhan, dashboard, dan laporan dasar.

MVP menggunakan:
- Backend Laravel REST API.
- Frontend React SPA.
- Database MySQL.
- Autentikasi API menggunakan Laravel Sanctum.
- Laravel Scheduler dan Queue untuk pekerjaan terjadwal/latar belakang.
- Penyimpanan privat untuk berkas yang memerlukan pembatasan akses.
- Payment gateway Midtrans (Snap dan notifikasi webhook) untuk pembayaran tagihan dan DP reservasi.

Teknologi di atas merupakan arsitektur awal yang ditetapkan pada PRD, bukan spesifikasi detail implementasi setiap modul.

## 1.3 Tujuan Sistem

Sistem harus membantu:
1. Pemilik mengelola data operasional kost secara terpusat.
2. Pemilik memantau tagihan, pembayaran, tunggakan, dan keluhan.
3. Penyewa melihat informasi kamar, masa hunian, dan tagihan miliknya.
4. Penyewa membayar tagihan secara online, mengajukan pindah kamar, dan menyampaikan keluhan.
5. Pemilik dan penyewa menelusuri riwayat transaksi dan perubahan yang relevan.
6. Calon penyewa memesan kamar kosong dan membayar DP secara online.

## 1.4 Istilah dan Definisi

| Istilah | Definisi |
|---|---|
| Pemilik | Pengguna yang mengelola satu properti kost |
| Penyewa | Pengguna yang menempati kamar kost |
| Occupancy | Catatan periode seorang penyewa menempati kamar |
| Invoice | Tagihan untuk satu periode sewa |
| Payment | Catatan percobaan atau transaksi pembayaran terhadap invoice |
| H-14 | Empat belas hari sebelum tanggal mulai periode sewa berikutnya |
| H-15 | Batas akhir Penyewa memilih periode bayar berikutnya; lima belas hari sebelum tanggal mulai periode tersebut |
| Calon penyewa (tamu) | Pengunjung landing page tanpa akun yang memesan kamar |
| Reservasi | Pemesanan satu kamar kosong oleh calon penyewa untuk tanggal masuk tertentu |
| DP | Uang muka reservasi yang dibayar online; setelah penempatan menjadi kredit sewa |
| Kredit sewa | Saldo milik occupancy (berasal dari DP) yang otomatis memotong tagihan Belum Bayar/Terlambat |
| Pengajuan pindah kamar | Permintaan Penyewa untuk pindah ke kamar kosong yang harus disetujui atau ditolak Pemilik |
| Payment gateway | Layanan pihak ketiga (Midtrans) yang memproses pembayaran online dan mengirim notifikasi status |
| Scheduler | Proses terjadwal untuk menjalankan pekerjaan otomatis |
| Queue | Antrean pekerjaan yang diproses di latar belakang |
| Idempotent | Operasi yang dijalankan ulang tidak menghasilkan efek ganda |
| UAT | User Acceptance Testing, pengujian penerimaan oleh pengguna/stakeholder |
| MVP | Minimum Viable Product, versi awal dengan kemampuan inti |

---

# 2. Gambaran Umum Sistem

## 2.1 Perspektif Produk

KostKuy merupakan aplikasi web dengan pemisahan frontend dan backend. React menyediakan antarmuka pengguna, Laravel menyediakan REST API dan business logic, sedangkan MySQL menyimpan data operasional dan histori.

Sistem menggunakan dua role pengguna terautentikasi, yaitu Pemilik dan Penyewa. Calon penyewa (tamu) dapat membuka landing page, melihat kamar kosong, dan membuat reservasi tanpa akun. Hak akses harus diperiksa oleh backend pada setiap endpoint yang membutuhkan autentikasi atau pembatasan data.

## 2.2 Fungsi Utama

Sistem menyediakan fungsi berikut:
1. Login, logout, perubahan password, reset password penyewa, dan penonaktifan akun.
2. Pengelolaan informasi kost (nama, alamat, nomor WhatsApp) dan peraturan kost.
3. Pengelolaan tipe kamar, harga, kamar, serta fasilitas kamar dan fasilitas bersama.
4. Pengelolaan akun dan profil penyewa.
5. Penempatan penyewa, pindah kamar (langsung oleh Pemilik atau melalui pengajuan Penyewa), keluar dari kost, dan riwayat hunian.
6. Penerbitan invoice pertama dan invoice periodik.
7. Pemilihan periode pembayaran 1, 6, atau 12 bulan.
8. Pembayaran online melalui Midtrans, pencatatan pembayaran tunai, kredit sewa, dan kuitansi PDF.
9. Notifikasi dalam aplikasi.
10. Pembuatan, pemrosesan, dan pemantauan keluhan.
11. Dashboard pemilik dan laporan dasar.
12. Landing page publik serta reservasi kamar dengan DP oleh calon penyewa.

## 2.3 Pengguna dan Karakteristik

### Pemilik
Pemilik bertanggung jawab mengelola data kost, kamar, penyewa, hunian, tagihan, pembayaran, fasilitas, keluhan, serta melihat dashboard dan laporan.

### Penyewa
Penyewa dapat melihat informasi hunian miliknya, memilih periode pembayaran berikutnya, melihat dan membayar invoice secara online, mengajukan pindah kamar, membaca notifikasi, dan membuat serta memantau keluhan.

### Calon Penyewa (Tamu)
Calon penyewa tidak memiliki akun. Calon penyewa dapat melihat informasi kost dan kamar kosong pada landing page, membuat reservasi untuk satu kamar, dan membayar DP secara online. Akun Penyewa dibuat saat Pemilik menempatkannya.

## 2.4 Lingkungan Operasional

| Komponen | Ketentuan pada PRD |
|---|---|
| Platform | Web responsif |
| Frontend | React SPA |
| Backend | Laravel REST API |
| Database | MySQL |
| Autentikasi API | Laravel Sanctum |
| Scheduler | Laravel Scheduler |
| Queue | Laravel Queue |
| File | Private storage |
| Zona waktu proses terjadwal | Asia/Jakarta |
| Payment gateway | Midtrans Snap, mode sandbox atau production melalui konfigurasi |

## 2.5 Batasan Lingkup

Fitur berikut tidak termasuk MVP:
- Notifikasi WhatsApp.
- Unggah bukti transfer manual oleh Penyewa (digantikan pembayaran online; lihat SRS-FR-BILL-04).
- Kontrak sewa digital.
- Tagihan listrik/air terpisah.
- Denda keterlambatan otomatis.
- Penugasan keluhan kepada teknisi eksternal.
- Pengumuman massal.
- Aplikasi native Android/iOS.
- Dukungan banyak lokasi atau banyak pemilik.
- Pembayaran sebagian oleh Penyewa. Potongan otomatis dari kredit sewa bukan pembayaran sebagian oleh Penyewa (lihat §6.7).
- Pengembalian dana otomatis. Pengembalian DP atau kredit sewa dilakukan Pemilik di luar sistem; sistem hanya mencatat keputusannya.
- Integrasi akuntansi eksternal.

---

# 3. Aktor dan Hak Akses

## 3.1 Daftar Aktor

| Aktor | Deskripsi |
|---|---|
| Pemilik | Pengelola properti kost dan administrator operasional |
| Penyewa | Penghuni kost yang mengakses data hunian dan transaksi miliknya |
| Calon penyewa (tamu) | Pengunjung tanpa akun yang membuat reservasi dan membayar DP |
| Sistem/Scheduler | Proses otomatis untuk penerbitan invoice, pengingat, kedaluwarsa reservasi, dan perubahan status otomatis yang ditetapkan PRD |
| Midtrans | Payment gateway eksternal yang memproses pembayaran online dan mengirim notifikasi status bertanda tangan |

## 3.2 Matriks Hak Akses

| Fungsi | Pemilik | Penyewa |
|---|---:|---:|
| Melihat seluruh kamar | Ya | Tidak |
| Mengelola kamar dan tipe kamar | Ya | Tidak |
| Mengelola fasilitas dan peraturan | Ya | Tidak |
| Melihat kamar sendiri | Ya | Ya |
| Membuat dan menonaktifkan akun penyewa | Ya | Tidak |
| Menempatkan, memindahkan, dan mengakhiri hunian | Ya | Tidak |
| Mengajukan atau membatalkan pengajuan pindah kamar | Tidak | Ya, untuk hunian sendiri |
| Menyetujui atau menolak pengajuan pindah kamar | Ya | Tidak |
| Melihat, menempatkan, dan membatalkan reservasi | Ya | Tidak |
| Melihat data penyewa lain | Ya | Tidak |
| Melihat tagihan sendiri | Ya | Ya |
| Memilih periode bayar berikutnya | Dapat membantu atas nama penyewa | Ya |
| Membayar tagihan secara online | Tidak | Ya |
| Memverifikasi/menolak bukti transfer lama yang masih menunggu | Ya | Tidak |
| Mencatat pembayaran tunai | Ya | Tidak |
| Membuat keluhan | Tidak | Ya |
| Menangani keluhan | Ya | Tidak |
| Melihat dashboard dan laporan | Ya | Tidak |
| Mengubah profil sendiri | Ya | Ya, terbatas |
| Mengubah nama dan nomor HP penyewa | Ya | Tidak |
| Melihat histori transaksi | Seluruh data properti | Data miliknya sendiri |

Calon penyewa (tamu) hanya dapat mengakses informasi publik kost, daftar kamar kosong, dan pembuatan serta pembayaran reservasi miliknya melalui kode reservasi.

**SRS-AUTH-01:** Backend wajib menerapkan pemeriksaan autentikasi, role, dan kepemilikan data pada endpoint yang relevan. Menyembunyikan menu pada frontend tidak dianggap sebagai pengamanan akses.

---

# 4. Kebutuhan Fungsional

Prioritas mengikuti PRD:
- **Must:** wajib untuk MVP.
- **Should:** dikerjakan jika kapasitas memungkinkan.
- **Could:** dapat ditunda.
- **Phase 2:** bukan bagian MVP.

Kode kebutuhan di bawah menjadi identitas kebutuhan SRS. Kode kebutuhan PRD dicantumkan sebagai referensi agar perubahan dapat ditelusuri.

## 4.1 Akun dan Autentikasi

### SRS-FR-AUTH-01 – Login
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-AUTH-01

Sistem harus menyediakan login menggunakan nomor HP dan password.

Kriteria:
- Nomor HP harus terdaftar dan akun aktif.
- Password diverifikasi menggunakan hash.
- Lima kegagalan login berturut-turut memicu penguncian sementara selama 15 menit.
- Pesan kegagalan tidak membocorkan apakah nomor HP terdaftar.

### SRS-FR-AUTH-02 – Pembuatan Akun Penyewa
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-AUTH-02

Sistem harus memungkinkan Pemilik membuat akun penyewa menggunakan password sementara.

Kriteria:
- Nomor HP unik.
- Penyewa wajib mengganti password pada login pertama.
- Penyewa harus melihat dan menyetujui informasi pemrosesan data sebelum mengakses fitur utama.
- Sistem menyimpan waktu dan versi persetujuan.

### SRS-FR-AUTH-03 – Reset Password Penyewa
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-AUTH-03

Sistem harus memungkinkan Pemilik memulai reset password penyewa.

Kriteria:
- Password lama tidak ditampilkan.
- Kredensial sementara wajib diganti pada login berikutnya.
- Aktivitas reset dicatat.

### SRS-FR-AUTH-04 – Penonaktifan Akun
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-AUTH-04

Sistem harus memungkinkan akun dinonaktifkan sehingga akun tersebut tidak dapat login. Data dan riwayat transaksi tetap disimpan.

### SRS-FR-AUTH-05 – Perubahan Password
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-AUTH-05

Sistem harus memungkinkan pengguna mengubah password sendiri setelah memasukkan password saat ini atau mengikuti prosedur pemulihan yang ditetapkan.

### SRS-FR-AUTH-06 – Pemulihan Akun
**Aktor:** Penyewa, Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-AUTH-06

Sistem mendukung proses pemulihan akun melalui verifikasi Pemilik. Mekanisme OTP tidak termasuk MVP kecuali disepakati stakeholder.

## 4.2 Pengaturan Kost, Kamar, dan Fasilitas

### SRS-FR-MST-01 – Pengaturan Informasi Kost
**Aktor:** Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-PROP-01

Sistem memungkinkan Pemilik mengelola nama kost, alamat, kontak pengelola, dan informasi dasar lainnya.

### SRS-FR-MST-02 – Peraturan Kost
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-PROP-02

Sistem memungkinkan Pemilik mengelola peraturan kost dan menampilkan informasi tersebut kepada Penyewa.

### SRS-FR-MST-03 – Tipe Kamar dan Harga
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-ROOM-01

Sistem memungkinkan Pemilik mengelola tipe kamar dan harga untuk periode 1, 6, dan 12 bulan.

Kriteria:
- Harga ditetapkan berdasarkan tipe kamar dan periode pembayaran.
- Riwayat masa berlaku harga dapat dikelola.
- Perubahan harga master tidak mengubah invoice yang telah diterbitkan.

### SRS-FR-MST-04 – Data Kamar
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-ROOM-02

Sistem memungkinkan Pemilik menambah, melihat, mengubah, dan mengelola data kamar.

Kriteria:
- Nomor kamar unik dalam properti.
- Data kamar terhubung dengan tipe kamar.
- Status terisi/kosong ditentukan dari occupancy aktif.
- Status perbaikan dikelola secara terpisah.

### SRS-FR-MST-05 – Fasilitas Kamar
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-FAC-01

Sistem memungkinkan Pemilik mencatat fasilitas pada kamar dan menampilkan fasilitas kamar kepada Penyewa terkait.

### SRS-FR-MST-06 – Fasilitas Bersama
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-FAC-02

Sistem memungkinkan Pemilik mengelola fasilitas bersama pada properti dan menampilkan informasinya kepada Penyewa.

### SRS-FR-MST-07 – Riwayat Kondisi Fasilitas
**Aktor:** Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-FAC-03

Sistem memungkinkan Pemilik mencatat kondisi fasilitas beserta foto dan catatan jika dokumentasi diperlukan. Histori kondisi fasilitas kamar dan fasilitas bersama dibedakan.

## 4.3 Data Penyewa dan Hunian

### SRS-FR-TEN-01 – Data Penyewa
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-TEN-01

Sistem menyimpan data:
- Nama.
- Nomor HP unik.
- Foto diri (opsional).
- Pekerjaan.
- Kontak darurat: nama, hubungan, dan nomor HP.

Tanggal masuk dicatat pada data occupancy. KTP tidak diminta pada MVP.

### SRS-FR-TEN-02 – Satu Penyewa Utama per Kamar
**Aktor:** Sistem  
**Prioritas:** Must  
**Referensi PRD:** F-TEN-02

Sistem harus mencegah lebih dari satu occupancy aktif pada kamar yang sama. Kebutuhan penghuni tambahan berada di luar asumsi MVP dan memerlukan perubahan scope/model data.

### SRS-FR-TEN-03 – Penempatan Penyewa
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-TEN-03

Sistem harus memungkinkan Pemilik menempatkan penyewa pada kamar yang tersedia.

Data yang diperlukan:
- Data penyewa.
- Kamar.
- Tanggal masuk.
- Periode bayar awal.
- Reservasi asal, jika penempatan berasal dari reservasi yang DP-nya sudah dibayar.

Kriteria:
- Ketersediaan kamar diperiksa kembali saat penyimpanan. Penempatan hanya ke kamar Kosong, atau ke kamar Dipesan bila berasal dari reservasi yang menahan kamar tersebut.
- Sistem membuat occupancy aktif.
- Jika berasal dari reservasi, DP menjadi saldo kredit sewa occupancy dan memotong tagihan pertama.
- Sistem membuat tagihan pertama sesuai aturan tanggal masuk.
- Proses penyimpanan inti dilakukan secara atomik.

### SRS-FR-TEN-04 – Pindah Kamar
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-TEN-04

Sistem harus memungkinkan Pemilik memindahkan penyewa ke kamar kosong dengan menentukan tanggal pindah, baik secara langsung maupun dengan menyetujui pengajuan Penyewa (SRS-FR-TEN-07). Kedua jalur menjalankan proses yang sama.

Kriteria:
- Tanggal pindah tidak boleh sebelum tanggal mulai occupancy lama, dan kamar tujuan harus Kosong.
- Occupancy lama ditutup dengan status `moved` dan occupancy baru dibuat.
- Riwayat kedua occupancy tetap tersimpan.
- Invoice yang sudah terbit tidak berubah. Siklus tagihan tidak dimulai ulang.
- Harga kamar baru berlaku mulai periode tagihan berikutnya. Prorata untuk sisa periode berjalan tidak dihitung.
- Saldo kredit sewa ikut pindah ke occupancy baru.
- Selisih harga atau penyesuaian manual dapat dicatat pada kolom catatan.
- Pengajuan pindah kamar yang masih menunggu pada occupancy lama dibatalkan otomatis.

### SRS-FR-TEN-05 – Keluar dari Kost
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-TEN-05

Sistem harus memungkinkan Pemilik mencatat tanggal keluar dan penyelesaian sisa kredit sewa.

Kriteria:
- Occupancy ditutup.
- Akun penyewa dinonaktifkan dan seluruh token login dicabut setelah proses keluar selesai.
- Jika masih ada saldo kredit sewa, Pemilik wajib memilih Dikembalikan atau Hangus. Pilihan dicatat sebagai transaksi kredit sewa dan saldo menjadi nol.
- Pengajuan pindah kamar yang masih menunggu dibatalkan otomatis.
- Tagihan belum lunas tetap tersedia dalam laporan tunggakan.
- Riwayat transaksi tidak dihapus.
- Kamar tersedia kembali hanya jika tidak memiliki occupancy aktif dan tidak sedang diperbaiki.

### SRS-FR-TEN-06 – Riwayat Penyewa
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-TEN-06

Sistem harus menampilkan riwayat hunian, tagihan, pembayaran, transaksi kredit sewa, pengajuan pindah kamar, dan keluhan milik penyewa.

### SRS-FR-TEN-07 – Pengajuan Pindah Kamar oleh Penyewa
**Aktor:** Penyewa, Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-TEN-07

Sistem harus memungkinkan Penyewa mengajukan pindah ke kamar kosong, dan Pemilik menyetujui atau menolaknya.

Kriteria:
- Penyewa memilih kamar tujuan dari daftar kamar Kosong, tanggal pindah (paling cepat hari ini), dan alasan wajib.
- Daftar kamar menampilkan harga pada paket periode Penyewa dan selisihnya terhadap kamar sekarang. Kamar yang tipe kamarnya belum memiliki harga untuk paket tersebut tidak dapat dipilih.
- Satu occupancy hanya boleh memiliki satu pengajuan berstatus Menunggu.
- Penyewa dapat membatalkan pengajuan miliknya selama masih Menunggu.
- Pemilik melihat kamar sekarang dan kamar tujuan beserta tarif, sisa tagihan belum lunas, dan saldo kredit sewa sebelum memutuskan.
- Penyewa dengan tagihan belum lunas tetap boleh mengajukan; keputusan ada pada Pemilik.
- Persetujuan menjalankan proses SRS-FR-TEN-04. Jika kamar tujuan sudah tidak Kosong, persetujuan ditolak dan pengajuan tetap Menunggu.
- Penolakan wajib disertai alasan yang dikirim ke Penyewa.
- Pemilik menerima notifikasi saat pengajuan dibuat atau dibatalkan; Penyewa menerima notifikasi saat pengajuan disetujui atau ditolak.

## 4.4 Tagihan dan Pembayaran

### SRS-FR-BILL-01 – Penerbitan Tagihan Otomatis
**Aktor:** Sistem/Scheduler  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-01

Sistem menerbitkan tagihan 14 hari sebelum periode baru dimulai.

Kriteria:
- Scheduler berjalan setiap hari pukul 07.00 WIB.
- Sistem memeriksa occupancy aktif.
- Invoice tidak boleh terbit ganda untuk occupancy dan periode yang sama.
- Kegagalan pembuatan invoice dicatat dan dapat diproses ulang dengan aman.

### SRS-FR-BILL-02 – Pemilihan Periode Bayar
**Aktor:** Penyewa, Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-02

Penyewa dapat memilih periode 1, 6, atau 12 bulan paling lambat H-15.

Kriteria:
- Jika Penyewa tidak memilih, periode sebelumnya digunakan.
- Backend menolak perubahan pilihan setelah batas H-15. Halaman Penyewa menampilkan tanggal batas tersebut.
- Pilihan hanya dapat dibuat untuk periode yang harganya sudah diatur pada tipe kamar Penyewa.
- Pilihan dikunci setelah invoice terbit.
- Perubahan setelah penerbitan dilakukan Pemilik melalui pembatalan dan penerbitan ulang dengan alasan.

### SRS-FR-BILL-03 – Daftar Tagihan
**Aktor:** Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-03

Sistem menampilkan nomor invoice, periode, nominal, potongan kredit sewa, sisa yang harus dibayar, jatuh tempo, dan status kepada Penyewa sesuai hak aksesnya, beserta aksi pembayaran online untuk invoice yang dapat dibayar.

### SRS-FR-BILL-04 – Pembayaran Online
**Aktor:** Penyewa, Midtrans  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-04

Sistem memungkinkan Penyewa membayar invoice Belum Bayar atau Terlambat secara online melalui Midtrans Snap. Fitur ini menggantikan unggah bukti transfer manual pada SRS v2.0.

Kriteria:
- Nominal transaksi sama dengan sisa invoice setelah potongan kredit sewa.
- Setiap percobaan memiliki `order_id` unik. Transaksi lama yang masih menunggu digantikan saat Penyewa membuka pembayaran baru.
- Status pembayaran ditentukan dari notifikasi Midtrans yang tanda tangannya terverifikasi, atau dari sinkronisasi status ke Midtrans. Status dari browser Penyewa tidak dipercaya.
- Pemrosesan notifikasi bersifat idempotent: notifikasi yang sama tidak melunasi invoice dua kali.
- Pembayaran berhasil langsung menjadi `approved`, invoice menjadi Lunas, dan Pemilik menerima notifikasi. Penyewa melihat status Lunas di halaman tagihannya.
- Pembayaran yang gagal, kedaluwarsa, atau dibatalkan menjadi `rejected` dan invoice kembali Belum Bayar atau Terlambat.
- Kredensial server Midtrans hanya disimpan di backend.
- Bukti transfer lama yang masih menunggu tetap dapat diverifikasi Pemilik (SRS-FR-BILL-05).

### SRS-FR-BILL-05 – Verifikasi Pembayaran
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-05

Sistem memungkinkan Pemilik menerima atau menolak bukti transfer lama yang masih menunggu verifikasi. Pembayaran online tidak memerlukan verifikasi manual karena statusnya dikonfirmasi oleh payment gateway.

Kriteria:
- Pemilik memeriksa kesesuaian nominal dan bukti.
- Jika diterima, invoice menjadi Lunas.
- Jika ditolak, alasan wajib diisi.
- Jika ditolak, invoice kembali menjadi Belum Bayar atau Terlambat berdasarkan tanggal jatuh tempo.
- Penyewa menerima notifikasi.
- Histori keputusan tetap tersimpan.

### SRS-FR-BILL-06 – Pembayaran Tunai
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-06

Sistem memungkinkan Pemilik mencatat pembayaran tunai dari halaman invoice.

Kriteria:
- Nominal dan tanggal pembayaran wajib dicatat.
- Pemilik yang mencatat disimpan.
- Invoice menjadi Lunas setelah transaksi dicatat dan dikonfirmasi.

### SRS-FR-BILL-07 – Pembayaran Penuh
**Aktor:** Sistem  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-07

Pembayaran oleh Penyewa, online maupun tunai, harus melunasi seluruh sisa invoice. Pengecualiannya adalah kredit sewa: saldo kredit otomatis memotong invoice Belum Bayar atau Terlambat sebagai pembayaran `rent_credit` yang `approved`, lalu sisa invoice dilunasi dengan satu pembayaran penuh.

### SRS-FR-BILL-08 – Kuitansi
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Could  
**Referensi PRD:** F-BILL-08

Setiap pembayaran berstatus `approved` dapat menghasilkan kuitansi PDF yang dapat diunduh Pemilik dan Penyewa terkait. Kuitansi dibuat per pembayaran; invoice yang sebagian dipotong kredit sewa memuat rincian tagihan, potongan DP, dan jumlah dibayar. Kuitansi memuat nomor kuitansi, penerima pembayaran, metode pembayaran, dan kontak kost. Pembayaran yang belum atau tidak disetujui tidak dapat menghasilkan kuitansi.

### SRS-FR-BILL-09 – Status Invoice
**Aktor:** Sistem  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-09

Sistem mengelola status invoice:
- Belum Bayar.
- Menunggu Verifikasi.
- Lunas.
- Terlambat.
- Batal.

Transisi status divalidasi backend. Invoice Batal tidak dapat dibayar atau diubah menjadi Lunas tanpa proses penerbitan invoice pengganti.

### SRS-FR-BILL-10 – Histori Pembayaran
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-10

Sistem menyimpan histori setiap percobaan pembayaran dan perubahan status.

Kriteria:
- Percobaan pembayaran baru, termasuk transaksi online yang gagal atau kedaluwarsa, tidak menghapus percobaan sebelumnya.
- Alasan penolakan disimpan.
- Pihak yang melakukan verifikasi dan waktunya dicatat.
- Histori hanya dapat dilihat Pemilik dan Penyewa terkait sesuai hak akses.

### SRS-FR-BILL-11 – Pembatalan dan Penerbitan Ulang Invoice
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-BILL-11

Sistem memungkinkan Pemilik membatalkan invoice dengan alasan wajib dan menerbitkan invoice pengganti jika diperlukan.

Kriteria:
- Invoice lama tetap tersimpan dengan status Batal.
- Invoice pengganti memiliki referensi ke invoice sebelumnya.
- Nomor invoice tidak digunakan ulang.

## 4.5 Keluhan

### SRS-FR-CMP-01 – Membuat Keluhan
**Aktor:** Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-CMP-01

Sistem memungkinkan Penyewa membuat keluhan dengan data:
- Kategori: fasilitas tidak sesuai, kerusakan, kebersihan, keamanan, atau lainnya.
- Fasilitas terkait, opsional untuk kategori Lainnya.
- Urgensi: biasa atau darurat.
- Judul dan deskripsi.
- Foto 1–3 buah, minimal satu foto, masing-masing maksimal 5 MB.

### SRS-FR-CMP-02 – Notifikasi Keluhan
**Aktor:** Sistem, Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-CMP-02

Sistem mengirim notifikasi dalam aplikasi kepada Pemilik ketika keluhan dibuat. Keluhan darurat harus ditandai dan diprioritaskan pada daftar keluhan.

### SRS-FR-CMP-03 – Status Keluhan
**Aktor:** Pemilik, Penyewa, Sistem  
**Prioritas:** Must  
**Referensi PRD:** F-CMP-03

Sistem mengelola status:
- Dikirim.
- Diterima.
- Diproses.
- Selesai.
- Dikonfirmasi.

Kriteria:
- Setelah Pemilik menandai Selesai, Penyewa dapat memilih “Masalah sudah beres” atau “Belum beres”.
- Jika belum beres, status kembali ke Diproses.
- Jika tidak ada respons selama tiga hari kalender, status otomatis menjadi Dikonfirmasi.
- Perubahan status dicatat dalam histori.

### SRS-FR-CMP-04 – Komentar Keluhan
**Aktor:** Pemilik, Penyewa  
**Prioritas:** Should  
**Referensi PRD:** F-CMP-04

Sistem memungkinkan Pemilik dan Penyewa bertukar komentar pada detail keluhan, termasuk foto.

### SRS-FR-CMP-05 – Akar Masalah dan Tindakan
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-CMP-05

Saat menyelesaikan keluhan, Pemilik mengisi:
- Kategori penyebab: usia/pemakaian wajar, kesalahan pemakaian penyewa, kualitas barang/pemasangan, faktor eksternal, atau lainnya.
- Catatan penyebab.
- Tindakan yang dilakukan.
- Biaya perbaikan, boleh nol.

### SRS-FR-CMP-06 – Perbandingan Kondisi Fasilitas
**Aktor:** Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-CMP-06

Sistem dapat menampilkan foto kondisi awal fasilitas berdampingan dengan foto keluhan jika dokumentasi awal tersedia.

### SRS-FR-CMP-07 – Riwayat dan Pola Masalah
**Aktor:** Pemilik  
**Prioritas:** Could  
**Referensi PRD:** F-CMP-07

Sistem dapat menampilkan histori keluhan per kamar dan fasilitas. Fasilitas dengan minimal dua keluhan dalam enam bulan diberi label “Sering bermasalah”.

## 4.6 Dashboard dan Laporan

### SRS-FR-DASH-01 – Dashboard Pemilik
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-DASH-01

Sistem menampilkan:
- Kamar terisi, kosong, dan dalam perbaikan.
- Pemasukan bulan ini berdasarkan pembayaran lunas.
- Total tunggakan.
- Bukti transfer menunggu verifikasi.
- Keluhan belum selesai.

### SRS-FR-DASH-02 – Daftar Penunggak
**Aktor:** Pemilik  
**Prioritas:** Must  
**Referensi PRD:** F-DASH-02

Sistem menampilkan nama penyewa, kamar, nominal tunggakan, dan jumlah hari keterlambatan.

### SRS-FR-DASH-03 – Fasilitas Sering Bermasalah
**Aktor:** Pemilik  
**Prioritas:** Could  
**Referensi PRD:** F-DASH-03

Sistem dapat menampilkan fasilitas yang memenuhi ambang keluhan berulang sesuai ketentuan PRD.

### SRS-FR-DASH-04 – Ekspor Excel
**Aktor:** Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-DASH-04

Sistem memungkinkan Pemilik mengekspor laporan pembayaran, tunggakan, dan biaya perbaikan untuk rentang tanggal tertentu.

Kriteria:
- Filter tanggal diterapkan konsisten.
- Total laporan sesuai dengan sumber data dashboard untuk definisi dan rentang tanggal yang sama.
- Data ekspor mengikuti hak akses Pemilik.

## 4.7 Notifikasi

### SRS-FR-NOTIF-01 – Notifikasi Dalam Aplikasi
**Aktor:** Sistem, Pemilik, Penyewa  
**Prioritas:** Must  
**Referensi PRD:** F-NOTIF-01

Sistem menyediakan notifikasi dalam aplikasi melalui ikon lonceng dan daftar notifikasi.

Kriteria:
- Notifikasi memiliki status sudah/belum dibaca.
- Pengguna hanya melihat notifikasi miliknya.
- Kegagalan pemrosesan dicatat.
- Notifikasi tidak dibuat berulang untuk event yang sama akibat scheduler berjalan ulang.

### SRS-FR-NOTIF-02 – Notifikasi WhatsApp
**Aktor:** Sistem  
**Prioritas:** Phase 2  
**Referensi PRD:** F-NOTIF-02

Integrasi WhatsApp bukan bagian MVP. Penyedia dan biaya ditentukan sebelum fase 2.

### SRS-FR-NOTIF-03 – Retry WhatsApp
**Aktor:** Sistem  
**Prioritas:** Phase 2  
**Referensi PRD:** F-NOTIF-03

Pada fase 2, setiap pengiriman WhatsApp dicatat dan kegagalan dicoba ulang maksimal tiga kali dengan jeda yang ditentukan. Notifikasi aplikasi tetap menjadi kanal utama.

## 4.8 Reservasi dan Uang Muka (DP)

### SRS-FR-RSV-01 – Landing Page Publik
**Aktor:** Calon penyewa  
**Prioritas:** Should  
**Referensi PRD:** F-RSV-01

Sistem menyediakan halaman publik tanpa login yang menampilkan informasi kost, tipe kamar beserta harga, fasilitas, kamar kosong, dan kontak WhatsApp kost. Data pribadi penyewa tidak ditampilkan.

### SRS-FR-RSV-02 – Membuat Reservasi
**Aktor:** Calon penyewa  
**Prioritas:** Should  
**Referensi PRD:** F-RSV-02

Calon penyewa dapat memesan satu kamar Kosong dengan mengisi nama, nomor HP, email, periode bayar (1, 6, atau 12 bulan), dan tanggal masuk (paling cepat hari ini).

Kriteria:
- Kamar dikunci menjadi Dipesan saat reservasi dibuat. Pemeriksaan ketersediaan dan penguncian dilakukan secara atomik.
- Nomor HP yang sudah terdaftar sebagai akun ditolak sebelum kamar dikunci, kecuali mantan penyewa dengan nama yang sama.
- Satu nomor HP hanya boleh memiliki satu reservasi Menunggu Pembayaran.
- Pembuatan reservasi dibatasi per alamat IP untuk mencegah penyalahgunaan.
- Calon penyewa menerima kode reservasi untuk memantau statusnya.

### SRS-FR-RSV-03 – Pembayaran DP
**Aktor:** Calon penyewa, Midtrans  
**Prioritas:** Should  
**Referensi PRD:** F-RSV-03

Calon penyewa membayar DP tetap sebesar Rp500.000 secara online melalui Midtrans Snap.

Kriteria:
- Batas bayar DP mengikuti masa tahan reservasi yang dapat dikonfigurasi (bawaan 30 menit). Lewat batas, reservasi menjadi Kedaluwarsa dan kamar kembali Kosong oleh scheduler.
- Jika calon penyewa menutup pembayaran tanpa membayar, reservasi dilepas dan kamar kembali Kosong, kecuali Midtrans sudah mencatat transaksi untuk reservasi tersebut.
- Sebelum DP dibayar, calon penyewa dapat mengubah nama, nomor HP, dan tanggal masuk.
- Status DP ditentukan dari notifikasi Midtrans yang terverifikasi atau sinkronisasi status, dengan aturan idempotensi yang sama seperti SRS-FR-BILL-04.
- DP yang diterima setelah reservasi tidak aktif atau kamar sudah tidak Dipesan dicatat sebagai Konflik Pembayaran dan tidak mengubah kamar.
- Pemilik menerima notifikasi saat DP dibayar.

### SRS-FR-RSV-04 – Pembatalan Reservasi dan Konflik DP
**Aktor:** Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-RSV-04

Kriteria:
- Pemilik dapat membatalkan reservasi. Untuk reservasi yang DP-nya sudah dibayar, Pemilik wajib memilih DP Dikembalikan atau Hangus; pilihan Hangus wajib beralasan.
- Pemilik menutup reservasi Konflik Pembayaran setelah DP dikembalikan di luar sistem.
- Sistem hanya mencatat keputusan dan tidak memindahkan dana.
- Kamar dilepas menjadi Kosong saat reservasi dibatalkan, kecuali sudah dihuni.

### SRS-FR-RSV-05 – Penempatan dari Reservasi
**Aktor:** Pemilik  
**Prioritas:** Should  
**Referensi PRD:** F-RSV-05

Pemilik menempatkan calon penyewa dari reservasi yang DP-nya sudah dibayar (SRS-FR-TEN-03).

Kriteria:
- Akun Penyewa dibuat dengan nama dari reservasi. Nomor HP dapat dikoreksi Pemilik. Mantan penyewa yang cocok menggunakan akun lamanya.
- DP menjadi kredit sewa dan memotong tagihan pertama.
- Reservasi berubah menjadi Ditempatkan.

---

# 5. Kebutuhan Non-Fungsional

## 5.1 Responsivitas

**SRS-NFR-01:** Antarmuka harus nyaman digunakan pada perangkat desktop, tablet, dan smartphone. Layout harus menyesuaikan ukuran layar dan menyediakan navigasi serta form yang dapat digunakan tanpa konten terpotong.

## 5.2 Kinerja

**SRS-NFR-02:** Halaman utama dan daftar data harus memuat secara wajar pada kondisi jaringan dan infrastruktur yang disepakati. Target angka waktu respons formal belum ditetapkan pada PRD dan tidak boleh dianggap sebagai kriteria final sebelum disepakati.

## 5.3 Keamanan

**SRS-NFR-03:** Sistem harus:
- Menerapkan autentikasi dan otorisasi pada backend.
- Membatasi akses Penyewa hanya pada data miliknya.
- Menyimpan password dalam bentuk hash.
- Memvalidasi file berdasarkan ukuran, MIME type, dan ekstensi.
- Menyimpan foto penyewa, bukti pembayaran, dan foto keluhan secara privat.
- Membatasi akses file menggunakan otorisasi atau signed URL dengan masa berlaku.
- Tidak menampilkan stack trace atau informasi sensitif pada error produksi.
- Tidak menyimpan secret dan kredensial pada repository.

## 5.4 Privasi dan Perlindungan Data

**SRS-NFR-04:** Sistem harus:
- Mengumpulkan data sesuai kebutuhan operasional.
- Tidak meminta KTP pada MVP.
- Menampilkan informasi tujuan penggunaan data sebelum persetujuan.
- Menyimpan waktu dan versi persetujuan.
- Membatasi akses foto diri, kontak darurat, dan bukti transfer.
- Mendukung kebijakan retensi dan penghapusan/anonimisasi sesuai keputusan yang disepakati dan kewajiban yang berlaku.
- Menjaga integritas catatan transaksi ketika data pribadi ditangani.

## 5.5 Keandalan dan Penanganan Kegagalan

**SRS-NFR-05:** Sistem harus:
- Mencatat kegagalan scheduler dan queue.
- Memungkinkan proses gagal dicoba ulang tanpa membuat data duplikat.
- Memastikan kegagalan notifikasi tidak membatalkan transaksi utama.
- Menampilkan pesan kesalahan yang dapat dipahami pengguna.
- Memisahkan target availability formal sampai kebutuhan operasional dan infrastruktur diketahui.

## 5.6 Integritas Data

**SRS-NFR-06:** Sistem harus:
- Menjaga relasi data hunian, invoice, pembayaran, kredit sewa, reservasi, dan keluhan.
- Mencegah satu kamar memiliki lebih dari satu occupancy aktif.
- Mencegah invoice ganda untuk occupancy dan periode yang sama.
- Menyimpan snapshot harga pada invoice.
- Mempertahankan histori transaksi dan perubahan status.
- Menggunakan transaksi database pada operasi multi-data yang saling bergantung.

## 5.7 Backup dan Pemulihan

**SRS-NFR-07:** Sistem harus mendukung:
- Backup database harian.
- Retensi awal minimal tujuh hari.
- Penyimpanan backup terpisah dari server aplikasi jika infrastruktur memungkinkan.
- Dokumentasi prosedur restore.
- Pengujian restore secara berkala.
- Strategi backup untuk file upload.

## 5.8 Usability dan Aksesibilitas

**SRS-NFR-08:** Antarmuka harus:
- Menyediakan label form yang jelas.
- Menampilkan pesan validasi yang menjelaskan perbaikan input.
- Tidak membedakan status hanya dengan warna.
- Menggunakan label tombol yang mudah dipahami.
- Menyediakan loading, empty state, dan error state pada alur utama.

---

# 6. Aturan Bisnis dan Validasi Sistem

Bagian ini menerjemahkan aturan bisnis PRD menjadi aturan yang harus ditegakkan oleh sistem. Aturan yang masih berstatus usulan atau menunggu keputusan stakeholder tidak boleh diperlakukan sebagai keputusan final.

## 6.1 Periode Sewa

1. Periode sewa dimulai dari tanggal mulai occupancy.
2. Periode pembayaran adalah 1, 6, atau 12 bulan.
3. Periode berikutnya dihitung dari tanggal awal siklus.
4. Jika tanggal awal 29–31 dan bulan tujuan lebih pendek, tanggal jatuh tempo menggunakan hari terakhir bulan tersebut.
5. Sistem menggunakan anchor date yang disimpan agar tanggal siklus tidak bergeser permanen secara tidak disengaja.

## 6.2 Jadwal Tagihan dan Notifikasi

Definisi H adalah tanggal mulai periode sewa berikutnya.

| Waktu | Kejadian | Penerima | Kanal MVP |
|---|---|---|---|
| H-21 | Pengingat memilih periode bayar (batas H-15) | Penyewa | Aplikasi |
| H-14 | Tagihan diterbitkan | Penyewa | Aplikasi |
| H-7 | Pengingat jatuh tempo jika belum lunas | Penyewa | Aplikasi |
| H-3 | Pengingat jatuh tempo jika belum lunas | Penyewa | Aplikasi |
| H-0 | Pengingat jatuh tempo jika belum lunas | Penyewa | Aplikasi |
| H+1 dan setiap 3 hari | Pemberitahuan terlambat | Penyewa dan Pemilik | Aplikasi |
| Pembayaran online berhasil | Tagihan lunas | Pemilik | Aplikasi |
| Bukti transfer lama diverifikasi | Diterima/ditolak | Penyewa | Aplikasi |
| DP reservasi dibayar | Perlu penempatan | Pemilik | Aplikasi |
| Pengajuan pindah kamar dibuat atau dibatalkan | Perlu keputusan | Pemilik | Aplikasi |
| Pengajuan pindah kamar diputuskan | Disetujui/ditolak | Penyewa | Aplikasi |
| Keluhan dibuat/status berubah | Pembaruan keluhan | Pihak terkait | Aplikasi |

Scheduler berjalan setiap hari pukul 07.00 WIB menggunakan zona waktu `Asia/Jakarta`.

## 6.3 Penentuan Nominal Invoice

Nominal invoice diambil dari harga tipe kamar dan periode pembayaran yang berlaku saat invoice diterbitkan. Invoice menyimpan snapshot deskripsi harga, periode bulan, harga satu periode, tanggal periode, dan tanggal jatuh tempo. Perubahan harga master tidak mengubah invoice lama.

## 6.4 Pencegahan Invoice Ganda

1. Sistem tidak membuat dua invoice untuk occupancy dan periode yang sama.
2. Pembuatan invoice harus idempotent.
3. Constraint database atau transaksi digunakan untuk mendukung pencegahan duplikasi.
4. Scheduler yang dijalankan ulang tidak boleh membuat invoice baru untuk periode yang sama.

## 6.5 Tunggakan dan Tagihan Berikutnya

Usulan perilaku teknis pada PRD:
- Invoice periode baru dapat diterbitkan sesuai siklus meskipun invoice lama belum lunas, kecuali stakeholder menetapkan kebijakan berbeda.
- Setiap invoice memiliki status dan periode sendiri.
- Dashboard menampilkan total tunggakan sebagai agregasi invoice yang belum lunas dan telah melewati jatuh tempo.
- Kebijakan perpanjangan atau pemilihan periode baru saat menunggak masih perlu dikonfirmasi.

## 6.6 Bukti Ditolak dan Pengingat

Aturan ini berlaku untuk bukti transfer lama yang masih menunggu verifikasi dan untuk pembayaran online yang menunggu konfirmasi payment gateway.

1. Saat bukti diunggah, invoice masuk status Menunggu Verifikasi.
2. Pengingat jatuh tempo dihentikan sementara selama status Menunggu Verifikasi.
3. Jika bukti ditolak, invoice kembali ke Belum Bayar atau Terlambat berdasarkan tanggal jatuh tempo.
4. Pengingat berikutnya dijadwalkan kembali sesuai status dan jadwal yang relevan.
5. Bukti, alasan penolakan, dan waktu keputusan tetap tersimpan.

## 6.7 Pembayaran

- Jalur pembayaran Penyewa adalah online melalui Midtrans atau tunai kepada Pemilik.
- Pembayaran oleh Penyewa harus melunasi seluruh sisa invoice.
- Kredit sewa otomatis memotong invoice Belum Bayar atau Terlambat sebelum pembayaran lain. Akibatnya satu invoice dapat memiliki dua pembayaran berhasil: potongan kredit sewa dan pelunasan sisanya.
- Satu invoice dapat memiliki beberapa percobaan pembayaran karena transaksi online dapat gagal atau kedaluwarsa.
- Pembayaran tunai dicatat oleh Pemilik dan langsung berstatus `approved`.
- Saat invoice dibatalkan, kredit sewa yang sudah memotongnya dikembalikan ke saldo.
- Pembayaran yang telah diverifikasi tidak dihapus langsung. Koreksi dilakukan melalui proses pembatalan/penyesuaian yang tercatat.

## 6.8 Pindah Kamar

- Pindah kamar dilakukan Pemilik secara langsung atau dengan menyetujui pengajuan Penyewa.
- Kamar tujuan harus Kosong pada saat proses dijalankan.
- Occupancy lama ditutup dan occupancy baru dibuat dalam satu transaksi.
- Invoice yang telah diterbitkan tidak diubah, dan siklus tagihan berlanjut dari anchor date yang sama.
- Harga kamar baru berlaku mulai periode tagihan berikutnya. Prorata tidak dihitung.
- Saldo kredit sewa ikut pindah.
- Penyewa dengan tunggakan boleh mengajukan pindah; Pemilik memutuskan dengan melihat sisa tagihan.
- Satu occupancy hanya memiliki satu pengajuan Menunggu. Pengajuan Menunggu dibatalkan otomatis bila occupancy berubah karena pindah langsung atau keluar.

## 6.9 Keluar dan Kredit Sewa

Deposit pada SRS v2.0 digantikan oleh kredit sewa.

- Kredit sewa berasal dari DP reservasi yang dicatat saat penempatan.
- Kredit sewa otomatis memotong invoice Belum Bayar atau Terlambat milik occupancy tersebut.
- Setiap pemotongan kredit tercatat sebagai pembayaran `rent_credit` pada invoice yang dipotong. Pengembalian atau penghangusan sisa saldo saat keluar dicatat sebagai transaksi kredit `refunded` atau `forfeited`.
- Saat penyewa keluar dengan saldo tersisa, Pemilik wajib memilih Dikembalikan atau Hangus. Pengembalian dana dilakukan di luar sistem.
- Detail transaksi kredit dapat dilihat pada riwayat occupancy.

## 6.10 Status Kamar

Status tampilan kamar:
- Terisi jika terdapat occupancy aktif.
- Dipesan jika kamar sedang ditahan oleh reservasi yang menunggu pembayaran DP atau sudah dibayar dan belum ditempatkan.
- Kosong jika tidak ada occupancy aktif, tidak ditahan reservasi, dan kamar tidak dalam perbaikan.
- Perbaikan jika Pemilik menetapkan kamar dalam kondisi perbaikan.

Kamar Dipesan tidak dapat dipilih untuk penempatan biasa, pindah kamar, atau reservasi lain.

Occupancy aktif menjadi sumber utama penentuan hunian.

## 6.11 Status Keluhan

| Status awal | Aksi | Status berikutnya |
|---|---|---|
| Dikirim | Pemilik menerima | Diterima |
| Diterima | Pemilik mulai menangani | Diproses |
| Diproses | Pemilik menyelesaikan | Selesai |
| Selesai | Penyewa menyatakan beres | Dikonfirmasi |
| Selesai | Penyewa menyatakan belum beres | Diproses |
| Selesai | Tidak ada respons selama 3 hari kalender | Dikonfirmasi |

Setiap transisi menyimpan pengguna, waktu, status lama, status baru, dan catatan jika ada.

---

# 7. Model dan Status Data

Bagian ini hanya menetapkan kebutuhan informasi dan aturan integritas pada tingkat SRS. Struktur tabel, tipe data, indeks, dan constraint teknis rinci ditetapkan pada dokumen ERD dan Data Dictionary.

## 7.1 Kelompok Data

| Kelompok | Informasi yang dikelola |
|---|---|
| Akun | Role, nama, nomor HP, password ter-hash, status akun, status login, persetujuan data |
| Profil penyewa | Pekerjaan dan kontak darurat |
| Properti | Informasi dasar kost, kontak WhatsApp, peraturan |
| Kamar | Nomor, lantai, tipe kamar, status perbaikan |
| Tipe kamar dan harga | Nama tipe, deskripsi, harga periode, masa berlaku |
| Fasilitas | Fasilitas kamar, fasilitas bersama, kondisi dan histori kondisi |
| Occupancy | Penyewa, kamar, tanggal mulai/akhir, anchor siklus, periode bayar berikutnya, saldo kredit sewa, status |
| Invoice | Nomor, occupancy, periode, nominal snapshot, jatuh tempo, status, alasan pembatalan, invoice pengganti |
| Payment | Invoice, metode (`gateway`, `cash`, `rent_credit`, transfer lama), nominal, tanggal, referensi gateway, bukti lama, status, alasan penolakan, verifikator |
| Histori pembayaran | Perubahan status pembayaran dan aktor |
| Transaksi kredit sewa | Penyelesaian sisa saldo saat keluar: jenis (`refunded`, `forfeited`), nominal, catatan, tanggal, pencatat. Pemotongan kredit tercatat sebagai Payment `rent_credit` |
| Reservasi | Kode, kamar, nama, nomor HP, email, periode, tanggal masuk, nominal DP, referensi gateway, batas bayar, status, nasib DP saat dibatalkan |
| Pengajuan pindah kamar | Penyewa, occupancy, kamar tujuan, tanggal pindah, alasan, status, alasan penolakan, pemutus, waktu keputusan |
| Keluhan | Penyewa, kamar/fasilitas, kategori, urgensi, deskripsi, status, akar masalah, tindakan, biaya |
| Notifikasi | Penerima, jenis, isi, status baca, referensi objek |
| Audit | Aktor, objek, tindakan, nilai sebelum/sesudah yang aman untuk dicatat |

## 7.2 Status Occupancy

- `active`: penyewa sedang menempati kamar.
- `moved`: occupancy lama ditutup karena pindah kamar.
- `ended`: occupancy ditutup karena penyewa keluar.

Pindah kamar membuat occupancy lama berstatus `moved` dan membuat occupancy baru berstatus `active`. Riwayat occupancy tidak dihapus.

## 7.3 Status Invoice

| Status | Makna |
|---|---|
| Belum Bayar | Invoice diterbitkan dan belum lunas |
| Menunggu Verifikasi | Pembayaran online menunggu konfirmasi payment gateway, atau bukti transfer lama menunggu pemeriksaan Pemilik |
| Lunas | Pembayaran penuh telah diterima/diverifikasi |
| Terlambat | Invoice melewati jatuh tempo dan belum lunas |
| Batal | Invoice dibatalkan oleh Pemilik dengan alasan |

Invoice Lunas tidak kembali menjadi Belum Bayar melalui operasi normal. Invoice Batal tidak dapat dibayar. Koreksi invoice dilakukan dengan pembatalan dan penerbitan invoice pengganti.

## 7.4 Status Payment

| Status | Makna |
|---|---|
| `pending` | Transaksi online menunggu konfirmasi, atau bukti transfer lama menunggu verifikasi |
| `approved` | Pembayaran diterima |
| `rejected` | Pembayaran ditolak, gagal, kedaluwarsa, atau digantikan transaksi baru |

Pembayaran tunai dan potongan kredit sewa dibuat langsung sebagai `approved`. Pembayaran online menjadi `approved` setelah dikonfirmasi payment gateway. Aktor dan waktu pencatatan tetap disimpan.

## 7.5 Status Keluhan

Status keluhan adalah Dikirim, Diterima, Diproses, Selesai, dan Dikonfirmasi. Transisi hanya dapat dilakukan melalui aksi yang diizinkan sesuai role dan status sebelumnya.

## 7.6 Aturan Integritas Data

1. Nomor HP akun harus unik.
2. Nomor kamar harus unik dalam properti.
3. Satu kamar hanya boleh memiliki satu occupancy aktif.
4. Satu invoice hanya boleh diterbitkan satu kali untuk occupancy dan periode yang sama.
5. Nominal uang disimpan sebagai integer dalam Rupiah.
6. Invoice menyimpan snapshot harga saat diterbitkan.
7. Pembayaran terverifikasi tidak dihapus melalui operasi normal.
8. Histori status dan audit log tidak dapat diubah oleh Penyewa.
9. Penghapusan data mempertimbangkan relasi transaksi dan kebijakan retensi.
10. Penempatan, pindah kamar, keluar, penerbitan invoice, verifikasi pembayaran, dan perubahan reservasi menggunakan transaksi database jika melibatkan beberapa perubahan yang saling bergantung.
11. Satu occupancy hanya boleh memiliki satu pengajuan pindah kamar berstatus Menunggu.
12. Satu nomor HP hanya boleh memiliki satu reservasi Menunggu Pembayaran.
13. Saldo kredit sewa tidak boleh negatif.

## 7.7 Status Reservasi

| Status | Makna |
|---|---|
| `pending_payment` | Kamar ditahan, DP belum dibayar |
| `paid` | DP diterima, menunggu penempatan |
| `placed` | Calon penyewa sudah ditempatkan |
| `cancelled` | Dibatalkan oleh calon penyewa sebelum bayar atau oleh Pemilik |
| `expired` | Batas bayar DP terlewati |
| `payment_conflict` | DP diterima setelah reservasi tidak aktif; menunggu pengembalian manual |

## 7.8 Status Pengajuan Pindah Kamar

| Status | Makna |
|---|---|
| `pending` | Menunggu keputusan Pemilik |
| `approved` | Disetujui dan Penyewa sudah dipindahkan |
| `rejected` | Ditolak Pemilik dengan alasan |
| `cancelled` | Dibatalkan Penyewa, atau gugur karena occupancy berubah |

---

# 8. Pemodelan Sistem

Diagram pada bagian ini menggambarkan batas sistem dan alur utama. Diagram merupakan representasi kebutuhan, bukan pengganti detail desain database atau kontrak API.

## 8.1 Use Case Diagram

```mermaid
flowchart LR
    Owner[/"Pemilik"/]
    Tenant[/"Penyewa"/]
    Guest[/"Calon Penyewa"/]
    Scheduler[["Sistem / Scheduler"]]
    Gateway[["Midtrans"]]

    subgraph KostKuy["Sistem KostKuy"]
        UC1([Login dan Kelola Akun])
        UC2([Kelola Informasi Kost])
        UC3([Kelola Kamar, Tipe, Harga])
        UC4([Kelola Fasilitas])
        UC5([Kelola Data Penyewa])
        UC6([Kelola Occupancy])
        UC7([Lihat Kamar Saya])
        UC8([Lihat Tagihan])
        UC9([Pilih Periode Pembayaran])
        UC10([Bayar Tagihan Online])
        UC11([Verifikasi Pembayaran])
        UC12([Catat Pembayaran Tunai])
        UC13([Kelola Kredit Sewa])
        UC14([Buat dan Pantau Keluhan])
        UC15([Tangani Keluhan])
        UC16([Lihat Dashboard dan Laporan])
        UC17([Terima Notifikasi])
        UC18([Terbitkan Invoice Terjadwal])
        UC19([Kirim Pengingat])
        UC20([Ajukan Pindah Kamar])
        UC21([Putuskan Pengajuan Pindah])
        UC22([Reservasi dan Bayar DP])
        UC23([Kelola Reservasi])
        UC24([Konfirmasi Status Pembayaran])
    end

    Owner --> UC1
    Owner --> UC2
    Owner --> UC3
    Owner --> UC4
    Owner --> UC5
    Owner --> UC6
    Owner --> UC11
    Owner --> UC12
    Owner --> UC13
    Owner --> UC15
    Owner --> UC16
    Owner --> UC17
    Owner --> UC21
    Owner --> UC23

    Tenant --> UC1
    Tenant --> UC7
    Tenant --> UC8
    Tenant --> UC9
    Tenant --> UC10
    Tenant --> UC14
    Tenant --> UC17
    Tenant --> UC20

    Guest --> UC22

    Scheduler --> UC18
    Scheduler --> UC19
    Gateway --> UC24
```

## 8.2 Activity Diagram – Pembayaran Online

```mermaid
flowchart TD
    A([Mulai]) --> B[Penyewa membuka daftar invoice]
    B --> C[Memilih invoice Belum Bayar atau Terlambat]
    C --> D[Sistem menghitung sisa setelah potongan kredit sewa]
    D --> E[Sistem membuat transaksi Midtrans dengan order_id unik]
    E --> F[Payment pending; transaksi lama yang menggantung digantikan]
    F --> G[Penyewa membayar di jendela Snap]
    G --> H[Midtrans mengirim notifikasi bertanda tangan]
    H --> I{Tanda tangan dan nominal valid?}
    I -- Tidak --> J[Abaikan dan catat log]
    I -- Ya --> K{Status transaksi}
    K -- Berhasil --> L[Payment approved]
    L --> M[Invoice menjadi Lunas]
    M --> N[Notifikasi kepada Pemilik]
    K -- Gagal atau kedaluwarsa --> O[Payment rejected]
    O --> P[Invoice kembali Belum Bayar atau Terlambat]
    K -- Menunggu --> Q[Invoice Menunggu Verifikasi]
    N --> S([Selesai])
    P --> S
    J --> S
    Q --> S
```

Notifikasi yang dikirim ulang oleh Midtrans tidak mengubah hasil kedua kalinya. Penyewa juga dapat meminta sinkronisasi status bila notifikasi terlambat.

## 8.3 Activity Diagram – Penempatan Penyewa

```mermaid
flowchart TD
    A([Mulai]) --> B[Pemilik mengisi data penyewa]
    B --> C[Pemilik memilih kamar, tanggal masuk, periode awal, dan reservasi asal bila ada]
    C --> D{Data valid dan nomor HP unik?}
    D -- Tidak --> E[Tampilkan kesalahan]
    E --> B
    D -- Ya --> F[Sistem memeriksa ketersediaan kamar]
    F --> G{Kamar tersedia?}
    G -- Tidak --> H[Tampilkan kamar tidak tersedia]
    H --> C
    G -- Ya --> I[Buat akun dan profil penyewa]
    I --> J[Buat occupancy aktif]
    J --> K[Jika dari reservasi, DP menjadi kredit sewa]
    K --> L[Buat invoice pertama dan potong dengan kredit sewa]
    L --> M{Seluruh proses berhasil?}
    M -- Tidak --> N[Batalkan seluruh perubahan inti]
    M -- Ya --> O[Simpan transaksi]
    O --> P[Tampilkan hasil penempatan]
    N --> E
    P --> Q([Selesai])
```

## 8.4 Activity Diagram – Keluhan

```mermaid
flowchart TD
    A([Mulai]) --> B[Penyewa mengisi keluhan dan mengunggah foto]
    B --> C{Data dan foto valid?}
    C -- Tidak --> D[Tampilkan kesalahan]
    D --> B
    C -- Ya --> E[Buat keluhan berstatus Dikirim]
    E --> F[Notifikasi kepada Pemilik]
    F --> G[Pemilik menerima keluhan]
    G --> H[Status menjadi Diterima]
    H --> I[Pemilik mulai menangani]
    I --> J[Status menjadi Diproses]
    J --> K[Pemilik mencatat penyebab, tindakan, dan biaya]
    K --> L[Status menjadi Selesai]
    L --> M{Respons Penyewa dalam 3 hari?}
    M -- Tidak --> N[Sistem mengubah status menjadi Dikonfirmasi]
    M -- Ya --> O{Masalah sudah beres?}
    O -- Ya --> N
    O -- Tidak --> P[Status kembali Diproses]
    P --> I
    N --> Q([Selesai])
```

## 8.5 Activity Diagram – Pindah Kamar

```mermaid
flowchart TD
    A([Mulai]) --> B{Siapa yang memulai?}
    B -- Pemilik --> C[Pemilik memilih occupancy aktif, kamar tujuan, dan tanggal pindah]
    B -- Penyewa --> R[Penyewa memilih kamar tujuan, tanggal, dan alasan]
    R --> S[Pengajuan Menunggu; notifikasi kepada Pemilik]
    S --> T{Pemilik memutuskan}
    T -- Tolak dengan alasan --> U[Pengajuan Ditolak; notifikasi kepada Penyewa]
    U --> L
    T -- Setujui --> D
    C --> D{Kamar tujuan Kosong?}
    D -- Tidak --> E[Tampilkan kamar tidak tersedia; pengajuan tetap Menunggu]
    E --> L
    D -- Ya --> F[Tutup occupancy lama dengan status moved]
    F --> G[Buat occupancy baru pada kamar tujuan]
    G --> H[Pertahankan invoice lama dan pindahkan kredit sewa]
    H --> I[Simpan catatan perpindahan]
    I --> J[Commit transaksi]
    J --> K[Perbarui ketersediaan kamar; notifikasi kepada Penyewa bila dari pengajuan]
    K --> L([Selesai])
```

---

# 9. Kebutuhan Antarmuka dan Integrasi

## 9.1 Antarmuka Pengguna

Sistem menyediakan antarmuka berbeda sesuai role.

### Antarmuka Pemilik
Minimal mencakup:
- Dashboard.
- Pengaturan kost.
- Kamar dan tipe kamar.
- Fasilitas.
- Data penyewa.
- Occupancy dan riwayat penyewa.
- Invoice dan pembayaran.
- Saldo kredit sewa.
- Reservasi.
- Pengajuan pindah kamar.
- Keluhan.
- Laporan.
- Notifikasi.

### Antarmuka Penyewa
Minimal mencakup:
- Kamar Saya.
- Informasi fasilitas dan peraturan.
- Masa hunian.
- Daftar dan detail invoice.
- Pemilihan periode bayar.
- Pembayaran online.
- Pengajuan pindah kamar.
- Histori pembayaran dan kuitansi.
- Keluhan dan komentar.
- Notifikasi.
- Profil terbatas.

### Antarmuka Publik
Minimal mencakup landing page berisi informasi kost, tipe kamar dan harga, kamar kosong, kontak WhatsApp, serta form reservasi dan pembayaran DP.

Susunan visual, wireframe, komponen, dan desain final ditetapkan pada dokumen UI/UX terpisah.

## 9.2 Antarmuka Perangkat Lunak

| Komponen | Kebutuhan |
|---|---|
| React SPA | Mengakses REST API untuk menampilkan dan mengirim data |
| Laravel REST API | Menangani autentikasi, otorisasi, validasi, business logic, dan transaksi |
| MySQL | Menyimpan data utama dan histori |
| Laravel Scheduler | Menjalankan penerbitan invoice dan pengingat terjadwal |
| Laravel Queue | Memproses pekerjaan latar belakang |
| Private storage | Menyimpan foto penyewa, bukti transfer lama, foto kondisi fasilitas, dan foto keluhan |
| Midtrans | Membuat transaksi Snap, mengirim notifikasi status ke endpoint webhook, dan melayani pengecekan status transaksi |

## 9.3 Format dan Komunikasi

- API menggunakan base path `/api/v1` sebagai rancangan awal.
- Request dan response umum menggunakan JSON.
- Upload file menggunakan `multipart/form-data`.
- Format respons dan error harus konsisten.
- Endpoint sensitif harus menerapkan autentikasi dan otorisasi.
- Detail kontrak endpoint, parameter, payload, dan response final ditetapkan pada API Specification.

## 9.4 Integrasi Eksternal

**Midtrans (MVP).** Dipakai untuk pembayaran tagihan dan DP reservasi. Kebutuhan:
- Server key hanya disimpan di backend; client key boleh dikirim ke frontend.
- Endpoint webhook publik memverifikasi tanda tangan SHA-512 dan dibatasi laju permintaannya.
- Nominal pada notifikasi dicocokkan dengan nominal transaksi yang tersimpan.
- Pemrosesan idempotent dan dapat direkonsiliasi melalui pengecekan status.
- Mode sandbox atau production diatur melalui konfigurasi.

**WhatsApp (Phase 2).** Tidak termasuk MVP. Memerlukan analisis vendor, biaya, keamanan credential, dan retry pada fase terpisah. Nomor WhatsApp kost pada MVP hanya ditampilkan sebagai tautan kontak.

---

# 10. Kriteria Penerimaan Sistem

Sistem dinyatakan memenuhi kebutuhan MVP apabila skenario utama berikut berhasil diuji.

## 10.1 Autentikasi dan Hak Akses
- Pemilik dan Penyewa dapat login menggunakan akun aktif.
- Akun nonaktif tidak dapat login.
- Password sementara wajib diganti pada login pertama.
- Lima kegagalan login berturut-turut memicu lockout 15 menit.
- Penyewa tidak dapat mengakses data penyewa lain melalui API.

## 10.2 Kamar dan Hunian
- Pemilik dapat mengelola tipe kamar, harga, kamar, dan fasilitas.
- Nomor kamar duplikat ditolak.
- Penempatan ke kamar tersedia berhasil.
- Penempatan ke kamar yang sudah memiliki occupancy aktif ditolak.
- Pindah kamar menyimpan occupancy lama dan membuat occupancy baru.
- Keluar dari kost menutup occupancy tanpa menghapus histori, menonaktifkan akun, dan mewajibkan keputusan atas sisa kredit sewa.
- Penyewa dapat mengajukan pindah kamar; Pemilik dapat menyetujui (Penyewa dipindahkan) atau menolak dengan alasan.
- Pengajuan kedua saat masih ada pengajuan Menunggu ditolak.

## 10.3 Tagihan dan Pembayaran
- Invoice pertama dapat dibuat saat penempatan sesuai aturan tanggal masuk.
- Invoice periodik diterbitkan pada H-14.
- Scheduler yang dijalankan ulang tidak menghasilkan invoice duplikat.
- Periode 1, 6, dan 12 bulan mengikuti aturan kalender dan anchor date.
- Perubahan harga master tidak mengubah invoice lama.
- Perubahan pilihan periode setelah batas H-15 ditolak.
- Penyewa dapat membayar secara online dan invoice menjadi Lunas setelah konfirmasi payment gateway.
- Notifikasi gateway dengan tanda tangan tidak valid ditolak, dan notifikasi ganda tidak melunasi dua kali.
- Pemilik dapat menerima atau menolak bukti transfer lama yang menunggu verifikasi.
- Pembayaran tunai dapat dicatat Pemilik.
- Pembayaran oleh Penyewa yang kurang dari sisa invoice ditolak; kredit sewa memotong invoice secara otomatis.
- Kuitansi PDF hanya tersedia untuk pembayaran `approved`.
- Histori percobaan pembayaran tetap tersedia.

## 10.4 Keluhan
- Penyewa dapat membuat keluhan dengan foto sesuai batas.
- Pemilik menerima notifikasi keluhan.
- Status keluhan mengikuti transisi yang diizinkan.
- Pemilik mencatat akar masalah, tindakan, dan biaya saat menyelesaikan keluhan.
- Keluhan otomatis dikonfirmasi setelah tiga hari kalender tanpa respons Penyewa setelah status Selesai.

## 10.5 Dashboard dan Notifikasi
- Dashboard menampilkan ringkasan kamar, pemasukan, tunggakan, verifikasi pembayaran, dan keluhan.
- Total pemasukan didasarkan pada pembayaran lunas.
- Notifikasi hanya dapat dilihat oleh penerimanya.
- Scheduler tidak membuat notifikasi duplikat untuk event yang sama.

## 10.6 Keamanan dan Operasional
- File privat tidak dapat diakses tanpa otorisasi.
- Validasi upload berjalan.
- Kegagalan scheduler dan queue dapat ditelusuri.
- Backup database berjalan sesuai konfigurasi.
- Prosedur restore tersedia dan telah diuji sebelum rilis.

## 10.7 Reservasi
- Calon penyewa dapat memesan kamar Kosong dan kamar menjadi Dipesan.
- Dua reservasi bersamaan untuk kamar yang sama tidak sama-sama berhasil.
- DP yang dibayar membuat reservasi Dibayar; batas bayar yang terlewati membuat reservasi Kedaluwarsa dan kamar Kosong.
- Pembatalan reservasi berbayar mewajibkan pilihan DP Dikembalikan atau Hangus.
- Penempatan dari reservasi mengubah DP menjadi kredit sewa yang memotong tagihan pertama.

---

# 11. Ketertelusuran Kebutuhan

Tabel ini menghubungkan kelompok kebutuhan SRS dengan kode kebutuhan pada PRD v1.3.

| Kelompok SRS | Referensi PRD |
|---|---|
| SRS-FR-AUTH | F-AUTH-01 s.d. F-AUTH-06 |
| SRS-FR-MST | F-PROP-01 s.d. F-PROP-02, F-ROOM-01 s.d. F-ROOM-02, F-FAC-01 s.d. F-FAC-03 |
| SRS-FR-TEN | F-TEN-01 s.d. F-TEN-07 |
| SRS-FR-BILL | F-BILL-01 s.d. F-BILL-11 |
| SRS-FR-CMP | F-CMP-01 s.d. F-CMP-07 |
| SRS-FR-DASH | F-DASH-01 s.d. F-DASH-04 |
| SRS-FR-NOTIF | F-NOTIF-01 s.d. F-NOTIF-03 |
| SRS-FR-RSV | F-RSV-01 s.d. F-RSV-05 |
| SRS-NFR-01 | NFR responsivitas |
| SRS-NFR-02 | NFR kinerja |
| SRS-NFR-03 | NFR keamanan |
| SRS-NFR-04 | NFR privasi dan perlindungan data |
| SRS-NFR-05 | NFR keandalan dan penanganan kegagalan |
| SRS-NFR-06 | NFR integritas data |
| SRS-NFR-07 | NFR backup dan pemulihan |
| SRS-NFR-08 | NFR usability dan aksesibilitas |

Setiap perubahan kebutuhan pada PRD harus diperiksa dampaknya terhadap kode kebutuhan SRS, diagram, rancangan database, API Specification, dan test case.

---

# 12. Keputusan Terbuka dan Batasan

## 12.1 Keputusan Terbuka dari PRD

Keputusan berikut belum ditetapkan sebagai aturan final:
1. Apakah penyewa dengan tunggakan boleh memperpanjang sewa.
2. Perhitungan sisa sewa jika penyewa keluar sebelum periode berakhir.
3. Apakah satu kamar dapat dihuni lebih dari satu orang.
4. Prosedur perubahan invoice yang telah diterbitkan selain pembatalan dan penerbitan ulang.
5. Konfirmasi apakah tanggal masuk selalu menjadi anchor siklus tagihan.
6. Lama retensi data pribadi setelah penyewa keluar.
7. Prosedur verifikasi perubahan nomor HP penyewa.

Keputusan yang sudah ditetapkan pada PRD v1.3:
- Pindah kamar saat ada tunggakan diperbolehkan; Pemilik memutuskan pada pengajuan dengan melihat sisa tagihan.
- Deposit diganti kredit sewa yang berasal dari DP, otomatis memotong tagihan, dan sisanya saat keluar dikembalikan atau dihanguskan atas pilihan Pemilik.
- Rekening tujuan transfer tidak diperlukan karena pembayaran Penyewa dilakukan online atau tunai.
- Harga kamar baru saat pindah berlaku mulai periode berikutnya tanpa prorata.

Semua butir tersebut harus tetap berstatus terbuka sampai stakeholder memberikan keputusan. Dokumen teknis turunan tidak boleh menetapkan jawaban sendiri.

## 12.2 Batasan Sistem

- Sistem memerlukan koneksi internet.
- Pembayaran online bergantung pada ketersediaan Midtrans. Pengembalian DP atau kredit sewa dilakukan Pemilik di luar sistem; sistem hanya mencatatnya.
- Notifikasi MVP tersedia di dalam aplikasi.
- Sistem tidak menyediakan pengelolaan teknisi eksternal.
- Sistem bukan aplikasi akuntansi penuh.
- Sistem hanya ditujukan untuk satu pemilik dan satu properti pada MVP.

## 12.3 Dokumen Turunan

Dokumen berikut harus dibuat berdasarkan SRS ini:
1. ERD Final dan Data Dictionary.
2. API Specification.
3. UI/UX Flow dan Design Document.
4. Test Plan, Test Case, dan UAT Checklist.
5. Development Backlog dan Task Breakdown.
6. Deployment dan Operations Guide.

---

## Catatan Penutup

SRS KostKuy v2.1 ini disusun dengan menjadikan PRD KostKuy v1.3 tanggal 22 Desember 2026 sebagai acuan kebutuhan produk. SRS ini menggantikan SRS v2.0 tanggal 23 November 2026 dan menyelaraskan dokumen dengan fitur yang sudah dibangun: pembayaran online, reservasi dengan DP, kredit sewa, dan pengajuan pindah kamar oleh Penyewa.

Dokumen ini belum menyatakan semua keputusan bisnis terbuka sebagai keputusan final. Implementasi harus mengikuti kebutuhan dan aturan yang telah disetujui stakeholder. Perubahan kebutuhan harus dicatat dan ditelusuri ke seluruh dokumen turunannya.
