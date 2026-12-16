# Audit Kesesuaian KostKuy terhadap PRD dan SRS

| | |
|---|---|
| Tanggal audit | 15 Desember 2026 |
| Kode yang diperiksa | branch `fix/qa-followup`, commit `84a962f`, sudah mencakup `main` (#58) |
| Dokumen acuan | PRD v1.2 (versi terbaru di repo, termasuk perubahan 8 Desember), SRS v2.0, API Specification v1.0, SDD v1.0 |
| Cara audit | membaca kode backend (Laravel) dan frontend (React), lalu membandingkannya butir per butir dengan PRD dan SRS. Tes tidak dijalankan ulang untuk audit ini. |

---

## 1. Kesimpulan singkat

**Fitur inti MVP sudah ada dan sebagian besar berjalan sesuai dokumen.** Login, hak akses, kamar dan fasilitas, penempatan dan pindah kamar, tagihan otomatis, transfer + verifikasi, tunai, kuitansi PDF, keluhan, dashboard, dan notifikasi dalam aplikasi sudah dibangun dan sebagian besar punya tes.

**Namun proyek ini belum sepenuhnya sesuai PRD dan SRS**, karena tiga hal:

1. **Ada tiga fitur besar yang menurut PRD §5.2 dan SRS §2.5 berada di luar MVP**: payment gateway Midtrans, reservasi kamar oleh calon penyewa (dengan DP Rp500.000), dan landing page publik.
2. **Model "deposit" di dokumen diganti "kredit sewa" di kode.** Akibatnya, pembayaran sebagian (yang juga di luar MVP) terjadi secara tidak langsung.
3. **Dokumennya sendiri tidak konsisten.** PRD hanya diubah di dua bagian (§6.2 no. 3–4 dan §9.9) untuk memasukkan DP dan kredit sewa. Bagian PRD lainnya, seluruh SRS, dan SDD masih menyatakan sebaliknya.

Selain itu ditemukan **beberapa kebutuhan yang belum lengkap** (lihat Bagian 5) dan **beberapa bug** (lihat Bagian 6).

### Rekap per area

| Area | Sesuai | Sebagian | Tidak ada / Berbeda | Catatan utama |
|---|:-:|:-:|:-:|---|
| Akun, login, hak akses, keamanan | 12 | 8 | 3 | Inti kuat; audit log, versi persetujuan, dan retensi data belum ada |
| Kamar, fasilitas, penyewa, hunian | 7 | 6 | 3 | Deposit diganti kredit sewa; checkout tidak menonaktifkan akun |
| Tagihan dan pembayaran | 9 | 5 | 2 | Midtrans + DP di luar MVP; ada bug pembatalan dan tagihan ganda |
| Keluhan, dashboard, notifikasi, tampilan | 7 | 7 | 1 | Backend kuat; sebagian fitur belum tampil di FE; ekspor masih CSV |

> Angka di atas adalah hitungan kasar dari tabel rinci para pemeriksa. Gunakan sebagai gambaran, bukan nilai pasti.

---

## 2. Kenapa ini bisa terjadi

Alasannya bisa dilacak dari riwayat commit dan dokumen di repo.

### 2.1 Landing page sudah dibuat sebelum lingkup dikunci

PRD v1.2 (23 November) menyatakan "Portal calon penyewa dan booking kamar" berada di luar MVP. Namun landing page sudah masuk sejak **25 November** lewat PR `Feat/checkout (#6)`. Jadi fitur di luar lingkup sudah ada sejak awal sprint, dan sejak itu terus dikembangkan.

### 2.2 Payment gateway diputuskan tim di tengah jalan

Pada **4 Desember** tim memutuskan pembagian tugas yang memasukkan integrasi **Midtrans Snap**. Integrasinya masuk ke `main` pada **8 Desember** lewat PR `Feat/payment (#52)`. Keputusan ini tidak disertai perubahan lingkup di PRD §5.2, PRD §6.3, SRS §2.5, atau SRS §9.4, yang semuanya masih berbunyi "payment gateway tidak termasuk MVP".

### 2.3 Dokumen hanya "ditambal" sebagian

Commit `08e9f0d memperbaiki bug service dan menambah fitur dp` (8 Desember) mengubah PRD **hanya di dua tempat**:

- §6.2 no. 3–4 (dari "deposit" menjadi "DP reservasi dan kredit sewa")
- §9.9 (dari "Keluar dan Deposit" menjadi "Keluar dan Kredit Sewa", termasuk "reservasi publik ... DP Rp500.000 melalui Midtrans")

Bagian lain yang seharusnya ikut berubah **tidak disentuh**:

| Dokumen | Bagian yang masih bertentangan dengan kode |
|---|---|
| PRD | §1 (baris ~61), §1.2 prinsip no. 5, §5.2, §6.1 (Pembayaran, Deposit, Pembayaran sebagian), §6.3, §7.3 langkah 5, §7.7, F-TEN-03, F-TEN-05, F-TEN-06, §12.4, §13.1 Phase 2, §15.1 |
| SRS | §2.5, §4.3 TEN-03/05/06, §6.7, §6.9 "Keluar dan Deposit", §6.10 (hanya 3 status kamar), §9.1 menu "Deposit", §9.4. **SRS tidak pernah diubah sejak 27 November.** |
| SDD | baris ~39–40 (gateway, booking, dan pembayaran sebagian di luar MVP), kolom `consent_version` yang tidak ada di database |
| API Spec | baris ~56 ("fitur di luar MVP tidak boleh ditambahkan") bertentangan dengan endpoint reservasi/DP di baris ~302–307 |

### 2.4 Perubahan model bisnis dicatat di laporan QA, bukan di SRS

Dokumen `Status_Perbaikan_QA_KostKuy_2026-12-13.md` menulis: *"Deposit tidak diaktifkan kembali ... karena model proyek sudah beralih ke DP/kredit sewa."* Keputusan sebesar ini seharusnya masuk ke PRD dan SRS. Yang terjadi, keputusannya hanya tercatat di laporan perbaikan QA.

### 2.5 Aturan pengendalian scope tidak dijalankan

PRD §14.6 mewajibkan tim **"melaporkan perubahan target kepada stakeholder"**, dan header PRD/SRS menyebut keduanya **"perlu validasi stakeholder"**. Di repo tidak ada jejak bahwa penambahan Midtrans, reservasi, atau kredit sewa sudah disetujui dan dicatat sebagai versi dokumen baru. Riwayat perubahan PRD masih berhenti di v1.2 (23 November).

### 2.6 Kode dikerjakan lebih dulu, dokumen menyusul

Banyak fitur dibuat lalu dokumennya disesuaikan belakangan, atau tidak disesuaikan sama sekali. Contoh:

- **Kode mati di frontend:** FE masih punya form transaksi deposit yang memanggil `POST /owner/occupancies/{id}/deposits`, padahal backend tidak menyediakan endpoint itu. FE dan BE berjalan dengan asumsi berbeda.
- **Pesan UI yang salah:** UI checkout menampilkan "akun penyewa dinonaktifkan", padahal backend tidak menonaktifkannya.

---

## 3. Daftar lengkap perubahan yang tidak ada di PRD/SRS

### 3.A Fitur yang menurut PRD §5.2 / SRS §2.5 berada **di luar MVP**, tetapi dibangun

| No | Fitur | Bukti di kode | Dampak |
|---|---|---|---|
| A1 | **Payment gateway Midtrans Snap** untuk membayar tagihan, termasuk webhook dan sinkronisasi status | `Tenant/GatewayPaymentController.php`, `Services/Gateway/MidtransService.php`, `MidtransReconciler.php`, `Gateway/MidtransWebhookController.php`, `config/midtrans.php` (aktif secara bawaan), `TenantBillsPage.jsx` | Ada endpoint publik (webhook) dan risiko bayar dua kali (sudah ditangani sebagian dengan `payment_conflict`) |
| A2 | **Reservasi kamar oleh calon penyewa** + **DP Rp500.000** lewat Midtrans, kamar ditahan 24 jam | `ReservationController.php`, `ReservationService.php`, `Models/Reservation.php`, `routes/api/v1/reservations.php`, `landing/RoomReservationModal.jsx`, scheduler `reservations:expire-pending` setiap menit | Ada aktor ketiga (tamu/calon penyewa) yang tidak ada di matriks hak akses §4.3 / SRS §3.2 |
| A3 | **Landing page publik** dan **katalog kamar tanpa login** | `fe-react/src/landing/*`, `App.jsx` (`/` = Landing), `routes/api/v1/rooms.php`, `room-types.php`, `facilities.php` (tanpa auth) | Bertentangan dengan matriks §4.3 "Melihat seluruh kamar: Penyewa – Tidak" |
| A4 | **Pembayaran sebagian (efektif)**: satu invoice bisa ditutup kredit sewa sebagian, lalu sisanya dibayar transfer, tunai, atau Snap | `RentCreditService::applyToInvoice`, `PaymentService::outstandingAmount` | Melanggar PRD §9.7 / SRS §6.7 "satu pembayaran berhasil per invoice". Kuitansi menjadi per pembayaran (bisa lebih dari satu per invoice) |

### 3.B Perubahan model bisnis yang **berbeda** dari PRD/SRS

| No | Perubahan | Bukti | Dampak |
|---|---|---|---|
| B1 | **Deposit diganti kredit sewa.** Deposit tidak lagi diinput saat penempatan (`deposit_amount` selalu 0), DP menjadi kredit yang otomatis memotong tagihan | `OccupancyManagementController.php` (~229), `RentCreditService.php`, migrasi `2026_12_08_000002_add_rent_credits.php` | Bertentangan dengan F-TEN-03, F-TEN-05, §7.3, §7.7, §15.1, dan SRS §6.9. Hanya PRD §9.9 versi baru yang mendukungnya |
| B2 | **Saldo deposit lama dikonversi otomatis menjadi kredit sewa** oleh migrasi database | `add_rent_credits.php` (~23–47) | SRS §6.9: "penggunaan deposit untuk menutup tunggakan tidak otomatis" |
| B3 | **Status kamar keempat `reserved`** | `Models/Room.php`, `DashboardController.php` | PRD §9.10 / SRS §6.10 hanya mengenal Kosong, Terisi, dan Perbaikan |
| B4 | **Status kamar disimpan di tabel `rooms`**, bukan dihitung dari hunian aktif | `RoomManagementController.php` | PRD menyarankan hunian (occupancy) sebagai sumber utama. Tetap aman karena diperbarui dalam transaksi yang sama |
| B5 | **Kuitansi per pembayaran**, bukan per invoice | `ReceiptController` (owner dan tenant) | Invoice yang dibayar sebagian dengan kredit menghasilkan dua kuitansi |
| B6 | **Ekspor laporan berupa CSV**, bukan Excel (.xlsx) | `ReportController.php` (ditandai `shortcut` di kode) | F-DASH-04 meminta Excel |
| B7 | **Kode status lockout 423**, sedangkan API Spec menyebut 429 | `AuthController.php` | Inkonsistensi dokumen dan kode |

### 3.C Tambahan yang **tidak disebut** di PRD/SRS (umumnya bermanfaat, tetapi perlu didokumentasikan)

| No | Tambahan | Bukti |
|---|---|---|
| C1 | **Onboarding sekaligus**: akun, profil, hunian, dan tagihan pertama dibuat dalam satu langkah. Data bisa diambil dari reservasi, dan password sementara ditampilkan sekali | `OccupancyManagementController::store` |
| C2 | **Pemilik boleh menentukan password awal penyewa sendiri** (API Spec menyebut password dibuat backend) | `User::NEW_TENANT_RULES` |
| C3 | **Dua endpoint penonaktifan** (`deactivate` dan `activation`), termasuk fitur mengaktifkan kembali | `TenantAccountController`, `routes/api/v1/owner.php` |
| C4 | **Pencabutan token** saat ganti password, reset, dan nonaktif; **token kedaluwarsa 7 hari** | `AuthController`, `EnsureAccountIsActive`, `SANCTUM_EXPIRATION_MINUTES=10080` |
| C5 | **Akun pemilik bawaan menolak password "password" di produksi** dan wajib ganti password | `OwnerSeeder.php` |
| C6 | **Foto dikompres dan diubah ke JPEG**, nama file diganti UUID, URL foto bertanda tangan berumur 30 menit | `ImageStorageService.php` |
| C7 | **Hitung mundur saat akun terkunci** di halaman login | `Login.jsx` |
| C8 | **Penyewa bisa mengubah sendiri pilihan lama sewa berikutnya**, dan pemilik mendapat notifikasi saat berubah | `TenantPortalController::updateNextPeriod`, `TenantDashboardPage.jsx` |
| C9 | **Notifikasi khusus Midtrans/DP** ke pemilik (di luar jadwal notifikasi §9.2) | `MidtransReconciler.php` |
| C10 | **Tautan chat WhatsApp manual (`wa.me`)** di landing, modal reservasi, dan login. Ini bukan notifikasi otomatis, jadi tidak melanggar F-NOTIF-02. Namun alur setelah DP bergantung pada WA, padahal PRD §1.2 prinsip 5 meminta proses utama bisa berjalan tanpa WhatsApp | `landing/content.js`, `RoomReservationModal.jsx`, `Login.jsx` |
| C11 | **Nomor WhatsApp kost ditulis langsung di kode** | `landing/content.js` |
| C12 | **Pemilik dan penyewa bisa menambah foto keluhan di status apa pun** | `ComplaintController.php` (`/complaints/{id}/photos`) |
| C13 | **Pemblokiran hapus**: tipe kamar yang masih dipakai, kamar yang punya riwayat, dan fasilitas yang dipakai kamar tidak bisa dihapus | controller manajemen kamar dan fasilitas |
| C14 | **Workflow deploy otomatis** ke hosting NF Academy lewat SFTP | `.github/workflows/deploy.yml` |

---

## 4. Kontradiksi di dalam dokumen (perlu diputuskan dulu)

| No | Kontradiksi | Letak |
|---|---|---|
| K1 | Gateway dan booking disebut **di luar MVP**, tetapi §9.9 mewajibkan reservasi publik dengan DP Midtrans | PRD §1, §5.2, §6.3, §12.4, §13.1 vs §9.9 |
| K2 | **Deposit** dicatat saat penempatan dan diselesaikan saat keluar, tetapi §9.9 menggantinya dengan kredit sewa | PRD §6.1, §7.3, §7.7, F-TEN-03/05/06, §15.1 vs §9.9 |
| K3 | PRD sudah memuat DP dan kredit sewa, sedangkan **SRS sama sekali belum** | PRD §9.9 vs SRS §2.5, §6.9, §9.1, §9.4 |
| K4 | SRS merujuk ID PRD `F-PROP-01/02` dan `F-FAC-01..03`, padahal ID itu tidak ada di PRD (yang ada `F-ROOM-0x`) | SRS §4.2 MST-01/02/05/06/07 |
| K5 | API Spec melarang fitur di luar MVP, tetapi juga memuat endpoint reservasi/DP | API Spec ~56 vs ~302–307 |
| K6 | SDD memuat kolom `consent_version`, tetapi database tidak punya | SDD vs migrasi `users` |

---

## 5. Kebutuhan PRD/SRS yang belum terpenuhi atau baru sebagian

### Akun dan keamanan
- **Aktivitas reset password tidak dicatat**, dan audit log secara umum belum ada (F-AUTH-03, SRS-FR-AUTH-03).
- **Versi persetujuan pemrosesan data tidak disimpan.** Yang tersimpan hanya waktunya, dan persetujuan hanya digabung ke alur ganti password (F-AUTH-02, §11.4).
- **Respons akun terkunci (423, berisi `locked_until`) bisa dipakai menebak nomor HP yang terdaftar** (F-AUTH-01: "pesan gagal tidak membocorkan nomor terdaftar").
- **Pemilik tidak bisa mengubah profilnya sendiri** (§4.3).
- **Belum ada mekanisme retensi atau penghapusan data pribadi** (§11.4, keputusan terbuka no. 9).
- **Rate limit belum dipasang** untuk ganti password, reset password, dan upload (§11.3).
- **Tes yang belum ada**: login akun nonaktif, middleware wajib ganti password, dan reset password (§16.2).

### Kamar, fasilitas, hunian
- **Riwayat perubahan harga tidak disimpan** (harga lama ditimpa), dan invoice tidak menyimpan snapshot nama tipe kamar (F-ROOM-01, §9.3).
- **Kontak pengelola tidak ada** di pengaturan kost (F-ROOM-08).
- **Halaman Kamar Saya tidak menampilkan kondisi dan foto fasilitas bersama** (F-ROOM-06).
- **Keluar kost tidak menonaktifkan akun penyewa**, padahal UI bilang sudah (F-TEN-05).
- **Penyelesaian sisa kredit saat keluar tidak dicatat**, hanya muncul peringatan di UI.
- **Riwayat penyewa belum terpadu**: keluhan dan pembayaran per penyewa belum ada di satu tampilan (F-TEN-06).
- **Pindah kamar saat ada tunggakan tidak diperingatkan sama sekali** (keputusan terbuka no. 2). Catatan selisih harga juga tidak diwajibkan.

### Tagihan dan pembayaran
- **Batas pemilihan periode H-15 dan penguncian setelah tagihan terbit belum diterapkan.** Penyewa bisa mengubah pilihan kapan saja (F-BILL-02).
- **Tidak ada pengaman tagihan ganda di database** (tidak ada unique index `occupancy_id + period_start`) (§9.4).
- **Penerbitan ulang tagihan belum lengkap** (F-BILL-11):
  - tidak ada kolom referensi ke tagihan lama;
  - tidak bisa mengganti periode;
  - tidak ada tombolnya di frontend;
  - penyewa tidak diberi tahu.
- **Kegagalan scheduler hanya ditulis ke konsol**, tanpa catatan untuk diproses ulang (F-BILL-01).

### Keluhan, dashboard, notifikasi
- **Riwayat status keluhan tidak ditampilkan di FE**, walaupun endpoint-nya ada (F-CMP-03).
- **Komentar keluhan tidak bisa menyertakan foto dari FE**, walaupun backend mendukung (F-CMP-04).
- **Perbandingan foto kondisi awal dan foto keluhan berupa tautan**, bukan gambar berdampingan. Fasilitas bersama juga tidak punya pembanding (F-CMP-06).
- **Label "Sering bermasalah" hanya ada di dashboard.** Riwayat per kamar dan per fasilitas belum ada (F-CMP-07).
- **Nominal tunggakan memakai total invoice**, bukan sisa setelah kredit, sehingga bisa terlalu besar (F-DASH-02).
- **Ekspor tunggakan mengabaikan filter tanggal** (F-DASH-04).
- **Belum ada halaman daftar notifikasi.** Yang ada hanya dropdown 20 terbaru, dan badge belum memakai `unread_count` dari API (F-NOTIF-01).
- **Label status keluhan di UI berbeda dari istilah dokumen.** Contoh: `resolved` tampil "Menunggu konfirmasi", `confirmed` tampil "Selesai".

---

## 6. Bug yang ditemukan saat audit

| No | Bug | Bukti | Risiko |
|---|---|---|---|
| BUG-1 | **Kredit sewa bisa hilang saat invoice dibatalkan.** Invoice yang sudah sebagian ditutup kredit (`approved`) tetap boleh dibatalkan, dan penerbitan ulang tidak mengembalikan kreditnya | `InvoiceManagementController::cancel/reissue` | Penyewa ditagih penuh, dan DP-nya "hilang" |
| BUG-2 | **Tagihan ganda setelah pembatalan.** Penerbitan ulang tidak mengecek invoice aktif di periode yang sama, scheduler bisa menerbitkan lagi periode yang dibatalkan, dan tidak ada unique constraint | `InvoiceManagementController::reissue`, `InvoiceService::chainInvoices` | Dua tagihan aktif untuk satu periode |
| BUG-3 | **Pesan checkout salah**: "akun penyewa dinonaktifkan", padahal tidak | `OwnerTenantsPage.jsx` (~231, ~804) vs `OccupancyManagementController::checkout` | Penyewa yang sudah keluar masih bisa login |
| BUG-4 | **Kode mati form deposit** memanggil endpoint yang tidak ada | `TenantDetailModal.jsx` (~124–134) | Tidak berbahaya selama form tidak pernah dibuka, tetapi membingungkan |
| BUG-5 | **Kuitansi pemilik bisa diunduh untuk pembayaran yang belum atau tidak disetujui** | `Owner/ReceiptController.php` | Kuitansi "lunas" palsu |

BUG-1 dan BUG-2 disimpulkan dari pembacaan kode. Keduanya **perlu dibuktikan dengan tes** sebelum diperbaiki.

---

## 7. Rekomendasi

Urutan yang disarankan:

1. **Putuskan lingkup bersama stakeholder (pemilik kost atau mentor).** Apakah Midtrans, reservasi + DP, landing page, dan kredit sewa **resmi masuk MVP**?
   - **Kalau ya (disarankan, karena sudah dibangun dan diuji):** terbitkan **PRD v1.3** dan **SRS v2.1**:
     - pindahkan fitur-fitur itu dari §5.2 / SRS §2.5 ke lingkup MVP;
     - tambahkan aktor "Calon penyewa (tamu)" di matriks hak akses;
     - tambahkan SRS-FR untuk reservasi, DP, dan kredit sewa;
     - ganti semua aturan deposit dengan aturan kredit sewa;
     - tambahkan status kamar `reserved`;
     - perbarui SDD dan API Spec;
     - catat semuanya di tabel Riwayat Perubahan.
   - **Kalau tidak:** matikan fitur lewat konfigurasi (`MIDTRANS_ENABLED=false`, sembunyikan reservasi di landing), lalu kembalikan alur deposit.
2. **Perbaiki BUG-1 sampai BUG-3** (kredit hilang, tagihan ganda, akun tidak dinonaktifkan). Ketiganya menyangkut uang dan akses.
3. **Lengkapi kebutuhan "Must" yang masih sebagian**:
   - kunci periode H-15;
   - unique index tagihan;
   - audit log reset password;
   - versi persetujuan;
   - riwayat status keluhan di FE.
4. **Hapus kode mati** (form deposit) dan **samakan istilah status** di UI dengan dokumen.
5. **Ke depan, jalankan PRD §14.6.** Setiap fitur di luar lingkup diajukan dulu, disetujui, lalu dokumen diperbarui **dalam PR yang sama** dengan kodenya.
