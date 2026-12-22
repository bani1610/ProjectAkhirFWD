# API Specification – KostKuy

| Informasi | Detail |
|---|---|
| Dokumen | API Specification |
| Produk | KostKuy – Aplikasi Pengelolaan Kost |
| Versi | 1.0 |
| Tanggal | 26 November 2026 |
| Status | Draft teknis untuk review |
| Acuan kebutuhan | PRD KostKuy v1.2, SRS KostKuy v2.0 |
| Acuan rancangan | System Design Document KostKuy v1.0 |
| Acuan data | ERD dan Data Dictionary KostKuy v1.0 |
| Backend | Laravel REST API |
| Autentikasi | Laravel Sanctum |
| Database | MySQL |
| Format | JSON; multipart/form-data untuk upload |

> **Kendali konsistensi:** Dokumen ini menerjemahkan rancangan API pada SDD menjadi kontrak yang lebih terperinci. Dokumen ini tidak mengubah ruang lingkup MVP dan tidak menetapkan keputusan bisnis yang masih terbuka pada PRD. Endpoint, payload, dan nama field merupakan rancangan kontrak yang perlu disepakati tim sebelum implementasi.

---

## Riwayat Perubahan

| Versi | Tanggal | Keterangan |
|---|---|---|
| 1.0 | 26 November 2026 | Penyusunan spesifikasi API berdasarkan PRD v1.2, SRS v2.0, SDD v1.0, dan ERD v1.0 |
| 1.0 (selaras kode) | 18 Desember 2026 | Bagian 1, 4.2, 4.5, 4.6, 5.5, 11, dan 13 diselaraskan dengan kode: Midtrans, reservasi publik dan cek nomor HP, penempatan dari reservasi, serta penghapusan rekening bank dan transfer manual. Bagian lain (misalnya nama endpoint di 4.3 dan 4.4) masih mengikuti rancangan awal. Daftar endpoint yang sesuai kode ada di [analysis/05-api.md](analysis/05-api.md); bila berbeda, yang benar adalah kode. |
| 1.0 (selaras kode) | 23 Desember 2026 | Bagian 4.4, 5.6, 5.6a, dan 6.1: pindah kamar kini diajukan penyewa dan disetujui atau ditolak pemilik. Pindah langsung oleh pemilik tetap ada. |

## 1. Tujuan dan Ruang Lingkup

API KostKuy digunakan oleh React SPA untuk berkomunikasi dengan backend Laravel. Backend menjadi sumber kebenaran untuk autentikasi, otorisasi, validasi, perhitungan tagihan, perubahan status, dan pencatatan histori.

### 1.1 Ruang lingkup MVP

API mencakup:
1. Autentikasi dan pengelolaan akun.
2. Pengaturan informasi kost dan peraturan.
3. Tipe kamar, harga, kamar, dan fasilitas.
4. Data penyewa dan riwayat hunian.
5. Invoice, pemilihan periode, pembayaran online lewat Midtrans, dan pembayaran tunai.
6. Deposit sebagai pencatatan transaksi.
7. Keluhan, foto, komentar, dan histori status.
8. Dashboard, laporan dasar, dan ekspor.
9. Notifikasi dalam aplikasi.
10. Reservasi kamar oleh tamu dengan DP lewat Midtrans, dan kredit sewa.

### 1.2 Di luar ruang lingkup API MVP

- Integrasi WhatsApp sebagai kanal notifikasi aktif.
- Multi-properti.
- Pembayaran sebagian.
- Denda otomatis.
- Tagihan utilitas bermeter dan prorata/refund otomatis.
- Aplikasi mobile native.

Payment gateway (Midtrans, termasuk webhook) dan reservasi tamu semula berada di luar MVP, lalu ditambahkan; lihat 4.5 dan 4.6. Fitur lain di luar MVP tidak boleh ditambahkan sebagai kebutuhan implementasi API v1.0.

## 2. Konvensi API

### 2.1 Base URL

```text
/api/v1
```

Contoh URL lengkap pada lingkungan lokal:

```text
http://localhost:8000/api/v1/auth/login
```

Domain produksi ditentukan pada konfigurasi deployment dan tidak dikunci dalam dokumen ini.

### 2.2 Format komunikasi

- Request dan response standar menggunakan `application/json`.
- Upload bukti pembayaran dan foto keluhan menggunakan `multipart/form-data`.
- Encoding teks menggunakan UTF-8.
- Tanggal menggunakan format `YYYY-MM-DD`.
- Timestamp menggunakan ISO 8601 dengan zona waktu yang konsisten.
- Nilai uang menggunakan integer Rupiah, bukan floating point.
- ID resource menggunakan ID database yang dipublikasikan API; klien tidak boleh mengasumsikan urutan ID.

### 2.3 Format response sukses

Response tunggal:

```json
{
  "data": {
    "id": 15,
    "status": "active"
  },
  "meta": {}
}
```

Response daftar:

```json
{
  "data": [],
  "meta": {
    "current_page": 1,
    "per_page": 15,
    "last_page": 4,
    "total": 52
  }
}
```

`meta` dapat berisi informasi pagination atau metadata lain yang relevan. Properti yang tidak diperlukan dapat dihilangkan.

### 2.4 Format error

Validasi:

```json
{
  "message": "Data yang diberikan tidak valid.",
  "errors": {
    "phone": [
      "Nomor HP sudah digunakan."
    ]
  }
}
```

Error bisnis:

```json
{
  "message": "Invoice tidak dapat dibatalkan karena pembayaran telah diverifikasi.",
  "code": "INVOICE_CANNOT_BE_CANCELLED"
}
```

Error autentikasi/otorisasi:

```json
{
  "message": "Anda tidak memiliki akses untuk melakukan tindakan ini.",
  "code": "FORBIDDEN"
}
```

### 2.5 HTTP status

| HTTP | Penggunaan |
|---:|---|
| 200 | Request berhasil |
| 201 | Resource berhasil dibuat |
| 204 | Berhasil tanpa response body |
| 400 | Request tidak dapat diproses karena format/parameter tidak sesuai |
| 401 | Belum terautentikasi atau token tidak valid |
| 403 | Tidak memiliki hak akses |
| 404 | Resource tidak ditemukan atau tidak dapat diakses oleh pengguna |
| 409 | Konflik status atau konflik data |
| 422 | Validasi input atau aturan bisnis gagal |
| 429 | Terkena rate limit atau lockout |
| 500 | Kesalahan internal server |

### 2.6 Aturan umum

1. Semua endpoint selain login memerlukan autentikasi, kecuali dinyatakan lain.
2. Otorisasi wajib dilakukan di backend menggunakan middleware dan policy/gate.
3. Penyewa hanya dapat mengakses data hunian, invoice, pembayaran, keluhan, dan notifikasi miliknya.
4. Pemilik dapat mengakses data operasional properti yang dikelolanya.
5. ID yang dikirim klien tidak menjadi bukti kepemilikan resource.
6. Status transaksi tidak boleh diubah melalui endpoint update generik.
7. Perubahan penting harus dilakukan melalui action endpoint khusus dan dicatat dalam histori/audit.
8. Penghapusan data transaksi tidak dilakukan melalui operasi normal; gunakan pembatalan atau koreksi yang tercatat.
9. List endpoint mendukung pagination.
10. Field sensitif seperti password, token, dan path internal file tidak dikembalikan ke klien.

## 3. Autentikasi dan Hak Akses

### 3.1 Mekanisme autentikasi

API menggunakan Laravel Sanctum. Setelah login berhasil, backend mengembalikan token untuk digunakan React SPA sesuai konfigurasi autentikasi aplikasi.

Untuk request yang menggunakan bearer token, klien mengirim:

```http
Authorization: Bearer {token}
Accept: application/json
```

Jika deployment menggunakan Sanctum SPA cookie-based authentication, frontend harus mengikuti mekanisme cookie dan CSRF Sanctum; jangan mencampur kedua mekanisme tanpa konfigurasi yang konsisten.

### 3.2 Role

| Role | Keterangan |
|---|---|
| `owner` | Pemilik yang mengelola satu properti kost |
| `tenant` | Penyewa yang mengakses data dan transaksi miliknya |

### 3.3 Ketentuan autentikasi

- Login menggunakan nomor HP dan password.
- Lima kegagalan login berturut-turut memicu lockout selama 15 menit.
- Pesan login gagal tidak boleh mengungkap apakah nomor HP terdaftar.
- Akun nonaktif tidak dapat login.
- Penyewa yang menggunakan password sementara wajib menggantinya pada login pertama.
- Penyewa harus menyetujui informasi pemrosesan data sebelum mengakses fitur utama.
- Logout mencabut token/sesi autentikasi yang sedang digunakan.
- Reset password penyewa diprakarsai Pemilik.
- OTP tidak menjadi persyaratan MVP kecuali diputuskan stakeholder.

## 4. Daftar Endpoint

Seluruh endpoint di bawah menggunakan prefix `/api/v1`.

### 4.1 Authentication

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| POST | `/auth/login` | Guest | Login nomor HP dan password |
| POST | `/auth/logout` | Auth | Logout |
| GET | `/auth/me` | Auth | Mendapatkan profil pengguna aktif |
| POST | `/auth/change-password` | Auth | Mengubah password sendiri |
| POST | `/owner/tenants` | Owner | Membuat akun penyewa |
| POST | `/owner/tenants/{id}/reset-password` | Owner | Memulai reset password penyewa |
| PATCH | `/owner/tenants/{id}/activation` | Owner | Mengaktifkan/menonaktifkan akun penyewa |

### 4.2 Property Settings

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/kost-info` | Publik | Nama, alamat, dan nomor WhatsApp kost untuk landing page |
| GET | `/owner/settings` | Owner | Melihat informasi kost: `kost_name`, `kost_address`, `kost_whatsapp` |
| PUT | `/owner/settings` | Owner | Memperbarui informasi kost (field yang sama) |
| GET | `/owner/house-rules` | Owner | Melihat peraturan kost |
| PUT | `/owner/house-rules` | Owner | Memperbarui peraturan kost |

Pengaturan kost tidak lagi menyimpan rekening bank (`bank_name`, `bank_account_number`, `bank_account_name`): transfer ditangani Midtrans. Penyewa menerima peraturan kost lewat `GET /tenant/room`.

### 4.3 Room Management

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/owner/room-types` | Owner | Daftar tipe kamar |
| POST | `/owner/room-types` | Owner | Membuat tipe kamar |
| GET | `/owner/room-types/{id}` | Owner | Detail tipe kamar |
| PUT | `/owner/room-types/{id}` | Owner | Memperbarui tipe kamar |
| GET | `/owner/room-types/{id}/prices` | Owner | Daftar harga tipe kamar |
| PUT | `/owner/room-types/{id}/prices` | Owner | Mengatur harga periode 1, 6, dan 12 bulan |
| GET | `/owner/rooms` | Owner | Daftar kamar |
| POST | `/owner/rooms` | Owner | Membuat kamar |
| GET | `/owner/rooms/{id}` | Owner | Detail kamar |
| PUT | `/owner/rooms/{id}` | Owner | Memperbarui data kamar |
| PATCH | `/owner/rooms/{id}/maintenance` | Owner | Mengubah status perbaikan |
| GET | `/owner/facilities` | Owner | Daftar master fasilitas |
| POST | `/owner/facilities` | Owner | Membuat master fasilitas |
| PUT | `/owner/facilities/{id}` | Owner | Memperbarui master fasilitas |
| GET | `/owner/rooms/{id}/facilities` | Owner | Daftar fasilitas pada kamar |
| PUT | `/owner/rooms/{id}/facilities` | Owner | Mengatur fasilitas kamar |
| POST | `/owner/rooms/{id}/facilities/{facilityId}/condition-histories` | Owner | Mencatat kondisi fasilitas kamar |
| GET | `/owner/shared-facilities` | Owner | Daftar fasilitas bersama |
| POST | `/owner/shared-facilities` | Owner | Membuat fasilitas bersama |
| PUT | `/owner/shared-facilities/{id}` | Owner | Memperbarui fasilitas bersama |
| POST | `/owner/shared-facilities/{id}/condition-histories` | Owner | Mencatat kondisi fasilitas bersama |

### 4.4 Tenant dan Occupancy

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/owner/tenants` | Owner | Daftar penyewa |
| GET | `/owner/tenants/{id}` | Owner | Detail penyewa |
| PUT | `/owner/tenants/{id}` | Owner | Memperbarui data penyewa |
| GET | `/owner/tenants/{id}/history` | Owner | Riwayat hunian penyewa |
| GET | `/owner/occupancies` | Owner | Daftar hunian |
| POST | `/owner/occupancies` | Owner | Menempatkan penyewa ke kamar |
| GET | `/owner/occupancies/{id}` | Owner | Detail hunian |
| POST | `/owner/occupancies/{id}/move` | Owner | Memindahkan penyewa ke kamar lain secara langsung (keadaan mendesak) |
| GET | `/owner/room-move-requests` | Owner | Daftar pengajuan pindah kamar, filter `status` dan `user_id` |
| POST | `/owner/room-move-requests/{id}/approve` | Owner | Menyetujui pengajuan dan memindahkan penyewa |
| POST | `/owner/room-move-requests/{id}/reject` | Owner | Menolak pengajuan, wajib beralasan |
| GET | `/tenant/room-move-requests` | Tenant | Riwayat pengajuan sendiri dan kamar kosong beserta tarif |
| POST | `/tenant/room-move-requests` | Tenant | Mengajukan pindah kamar |
| POST | `/tenant/room-move-requests/{id}/cancel` | Tenant | Membatalkan pengajuan yang masih menunggu |
| POST | `/owner/occupancies/{id}/end` | Owner | Mengakhiri hunian. Bila saldo sewa masih tersisa, wajib kirim `credit_action` (`refund` atau `forfeit`); tanpa itu 409 `CREDIT_BALANCE_REMAINING`. Sisa saldo dicatat sebagai transaksi `refunded` atau `forfeited` di riwayat deposit dan saldo menjadi 0 |
| GET | `/tenant/my-room` | Tenant | Melihat kamar dan hunian sendiri |
| GET | `/tenant/my-occupancy` | Tenant | Melihat detail periode hunian aktif |

### 4.5 Billing dan Payment

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/owner/invoices` | Owner | Daftar seluruh invoice |
| GET | `/owner/invoices/{id}` | Owner | Detail invoice |
| POST | `/owner/invoices/{id}/cancel` | Owner | Membatalkan invoice sesuai aturan |
| POST | `/owner/invoices/{id}/reissue` | Owner | Menerbitkan invoice pengganti |
| GET | `/tenant/invoices` | Tenant | Daftar invoice sendiri |
| GET | `/tenant/invoices/{id}` | Tenant pemilik data | Detail invoice sendiri |
| POST | `/tenant/invoices/{id}/period-selection` | Tenant pemilik data | Memilih periode pembayaran berikutnya |
| GET | `/owner/payments/pending` | Owner | Daftar pembayaran menunggu verifikasi |
| GET | `/owner/payments/{id}` | Owner | Detail percobaan pembayaran |
| POST | `/owner/payments/{id}/verify` | Owner | Menerima atau menolak bukti pembayaran lama (bukti transfer yang masih `pending`) |
| POST | `/owner/invoices/{id}/cash-payment` | Owner | Mencatat pembayaran tunai penuh |
| GET | `/tenant/payments/{id}` | Tenant pemilik data | Melihat detail pembayaran sendiri |
| GET | `/tenant/payments/{id}/receipt` | Tenant pemilik data | Mengunduh kuitansi PDF; hanya untuk pembayaran berstatus `approved` (409 bila belum) |
| GET | `/owner/payments/{id}/receipt` | Owner | Mengunduh kuitansi PDF pembayaran `approved` |
| POST | `/tenant/invoices/{id}/snap-token` | Tenant pemilik data | Membuat transaksi Midtrans Snap untuk sisa tagihan (nominal tagihan dikurangi pembayaran `approved`, termasuk kredit DP); transaksi gateway lama yang masih `pending` ditolak otomatis |
| POST | `/tenant/payments/{id}/sync` | Tenant pemilik data | Menyinkronkan status pembayaran dengan Midtrans, cadangan bila webhook tidak sampai (mis. localhost) |
| POST | `/webhooks/midtrans` | Publik (signature SHA512) | Notifikasi status dari Midtrans; throttle 120/menit |

Metode pembayaran yang dipakai kode: `gateway` (Midtrans), `rent_credit` (kredit DP), dan `cash` (dicatat pemilik). Metode `transfer` hanya tersisa pada data lama. Kuitansi dibuat dari pembayaran yang melunasi tagihan: bila tagihan pertama dibayar dengan kredit DP lalu sisanya lewat Midtrans, kuitansi pelunasan memuat baris Tagihan dan "Dikurangi DP reservasi" sebelum Jumlah Dibayar, dan metodenya tertulis Online (Midtrans), Tunai, atau Kredit DP reservasi.

Respons dashboard dan tagihan tenant hanya mengirim data yang diperlukan portal, dengan tanggal periode dalam format `YYYY-MM-DD` dan tanpa ID internal yang tidak digunakan. Respons pembayaran tenant tidak menyertakan path file, referensi gateway, atau identitas verifikator; saldo DP lama ditampilkan sebagai kredit sewa.

### 4.6 Reservasi, DP, dan Kredit Sewa

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/reservations/check-phone` | Publik | Memeriksa apakah nomor HP sudah terdaftar sebagai pengguna; query `phone`, `name` (opsional); throttle 20/menit per IP |
| POST | `/reservations` | Publik | Membuat reservasi kamar kosong dan transaksi DP Midtrans. Body wajib memuat `guest_email` (email valid); email diteruskan ke Midtrans sebagai `customer_details.email` agar bukti pembayaran dikirim ke tamu |
| POST | `/reservations/{bookingCode}/release` | Publik (kunci: `booking_code`) | Membatalkan reservasi sendiri yang belum dibayar agar datanya bisa diubah; throttle 20/menit |
| POST | `/reservations/{bookingCode}/sync` | Publik (kunci: `booking_code`) | Menyinkronkan status DP dengan Midtrans; throttle 20/menit |
| GET | `/owner/reservations` | Owner | Melihat reservasi yang menunggu pembayaran atau penempatan |
| POST | `/owner/reservations/{id}/cancel` | Owner | Membatalkan reservasi; kamar dilepas. Reservasi berbayar wajib `dp_action` (`refund`/`forfeit`, `reason` wajib bila forfeit), jika tidak 422 `DP_ACTION_REQUIRED` |
| POST | `/owner/reservations/{id}/resolve-conflict` | Owner | Menutup reservasi `payment_conflict` setelah DP dikembalikan manual; kamar tidak diubah |
| GET | `/owner/occupancies/{id}/deposits` | Owner | Melihat transaksi deposit hunian |

Histori deposit lama hanya dapat dibaca; endpoint penulisan deposit tidak lagi tersedia. Reservasi publik menerima nama, nomor telepon, kamar, tanggal masuk, dan periode 1/6/12 bulan. DP tetap Rp500.000 dan dibayar melalui Midtrans; kamar dikunci selama `RESERVATION_HOLD_MINUTES` (default 30 menit) menunggu pembayaran. Satu nomor telepon hanya boleh punya satu reservasi yang menunggu pembayaran (409 `RESERVATION_ALREADY_PENDING`), dan satu IP dibatasi 3 reservasi per menit dan 10 per jam (429). Setelah DP lunas, pemilik meninjau reservasi dan membuat akun/occupancy melalui `POST /owner/occupancies` dengan `reservation_id`.

**Nomor HP yang sudah terdaftar.** `POST /reservations` menolak nomor yang sudah dipakai sebagai akun dengan 409 `PHONE_ALREADY_REGISTERED`, sebelum kamar dikunci dan sebelum Midtrans dipanggil, supaya DP tidak dibayar untuk akun yang tidak bisa dibuat. `GET /reservations/check-phone` memakai aturan yang sama dan mengembalikan `{ "available": true|false }`, dipanggil frontend saat kolom nomor selesai diisi. Endpoint ini menunjukkan terdaftar-tidaknya sebuah nomor, jadi dibatasi 20 permintaan per menit per IP; bila disalahgunakan, gantinya verifikasi OTP. Pengecualian: mantan penyewa boleh memesan lagi bila nomornya sama, namanya sama (huruf besar/kecil dan spasi tepi diabaikan), akunnya aktif, dan tidak sedang punya hunian aktif. Nama berbeda tetap ditolak.

**Mengubah data sebelum DP dibayar.** Frontend mengizinkan nama, nomor HP, dan tanggal masuk diubah selama DP belum dibayar. Bila ada yang berubah, frontend memanggil `POST /reservations/{bookingCode}/release` lalu membuat reservasi baru. `release` menanyakan status ke Midtrans lebih dulu; bila reservasi bukan `pending_payment` atau Midtrans sudah punya transaksinya (mis. kode VA sudah dibuat), pelepasan ditolak dengan 409 `RESERVATION_NOT_RELEASABLE` agar pembayaran susulan tidak hangus. Bila berhasil, status reservasi menjadi `cancelled` dan kamar kembali `vacant`.

**Penempatan dari reservasi (`POST /owner/occupancies` dengan `reservation_id`).** Untuk penyewa baru, nama diambil dari data pemesan dan tidak bisa diubah, sedangkan nomor HP boleh dikoreksi pemilik (nomor yang dikoreksi dipakai untuk akun baru dan disimpan ke data reservasi). Untuk mantan penyewa yang memenuhi syarat di atas, sistem memakai akun lama dan tidak membuat akun baru. Pengecekan nomor unik pada akun baru tetap berlaku (422).

DP yang dibayar menjadi pembayaran kredit atas invoice sewa, bukan deposit terpisah. Kredit mengurangi invoice pertama; kelebihan saldo otomatis diterapkan pada invoice berikutnya. Pembayaran sisa invoice boleh berupa nominal tersisa setelah kredit/pembayaran yang telah disetujui. Reservasi berbayar yang dibatalkan pemilik tidak mengembalikan DP. Deposit aktif lama dikonversi ke saldo kredit saat migrasi; transaksi deposit yang sudah direfund/dipotong/hangus tidak dikreditkan kembali.

### 4.7 Complaint

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/owner/complaints` | Owner | Daftar seluruh keluhan |
| GET | `/tenant/complaints` | Tenant | Daftar keluhan sendiri |
| POST | `/tenant/complaints` | Tenant | Membuat keluhan |
| GET | `/complaints/{id}` | Owner / Tenant terkait | Detail keluhan |
| POST | `/complaints/{id}/transition` | Owner / Tenant sesuai status | Menjalankan transisi status yang diizinkan |
| POST | `/complaints/{id}/comments` | Owner / Tenant terkait | Menambahkan komentar |
| POST | `/complaints/{id}/photos` | Owner / Tenant terkait sesuai aturan | Menambahkan foto keluhan |
| GET | `/complaints/{id}/status-histories` | Owner / Tenant terkait | Melihat histori status |

### 4.8 Dashboard, Notifications, Reports

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/owner/dashboard` | Owner | Ringkasan operasional dan keuangan |
| GET | `/owner/reports/payments` | Owner | Laporan pembayaran |
| GET | `/owner/reports/arrears` | Owner | Laporan tunggakan |
| GET | `/owner/reports/repairs` | Owner | Laporan fasilitas/perbaikan |
| GET | `/owner/reports/payments/export` | Owner | Ekspor laporan pembayaran |
| GET | `/owner/reports/arrears/export` | Owner | Ekspor laporan tunggakan |
| GET | `/notifications` | Auth | Daftar notifikasi milik pengguna |
| PATCH | `/notifications/{id}/read` | Pemilik notifikasi | Menandai satu notifikasi dibaca |
| PATCH | `/notifications/read-all` | Auth | Menandai seluruh notifikasi sendiri dibaca |

### 4.9 Endpoint internal Scheduler

Proses terjadwal bukan endpoint publik yang dapat dipanggil React SPA. Laravel Scheduler/Queue menjalankan proses berikut di sisi backend:

- Penerbitan invoice sesuai jadwal H-14.
- Pengingat H-21, H-14, H-7, H-3, H-0.
- Pengingat keterlambatan H+1 dan setiap tiga hari sesuai aturan PRD.
- Konfirmasi otomatis keluhan setelah tiga hari kalender tanpa respons penyewa setelah status Selesai.
- Retry pekerjaan notifikasi yang gagal sesuai konfigurasi queue.

Setiap proses harus idempotent. Endpoint publik untuk memicu proses scheduler tidak disediakan pada API MVP.

## 5. Spesifikasi Request dan Response

Contoh berikut merupakan kontrak payload yang disarankan. Field wajib dan opsional harus diterapkan konsisten pada Form Request Laravel.

### 5.1 Login

`POST /api/v1/auth/login`

Request:

```json
{
  "phone": "081234567890",
  "password": "password-pengguna"
}
```

Response berhasil `200`:

```json
{
  "data": {
    "user": {
      "id": 1,
      "name": "Nama Pengguna",
      "phone": "081234567890",
      "role": "tenant",
      "must_change_password": true
    },
    "token": "sanctum-token"
  }
}
```

Catatan:
- Password tidak pernah dikembalikan.
- Pesan gagal login harus generik.
- Properti token mengikuti mekanisme Sanctum yang dipilih pada konfigurasi aplikasi.
- `must_change_password` digunakan untuk mengarahkan alur ganti password pertama kali.

### 5.2 Membuat akun penyewa

`POST /api/v1/owner/tenants`

Request:

```json
{
  "name": "Nama Penyewa",
  "phone": "081234567890",
  "email": "penyewa@example.com",
  "occupation": "Mahasiswa",
  "emergency_contact": {
    "name": "Nama Kontak",
    "relation": "Orang tua",
    "phone": "081234567891"
  }
}
```

Response `201`:

```json
{
  "data": {
    "id": 12,
    "name": "Nama Penyewa",
    "phone": "081234567890",
    "role": "tenant",
    "is_active": true,
    "must_change_password": true
  },
  "meta": {
    "temporary_password_issued": true
  }
}
```

Catatan:
- Nomor HP harus unik.
- Password sementara dibuat oleh backend melalui mekanisme aman.
- Password sementara tidak disimpan dalam bentuk teks biasa.
- Field profil harus disesuaikan dengan kolom final yang disetujui pada ERD.
- Akun penyewa tidak otomatis berarti penyewa telah menempati kamar; penempatan dilakukan melalui endpoint occupancy.

### 5.3 Membuat tipe kamar dan harga

`POST /api/v1/owner/room-types`

Request:

```json
{
  "name": "Standard",
  "description": "Tipe kamar standard",
  "prices": [
    {
      "period_months": 1,
      "amount": 1000000
    },
    {
      "period_months": 6,
      "amount": 5700000
    },
    {
      "period_months": 12,
      "amount": 10800000
    }
  ]
}
```

Ketentuan:
- `period_months` hanya menerima 1, 6, atau 12.
- `amount` harus integer lebih besar dari nol.
- Perubahan harga master tidak mengubah invoice yang sudah diterbitkan.
- Perubahan harga dilakukan melalui endpoint harga tipe kamar, bukan dengan mengubah snapshot invoice.

### 5.4 Membuat kamar

`POST /api/v1/owner/rooms`

Request:

```json
{
  "room_number": "A-01",
  "room_type_id": 2,
  "description": "Kamar lantai satu"
}
```

Ketentuan:
- Nomor kamar unik.
- `room_type_id` harus merujuk tipe kamar yang tersedia.
- Status terisi/kosong diturunkan dari occupancy aktif.
- Status perbaikan disimpan sebagai kondisi terpisah; klien tidak boleh mengirim status ketersediaan hasil perhitungan secara bebas.

### 5.5 Penempatan penyewa

`POST /api/v1/owner/occupancies`

Request, penyewa yang sudah punya akun:

```json
{
  "user_id": 12,
  "room_id": 5,
  "start_date": "2026-12-01",
  "next_period_months": 1
}
```

Request, penyewa baru (akun dibuat sekaligus, tanpa `user_id`). Bila `user_id` dikirim, field akun diabaikan:

```json
{
  "name": "Nama Penyewa",
  "phone": "081234567890",
  "room_id": 5,
  "start_date": "2026-12-01",
  "next_period_months": 1
}
```

Field opsional untuk penyewa baru: `password` (min. 8; bila kosong sistem membuat password sementara), `occupation`, `emergency_name`, `emergency_relation`, `emergency_phone`. Field opsional lain: `reservation_id` dan `photo` (berkas gambar).

Dengan `reservation_id`, `start_date` dan `next_period_months` diambil dari reservasi, `rent_credit_balance` diisi dari DP, dan reservasi menjadi `placed`. `deposit_amount` selalu 0; deposit terpisah sudah tidak dipakai.

Response `201`, berisi hunian beserta `user`, `room`, dan `invoices` (tagihan pertama terbit di transaksi yang sama). `temporary_password` ikut dikirim sekali bila penyewa baru dibuat tanpa `password`. Konflik mengembalikan 409 `OCCUPANCY_CONFLICT`: akun nonaktif atau sudah punya hunian aktif, kamar tidak tersedia, reservasi tidak berstatus `paid` atau kamarnya berbeda, atau `reservation_id` dikirim bersama `user_id` yang bukan mantan penyewa pemesan (untuk reservasi, kirim tanpa `user_id`; sistem memilih akun lama sendiri bila memenuhi syarat).

Ketentuan:
- Backend memastikan akun tenant aktif.
- Backend memastikan kamar dapat ditempati dan tidak memiliki occupancy aktif lain.
- Satu kamar hanya boleh memiliki satu occupancy aktif.
- Pembuatan occupancy, pembaruan kondisi kamar turunan, dan pembuatan invoice pertama (jika aturan tanggal masuk mengharuskannya) harus konsisten dalam transaksi database.
- `user_id`, role, status occupancy, dan nilai hasil kalkulasi tidak boleh dipercaya dari frontend.
- Ketentuan anchor tanggal dan invoice pertama mengikuti aturan PRD/SRS yang telah disepakati.

### 5.6 Pindah kamar langsung oleh pemilik

`POST /api/v1/owner/occupancies/{id}/move`

Request:

```json
{
  "room_id": 8,
  "start_date": "2026-12-15",
  "next_period_months": 1,
  "note": "Kamar lama bocor"
}
```

Ketentuan:
- Hanya Pemilik yang dapat melakukan aksi ini. Alur utama adalah pengajuan penyewa (5.6a); jalur ini untuk keadaan mendesak.
- Pengajuan pindah yang masih menunggu untuk hunian ini otomatis gugur (`cancelled`).
- Gagal: 409 `OCCUPANCY_MOVE_CONFLICT` bila hunian tidak aktif, tanggal sebelum tanggal masuk, atau kamar tujuan tidak kosong.
- Occupancy lama dipertahankan sebagai histori dan ditutup sesuai tanggal efektif.
- Occupancy baru dibuat untuk kamar tujuan.
- Kamar tujuan harus memenuhi syarat ketersediaan.
- Proses menggunakan transaksi database dan locking untuk mencegah dua penempatan bersamaan.
- Tidak ada prorata: periode tagihan berjalan tetap memakai tarif kamar lama, tarif kamar baru berlaku mulai periode berikutnya. Siklus tagihan bersambung dari tanggal masuk pertama. Saldo sewa ikut pindah ke hunian baru.

### 5.6a Pengajuan pindah kamar oleh penyewa

`POST /api/v1/tenant/room-move-requests`

```json
{
  "target_room_id": 8,
  "move_date": "2026-12-15",
  "reason": "Butuh kamar yang lebih tenang"
}
```

Ketentuan:
- Penyewa harus punya hunian aktif (404 `NO_ACTIVE_OCCUPANCY`).
- `move_date` minimal hari ini; `reason` wajib, maksimal 500 karakter.
- Kamar tujuan harus kosong dan bukan kamar sendiri (409 `ROOM_NOT_AVAILABLE`).
- Tipe kamar tujuan harus punya harga untuk paket penyewa (`next_period_months`), agar tagihan berikutnya bisa terbit (422 `ROOM_TYPE_PRICE_MISSING`). `GET /tenant/room-move-requests` menampilkan harga dan selisihnya pada paket tersebut.
- Satu pengajuan menunggu per hunian (409 `MOVE_REQUEST_PENDING`).
- Penyewa boleh mengajukan walau masih punya tagihan belum lunas; daftar pemilik menampilkan `unpaid_amount` (sisa tagihan seluruh rantai hunian) serta tarif kamar sekarang dan tujuan pada paket penyewa.
- Jumlah pengajuan menunggu tersedia di `GET /owner/dashboard` sebagai `summary.pending_move_requests`.
- Notifikasi `occupancy_move_request` ke pemilik.

Keputusan pemilik:
- `POST /owner/room-move-requests/{id}/approve`: menjalankan proses yang sama dengan 5.6 dalam satu transaksi. Bila kamar tujuan sudah tidak kosong, 409 `ROOM_NOT_AVAILABLE` dan pengajuan tetap menunggu. Notifikasi `occupancy_move_approved` ke penyewa.
- `POST /owner/room-move-requests/{id}/reject` dengan `{"reason": "..."}` wajib. Notifikasi `occupancy_move_rejected` ke penyewa.
- Pengajuan yang sudah diputuskan: 409 `MOVE_REQUEST_NOT_PENDING`.

Pembatalan oleh penyewa: `POST /tenant/room-move-requests/{id}/cancel`, hanya pengajuan sendiri yang masih menunggu. Notifikasi `occupancy_move_cancelled` ke pemilik.

Status pengajuan: `pending` → `approved` | `rejected` | `cancelled`. Pengajuan juga menjadi `cancelled` bila hunian berubah lewat pindah langsung atau checkout.

### 5.7 Mengakhiri hunian

`POST /api/v1/owner/occupancies/{id}/end`

Request:

```json
{
  "end_date": "2027-01-01",
  "reason": "Masa sewa berakhir"
}
```

Ketentuan:
- Histori occupancy tidak dihapus.
- Invoice dan pembayaran terdahulu tetap tersimpan.
- Perlakuan deposit, sisa sewa, refund, dan tunggakan mengikuti keputusan stakeholder.
- Endpoint tidak boleh menghapus transaksi yang telah terjadi.

### 5.8 Memilih periode pembayaran berikutnya

`POST /api/v1/tenant/invoices/{id}/period-selection`

Request:

```json
{
  "period_months": 6
}
```

Ketentuan:
- Hanya menerima periode 1, 6, atau 12 bulan.
- Pemilihan dilakukan sebelum batas waktu H-15 sesuai aturan bisnis.
- Backend menghitung nominal berdasarkan harga yang berlaku dan aturan periode.
- Frontend tidak mengirim nominal akhir sebagai sumber kebenaran.
- Pemilihan periode tidak boleh mengubah invoice yang sudah diterbitkan.
- Bila aturan bisnis tidak mengizinkan perubahan karena status invoice tertentu, backend mengembalikan `409`.

### 5.9 Upload bukti transfer (dihapus)

Endpoint `POST /api/v1/tenant/invoices/{id}/payments` sudah dihapus karena pembayaran online memakai Midtrans (`POST /tenant/invoices/{id}/snap-token`). Pembayaran lain dicatat pemilik sebagai tunai. Bukti transfer lama tetap tersimpan, bisa dibuka, dan yang masih `pending` tetap diverifikasi lewat 5.10.

### 5.10 Verifikasi pembayaran

`POST /api/v1/owner/payments/{id}/verify`

Request untuk menerima:

```json
{
  "decision": "accept"
}
```

Request untuk menolak:

```json
{
  "decision": "reject",
  "reason": "Nominal pada bukti tidak sesuai dengan tagihan."
}
```

Response `200`:

```json
{
  "data": {
    "id": 91,
    "status": "verified",
    "verified_at": "2026-12-01T10:30:00+07:00"
  }
}
```

Ketentuan:
- `decision` hanya `accept` atau `reject`.
- `reason` wajib jika ditolak.
- Pembayaran hanya dapat diverifikasi oleh Pemilik.
- Backend memastikan payment masih berada pada status yang dapat diverifikasi.
- Jika diterima, invoice diperbarui sesuai state machine dan histori dicatat.
- Pembayaran terverifikasi tidak dapat dihapus melalui operasi normal.
- Aksi verifikasi harus transaksional dan tercatat pada audit log.

### 5.11 Pembayaran tunai

`POST /api/v1/owner/invoices/{id}/cash-payment`

Request:

```json
{
  "amount": 1000000,
  "paid_at": "2026-12-01T10:30:00+07:00",
  "note": "Diterima langsung oleh pemilik"
}
```

Ketentuan:
- Hanya Pemilik yang dapat mencatat pembayaran tunai.
- Pembayaran harus penuh sesuai nilai invoice.
- Backend membuat payment dengan metode `cash` dan status sesuai alur pembayaran lunas.
- Invoice tidak boleh dibayar dua kali.
- Pencatatan dilakukan secara transaksional dan masuk audit log.

### 5.12 Deposit

`POST /api/v1/owner/occupancies/{id}/deposits`

Request:

```json
{
  "transaction_type": "received",
  "amount": 500000,
  "transaction_date": "2026-12-01",
  "note": "Deposit awal"
}
```

Ketentuan:
- Hanya Pemilik yang dapat mencatat transaksi deposit.
- `transaction_type` harus mengikuti enum final pada Data Dictionary.
- Deposit dicatat sebagai transaksi dan tidak mengubah invoice secara otomatis.
- Penggunaan deposit untuk tunggakan atau pengembalian tidak ditentukan oleh endpoint ini.

### 5.13 Membuat keluhan

`POST /api/v1/tenant/complaints`

Request:

```json
{
  "title": "Lampu kamar mati",
  "description": "Lampu utama kamar tidak menyala sejak tadi malam",
  "room_id": 5,
  "facility_id": 3
}
```

Response `201`:

```json
{
  "data": {
    "id": 70,
    "title": "Lampu kamar mati",
    "status": "submitted",
    "created_at": "2026-12-01T08:00:00+07:00"
  }
}
```

Ketentuan:
- Penyewa hanya dapat membuat keluhan terkait hunian yang menjadi hak aksesnya.
- Foto dapat ditambahkan melalui endpoint upload foto.
- Backend menetapkan pembuat, status awal, dan waktu pembuatan.
- Pemilik menerima notifikasi dalam aplikasi.

### 5.14 Upload foto keluhan

`POST /api/v1/complaints/{id}/photos`

Content-Type: `multipart/form-data`

| Field | Tipe | Wajib | Keterangan |
|---|---|---:|---|
| `photos[]` | file | Ya | Foto keluhan sesuai batas dan format yang ditetapkan |

Ketentuan:
- Pengguna harus memiliki akses ke keluhan tersebut.
- File divalidasi tipe MIME, ukuran, dan jumlah.
- File disimpan secara privat.
- Akses file dilakukan melalui endpoint/URL sementara yang memeriksa otorisasi, bukan path storage publik.

### 5.15 Transisi status keluhan

`POST /api/v1/complaints/{id}/transition`

Contoh request untuk mulai menangani:

```json
{
  "action": "start_processing"
}
```

Contoh request untuk menyelesaikan:

```json
{
  "action": "resolve",
  "root_cause_category": "wear_and_tear",
  "root_cause_note": "Komponen telah aus karena pemakaian.",
  "action_taken": "Komponen diganti.",
  "repair_cost": 150000
}
```

Contoh request konfirmasi oleh penyewa:

```json
{
  "action": "confirm"
}
```

Ketentuan:
- Status yang digunakan dalam kebutuhan sistem adalah Dikirim, Diterima, Diproses, Selesai, dan Dikonfirmasi.
- Backend memetakan `action` ke transisi yang sah berdasarkan role dan status saat ini.
- Klien tidak boleh mengirim status arbitrer.
- Penyelesaian keluhan menyimpan akar masalah, tindakan, dan biaya sesuai kebutuhan SRS.
- Keluhan otomatis dikonfirmasi setelah tiga hari kalender tanpa respons Penyewa setelah status Selesai.
- Proses otomatis harus idempotent dan mencatat histori status.

### 5.16 Komentar keluhan

`POST /api/v1/complaints/{id}/comments`

Request:

```json
{
  "comment": "Terima kasih, akan saya cek kembali."
}
```

Ketentuan:
- Hanya Pemilik atau Penyewa terkait yang dapat memberi komentar.
- `user_id` diambil dari token, bukan dari request body.
- Komentar tidak boleh mengubah status kecuali melalui endpoint transition.

### 5.17 Notifikasi

`GET /api/v1/notifications`

Query parameter:
- `page`
- `per_page`
- `read` (opsional)

`PATCH /api/v1/notifications/{id}/read`

`PATCH /api/v1/notifications/read-all`

Ketentuan:
- Pengguna hanya dapat membaca dan mengubah status baca notifikasi miliknya.
- Notifikasi yang sama tidak boleh dibuat ganda untuk event yang sama.
- Notifikasi MVP hanya dalam aplikasi.

## 6. Status dan Transisi Data

Nilai status berikut harus diselaraskan dengan enum/konstanta backend dan Data Dictionary. Label yang ditampilkan di UI dapat diterjemahkan, tetapi nilai internal harus konsisten.

### 6.1 Occupancy

Status yang digunakan pada rancangan sistem:
- `active`
- `ended`
- `moved` (hunian lama setelah pindah kamar; bersama hunian baru membentuk satu rantai tagihan)

Aturan:
- Satu kamar hanya boleh memiliki satu occupancy aktif.
- Occupancy lama tidak dihapus ketika penyewa pindah atau keluar.
- Status dan tanggal efektif hanya dapat diubah melalui action yang berwenang.

### 6.2 Invoice

Status invoice mengikuti state machine pada SDD dan SRS. Secara umum, API harus membedakan invoice yang menunggu pembayaran, telah dibayar, terlambat, dibatalkan, atau digantikan sesuai enum final yang digunakan pada migration.

Aturan:
- Satu invoice hanya diterbitkan sekali untuk occupancy dan periode yang sama.
- Invoice menyimpan snapshot harga.
- Invoice yang telah dibatalkan tidak diedit untuk mengubah histori; gunakan penerbitan ulang yang memiliki referensi invoice sebelumnya.
- Invoice yang telah memiliki pembayaran terverifikasi tidak dapat dibatalkan melalui alur pembatalan biasa.

### 6.3 Payment

Status pembayaran mengikuti state machine pada SDD dan SRS, minimal membedakan:
- menunggu verifikasi,
- terverifikasi/diterima,
- ditolak.

Jika status tambahan digunakan untuk pembayaran tunai atau pembatalan attempt, nilai tersebut harus ditetapkan konsisten pada ERD, migration, model, dan frontend.

Aturan:
- Tidak ada pembayaran sebagian.
- Percobaan pembayaran tetap disimpan sebagai histori.
- Penolakan menyimpan alasan.
- Pembayaran terverifikasi tidak dihapus.

### 6.4 Complaint

Status yang ditampilkan:
1. Dikirim
2. Diterima
3. Diproses
4. Selesai
5. Dikonfirmasi

Transisi hanya dilakukan melalui endpoint action dan policy yang sesuai. Backend menolak transisi yang tidak sah dengan HTTP `409`.

## 7. Validasi dan Aturan Bisnis Lintas Endpoint

1. Nomor HP akun harus unik.
2. Nomor kamar harus unik.
3. Role hanya `owner` dan `tenant`.
4. Satu kamar hanya boleh memiliki satu occupancy aktif.
5. Harga periode hanya 1, 6, atau 12 bulan.
6. Nominal uang berupa integer Rupiah.
7. Invoice menyimpan snapshot harga saat diterbitkan.
8. Satu invoice tidak boleh terbit ganda untuk occupancy dan periode yang sama.
9. Periode sewa dihitung berdasarkan aturan kalender dan anchor date yang telah disepakati.
10. Invoice periodik diterbitkan pada H-14 melalui Scheduler.
11. Pemilihan periode berikutnya dilakukan paling lambat H-15 sesuai aturan PRD.
12. Pengingat mengikuti jadwal PRD; pengiriman tidak boleh duplikat.
13. Pembayaran harus penuh; pembayaran sebagian ditolak.
14. Bukti transfer dan foto keluhan disimpan privat.
15. Semua aksi yang mengubah status transaksi harus memeriksa status sebelumnya.
16. Operasi penempatan, pindah kamar, penerbitan invoice, dan verifikasi pembayaran menggunakan transaksi database.
17. Gunakan locking saat memeriksa ketersediaan kamar dan mencegah invoice ganda.
18. Histori status pembayaran, keluhan, dan audit dipertahankan.
19. Data milik Penyewa tidak boleh dapat diakses dengan mengganti ID pada URL.
20. Keputusan bisnis terbuka tidak boleh diimplementasikan sebagai aturan final sebelum disetujui.

## 8. Pagination, Filter, dan Sorting

Endpoint daftar menggunakan query parameter berikut jika relevan:

| Parameter | Tipe | Keterangan |
|---|---|---|
| `page` | integer | Halaman yang diminta, default 1 |
| `per_page` | integer | Jumlah data per halaman, dibatasi maksimum oleh backend |
| `search` | string | Pencarian nama/nomor kamar/nomor HP sesuai resource |
| `status` | string | Filter status |
| `from` | date | Tanggal awal filter |
| `to` | date | Tanggal akhir filter |
| `sort_by` | string | Kolom sorting yang diizinkan |
| `sort_direction` | string | `asc` atau `desc` |

Backend harus menggunakan allowlist untuk `sort_by`. Input bebas tidak boleh diteruskan menjadi nama kolom SQL.

Contoh:

```text
GET /api/v1/owner/invoices?page=1&per_page=15&status=unpaid&from=2026-12-01&to=2026-12-31
```

## 9. Upload dan Akses File Privat

### 9.1 Jenis file

- Bukti pembayaran: JPG, PNG, atau PDF.
- Foto keluhan: format gambar yang diizinkan aplikasi.

Batas ukuran dan jumlah file harus mengikuti konfigurasi upload yang disepakati. SDD mencantumkan batas bukti pembayaran maksimal 5 MB.

### 9.2 Ketentuan keamanan

- Validasi dilakukan di backend, bukan hanya frontend.
- Periksa MIME type dan ekstensi.
- Nama file disimpan dengan nama acak/UUID.
- Simpan file di private storage.
- Jangan mengembalikan path filesystem.
- Download/preview harus memeriksa policy resource.
- URL sementara, jika digunakan, memiliki masa berlaku terbatas.
- File tidak boleh dapat diakses hanya dengan menebak URL.

## 10. Keamanan, Audit, dan Konsistensi

### 10.1 Keamanan

- Hash password menggunakan mekanisme hashing Laravel.
- Gunakan HTTPS pada lingkungan produksi.
- Terapkan rate limit pada login dan endpoint sensitif.
- Terapkan middleware autentikasi dan role.
- Terapkan policy untuk kepemilikan resource.
- Validasi semua input di backend.
- Jangan mengembalikan data sensitif yang tidak dibutuhkan.
- Cegah mass assignment dengan validasi dan allowlist field.

### 10.2 Audit log

Aksi berikut harus dicatat:
- Pembuatan/reset/nonaktif akun.
- Perubahan data kamar dan harga.
- Penempatan, pindah, dan pengakhiran occupancy.
- Penerbitan, pembatalan, dan penerbitan ulang invoice.
- Upload, verifikasi, dan penolakan pembayaran.
- Pencatatan pembayaran tunai dan deposit.
- Transisi status keluhan.
- Perubahan pengaturan penting.

Audit log minimal menyimpan aktor, jenis aksi, entitas, ID entitas, waktu, dan metadata perubahan yang aman. Jangan menyimpan password, token, atau isi file privat.

### 10.3 Transaksi database

Gunakan database transaction untuk operasi yang melibatkan beberapa perubahan saling bergantung, khususnya:
- Penempatan penyewa.
- Pindah kamar.
- Pengakhiran hunian jika mengubah beberapa data.
- Penerbitan invoice.
- Verifikasi pembayaran.
- Pencatatan pembayaran tunai.
- Transisi keluhan yang sekaligus mencatat histori.

Gunakan unique constraint dan row locking sebagai lapisan perlindungan tambahan, bukan hanya validasi frontend.

## 11. Pemetaan Endpoint ke Modul Backend

| Modul Laravel | Tanggung jawab |
|---|---|
| Authentication | Login, logout, profil aktif, password, token |
| Property Settings | Informasi kost (nama, alamat, WhatsApp) dan peraturan |
| Room Management | Tipe kamar, harga, kamar, fasilitas |
| Tenant Management | Akun dan profil penyewa |
| Occupancy Management | Penempatan, pindah, keluar, histori |
| Billing | Periode sewa, invoice, penerbitan, pembatalan |
| Payment | Midtrans (Snap, webhook, sinkronisasi), tunai, kredit sewa, verifikasi bukti lama, kuitansi |
| Reservation | Reservasi tamu, cek nomor HP, DP Midtrans, pelepasan, pembatalan pemilik |
| Deposit | Pencatatan transaksi deposit |
| Complaint | Keluhan, foto, komentar, transisi, histori |
| Notification | Notifikasi dalam aplikasi dan status baca |
| Dashboard & Reporting | Ringkasan, laporan, ekspor |
| Audit | Pencatatan aktivitas penting |

Controller bertugas menerima request dan mengembalikan response. Aturan bisnis ditempatkan pada service/action class sesuai pola modular monolith pada SDD. Validasi request ditempatkan pada Form Request, sedangkan pembatasan akses ditempatkan pada middleware dan policy.

## 12. Ketertelusuran ke Dokumen Acuan

| Kelompok API | Acuan SRS | Acuan ERD |
|---|---|---|
| Authentication | SRS-FR-AUTH-01 s.d. SRS-FR-AUTH-06 | `users`, `tenant_profiles` |
| Property & Room | SRS-FR-MST-01 s.d. SRS-FR-MST-07 | `settings`, `room_types`, `room_type_prices`, `rooms`, `facilities`, `room_facilities`, tabel histori fasilitas |
| Tenant & Occupancy | SRS-FR-TEN-01 s.d. SRS-FR-TEN-06 | `users`, `tenant_profiles`, `occupancies` |
| Billing & Payment | SRS-FR-BILL-01 s.d. SRS-FR-BILL-11 | `occupancies`, `invoices`, `payments`, `payment_status_histories` |
| Deposit | SRS-FR terkait pengelolaan deposit dan aturan bisnis | `deposit_transactions` |
| Complaint | SRS-FR-CMP-01 s.d. SRS-FR-CMP-07 | `complaints`, `complaint_photos`, `complaint_comments`, `complaint_status_histories` |
| Dashboard & Report | SRS-FR-DASH-01 s.d. SRS-FR-DASH-04 | Data transaksi, occupancy, fasilitas, dan keluhan |
| Notification | SRS-FR-NOTIF-01 s.d. SRS-FR-NOTIF-03 | `notifications`, `notification_logs` |
| Audit | NFR keamanan, integritas, dan traceability | `audit_logs` |

## 13. Keputusan Terbuka yang Tidak Dikunci oleh API

Hal berikut tetap harus diputuskan stakeholder sebagaimana tercantum pada PRD/SRS:
1. Apakah penyewa dengan tunggakan boleh memperpanjang sewa.
2. Apakah pindah kamar diperbolehkan saat ada tunggakan.
3. Penyelesaian sisa kredit sewa bila penyewa keluar sebelum saldo kredit habis.
4. Prosedur refund manual bila pembayaran reservasi terlambat masuk setelah kamar dilepas.
5. Apakah satu kamar dapat dihuni lebih dari satu orang.
6. Prosedur perubahan invoice yang telah diterbitkan selain pembatalan dan penerbitan ulang.
7. Konfirmasi tanggal masuk sebagai anchor siklus tagihan.
8. ~~Rekening tujuan transfer untuk MVP.~~ Tidak berlaku lagi: transfer ditangani Midtrans dan rekening bank sudah dihapus dari pengaturan.
9. Lama retensi data pribadi setelah penyewa keluar.
10. Prosedur verifikasi perubahan nomor HP penyewa.

Jika keputusan tersebut berubah, endpoint, payload, validasi, migration, dan test case yang terdampak harus diperbarui bersama-sama.

## 14. Checklist Review API

- [ ] Semua endpoint sesuai scope MVP PRD v1.2.
- [ ] Semua kebutuhan fungsional SRS v2.0 memiliki endpoint atau proses backend yang jelas.
- [ ] Nama tabel dan relasi mengacu pada ERD/Data Dictionary v1.0.
- [ ] Hak akses Pemilik dan Penyewa diterapkan di backend.
- [ ] Penyewa hanya dapat mengakses resource miliknya.
- [ ] Status transaksi hanya berubah melalui action endpoint yang sah.
- [ ] Upload menggunakan private storage.
- [ ] Scheduler tidak diekspos sebagai endpoint publik.
- [ ] Invoice dan pembayaran terlindungi dari duplikasi.
- [ ] Operasi kritis menggunakan transaksi database.
- [ ] Keputusan bisnis terbuka belum dikunci sebagai aturan final.
- [ ] Tim frontend dan backend menyepakati kontrak request/response sebelum implementasi.

## 15. Catatan Penutup

API Specification KostKuy v1.0 menjadi acuan kontrak komunikasi React SPA dan Laravel REST API. Dokumen ini masih berstatus draft teknis untuk review. Sebelum coding paralel, tim perlu menyepakati nama field final, enum status yang persis sama dengan migration, batas upload, format autentikasi Sanctum, serta detail response setiap endpoint.

Perubahan pada PRD, SRS, SDD, atau ERD harus ditelusuri ke dokumen API dan test case agar tidak terjadi perbedaan perilaku antara kebutuhan, database, backend, dan frontend.
