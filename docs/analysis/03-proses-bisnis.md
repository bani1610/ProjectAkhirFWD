# 03. Proses Bisnis, Aktor, dan Aturan

[← Kembali ke indeks](README.md)

## 3.1 Aktor

| Aktor | Identitas di sistem | Cara masuk | Sumber |
|---|---|---|---|
| **Pemilik kost** (owner) | `users.role = owner` | Login nomor HP + password | [User.php](../../be-laravel/app/Models/User.php) |
| **Penyewa** (tenant) | `users.role = tenant` | Akun dibuat pemilik, login dengan password sementara, wajib ganti password | [TenantAccountController.php](../../be-laravel/app/Http/Controllers/Api/V1/Owner/TenantAccountController.php) |
| **Calon penyewa** (tamu) | Tanpa akun, dicatat di `reservations.guest_name/phone` | Landing page publik | [ReservationController.php](../../be-laravel/app/Http/Controllers/Api/V1/ReservationController.php) |
| **Sistem** (scheduler) | `changed_by = null` di riwayat | Cron `schedule:run` | [routes/console.php](../../be-laravel/routes/console.php) |
| **Midtrans** | Signature SHA512 | Webhook | [MidtransWebhookController.php](../../be-laravel/app/Http/Controllers/Api/V1/Gateway/MidtransWebhookController.php) |

Aplikasi dirancang untuk **satu kost** (single-tenant). Tidak ada kolom `kost_id`, dan semua pemilik aktif melihat seluruh data.

## 3.2 Matriks hak akses

| Kemampuan | Tamu | Penyewa | Pemilik |
|---|:-:|:-:|:-:|
| Lihat info kost, tipe kamar, kamar, fasilitas | ✅ | ✅ | ✅ |
| Reservasi kamar + bayar DP | ✅ | – | – |
| Login, ganti password | – | ✅ | ✅ |
| Kelola tipe kamar, kamar, fasilitas, aturan kost, pengaturan | – | – | ✅ |
| Buat akun penyewa, tempatkan, pindah kamar, checkout | – | – | ✅ |
| Lihat/ubah profil sendiri | – | ✅ | – |
| Lihat/ubah data semua penyewa, reset password, aktif/nonaktif | – | – | ✅ |
| Lihat tagihan | milik sendiri | milik sendiri | semua |
| Bayar via Midtrans | – | ✅ | – |
| Verifikasi bukti, catat tunai, batalkan/terbitkan ulang tagihan | – | – | ✅ |
| Unduh kuitansi (pembayaran `approved`) | – | milik sendiri | semua |
| Buat keluhan | – | ✅ (kamar yang dihuni) | – |
| Terima / proses / selesaikan keluhan | – | – | ✅ |
| Konfirmasi / buka ulang keluhan | – | ✅ | – |
| Dashboard, laporan, ekspor CSV | – | dashboard sendiri | ✅ |

**Penegakan di backend:**
1. `auth:sanctum`: token valid.
2. `active`: `is_active = true`. Kalau tidak, token saat ini dicabut dan dijawab 403 ([EnsureAccountIsActive.php](../../be-laravel/app/Http/Middleware/EnsureAccountIsActive.php)).
3. `password.changed`: `must_change_password = false`, kalau tidak dijawab 403 `PASSWORD_CHANGE_REQUIRED`.
4. `role:owner|tenant`: dicek per grup route.
5. Policy (`Complaint`, `Invoice`, `Occupancy`): penyewa hanya boleh melihat miliknya sendiri. Pemilik lolos semua lewat `Gate::before`.
6. Route penyewa mengambil identitas dari token, tidak pernah dari parameter ([routes/api/v1/tenant.php](../../be-laravel/routes/api/v1/tenant.php)).

## 3.3 Proses bisnis utama

```mermaid
flowchart TD
    A["Pemilik menyiapkan kost<br/>tipe kamar + harga 1/6/12 bln,<br/>kamar, fasilitas, aturan"] --> B{"Penyewa datang dari?"}
    B -- "Langsung" --> C["Pemilik buat akun + tempatkan<br/>POST /owner/occupancies"]
    B -- "Landing page" --> D["Tamu reservasi + bayar DP Rp500.000<br/>via Midtrans"]
    D --> E["Pemilik tempatkan dari reservasi<br/>(DP menjadi kredit sewa)"]
    C & E --> F["Tagihan pertama terbit otomatis<br/>jatuh tempo = tanggal masuk"]
    F --> G["Penyewa ganti password,<br/>lengkapi biodata"]
    G --> H["Siklus bulanan"]
    H --> H1["H-21..H-15: pengingat pilih periode"]
    H --> H2["H-14: tagihan berikutnya terbit"]
    H --> H3["H-7/H-3/H-0: pengingat jatuh tempo"]
    H --> H4["Bayar: Midtrans / tunai / kredit sewa"]
    H4 --> H5["Pemilik verifikasi → lunas → kuitansi PDF"]
    H --> H6["Lewat jatuh tempo → terlambat,<br/>pengingat tiap 3 hari ke penyewa + pemilik"]
    H --> K["Keluhan fasilitas"]
    H --> M["Pindah kamar<br/>(siklus tagihan tetap, kredit ikut pindah)"]
    H --> N["Checkout<br/>kamar kosong, akun dinonaktifkan"]
```

## 3.4 Aturan bisnis (dari kode)

### Akun dan autentikasi
| Aturan | Sumber |
|---|---|
| Login dengan nomor HP + password, throttle 5 request/menit per IP | [routes/api/v1/auth.php](../../be-laravel/routes/api/v1/auth.php) |
| Gagal 5× berturut-turut membuat akun terkunci 15 menit (HTTP **423** `ACCOUNT_LOCKED`) | [AuthController::login](../../be-laravel/app/Http/Controllers/Api/V1/AuthController.php) |
| Akun nonaktif tidak bisa login (403 `ACCOUNT_INACTIVE`) | idem |
| Token Sanctum berlaku 10.080 menit (7 hari) secara default | [config/sanctum.php](../../be-laravel/config/sanctum.php) |
| Ganti password: minimal 8 karakter, pakai konfirmasi, persetujuan (`consent`) wajib sekali, token lain dicabut | `AuthController::changePassword` |
| Akun baru `must_change_password = true` | [User::createTenant](../../be-laravel/app/Models/User.php) |
| Penyewa dengan biodata belum lengkap ditahan di halaman Profil (hanya di frontend) | [RoleRoute.jsx](../../fe-react/src/components/RoleRoute.jsx) |

### Kamar dan hunian
| Aturan | Sumber |
|---|---|
| Penempatan hanya ke kamar `vacant` (tanpa reservasi) atau `reserved` (dari reservasi) | `OccupancyManagementController::store` |
| Penyewa lama yang ditempatkan ulang harus aktif dan tidak punya hunian aktif | idem |
| Pindah kamar: tanggal tidak boleh sebelum mulai hunian lama, kamar tujuan harus `vacant`, kredit sewa ikut pindah, hunian lama menjadi `moved` | `::move` |
| Checkout: tanggal keluar ≥ tanggal mulai, hunian menjadi `ended`, kamar menjadi `vacant`, **akun penyewa dinonaktifkan + token dicabut**. Bila masih ada saldo kredit sewa, checkout ditolak (409 `CREDIT_BALANCE_REMAINING`) sampai pemilik memilih `credit_action`: `refund` atau `forfeit`. Pilihan itu dicatat sebagai transaksi `refunded` atau `forfeited` di riwayat deposit dan saldo menjadi 0 | `::checkout` |
| Status kamar tidak bisa diubah manual saat masih dihuni | [RoomOccupancyStatusTest](../../be-laravel/tests/Feature/Api/V1/Owner/RoomOccupancyStatusTest.php) |

### Tagihan
| Aturan | Sumber |
|---|---|
| Siklus dihitung dari *anchor date* (tanggal masuk pertama dalam rantai hunian). Pindah kamar tidak memulai siklus baru | [InvoiceService.php](../../be-laravel/app/Services/InvoiceService.php) |
| Periode 1, 6, atau 12 bulan. Nominal disalin dari harga tipe kamar saat terbit | idem |
| Jatuh tempo = tanggal mulai periode. Tanggal 29–31 dipangkas ke akhir bulan tanpa bergeser permanen | idem |
| Tagihan berikutnya terbit H-14 (`billing:issue-invoices`), tonggak yang terlewat disusul | [IssueUpcomingInvoices.php](../../be-laravel/app/Console/Commands/Billing/IssueUpcomingInvoices.php) |
| Satu tagihan aktif per hunian per periode (kode + unique index DB) | `issueAt`, migrasi 17 Des |
| `unpaid` yang lewat jatuh tempo menjadi `overdue` (scheduler harian) | [InvoiceStatusService.php](../../be-laravel/app/Services/InvoiceStatusService.php) |
| Nomor tagihan `INV-YYYYMM-XXXX` | `InvoiceService::generateNumber` |
| Batal: kredit sewa yang sudah memotong tagihan dikembalikan ke saldo | [RentCreditService::refundFromInvoice](../../be-laravel/app/Services/RentCreditService.php) |
| Terbitkan ulang: hanya dari `cancelled`, dan ditolak bila periode sudah punya tagihan aktif (409) | [InvoiceManagementController.php](../../be-laravel/app/Http/Controllers/Api/V1/Owner/InvoiceManagementController.php) |
| Penyewa memilih periode berikutnya (1/6/12) asal harganya sudah diatur. Pemilik mendapat notifikasi. **Belum ada kunci H-15** | [TenantPortalController::updateNextPeriod](../../be-laravel/app/Http/Controllers/Api/V1/Tenant/TenantPortalController.php) |

### Pembayaran
| Aturan | Sumber |
|---|---|
| Pembayaran harus melunasi seluruh sisa tagihan (bayar sebagian ditolak) | [PaymentService.php](../../be-laravel/app/Services/PaymentService.php) |
| Jalur bayar penyewa: Midtrans (online) atau tunai ke pemilik. **Unggah bukti transfer sudah dihapus**; bukti lama yang masih `pending` tetap bisa diverifikasi | [routes/api/v1/tenant.php](../../be-laravel/routes/api/v1/tenant.php) |
| Verifikasi hanya oleh pemilik, terkunci (`lockForUpdate`), tidak bisa diverifikasi dua kali (409) | `verify` |
| Ditolak wajib ada alasan. Tagihan kembali ke `unpaid` atau `overdue` sesuai tanggal | `verify`, `unpaidStatusFor` |
| Tunai dicatat pemilik langsung sebagai `approved` | `recordCash` |
| Kredit sewa otomatis memotong tagihan `unpaid/overdue` (sebagai payment `rent_credit` yang `approved`) | [RentCreditService::applyToInvoice](../../be-laravel/app/Services/RentCreditService.php) |
| Kuitansi PDF hanya untuk pembayaran `approved` (penyewa dan pemilik). Frontend memilih pembayaran yang melunasi tagihan (bukan kredit DP, kecuali itu satu-satunya). Bila tagihan dikurangi kredit DP, PDF memuat baris Tagihan dan "Dikurangi DP reservasi", dan metode ditulis Tunai / Online (Midtrans) / Kredit DP reservasi | `ReceiptController`, [receipt.js](../../fe-react/src/lib/receipt.js), [payment.blade.php](../../be-laravel/resources/views/receipts/payment.blade.php) |

### Reservasi (di luar MVP PRD)
| Aturan | Sumber |
|---|---|
| Tamu: nama, HP `08` + 8–13 digit, periode 1/6/12, mulai ≥ hari ini. Limiter `reservations`: 3/menit + 10/jam per IP. Satu nomor HP hanya boleh punya satu reservasi `pending_payment` | `ReservationController::store` |
| Nomor HP yang sudah jadi akun ditolak sebelum kamar dikunci dan sebelum Midtrans dipanggil (409 `PHONE_ALREADY_REGISTERED`), karena pembuatan akun akan gagal setelah DP dibayar. Pengecualian: mantan penyewa (akun aktif, tanpa hunian aktif) dengan nama yang sama, huruf besar/kecil diabaikan. Cek yang sama tersedia sebagai `GET /reservations/check-phone` saat kolom diisi, dibatasi 20/menit per IP | `ReservationController::phoneTaken`, `User::returningTenant` |
| Tamu boleh mengubah nama, nomor HP, dan tanggal masuk sampai DP dibayar. Frontend melepas reservasi lama (`POST /reservations/{code}/release`, ditolak bila Midtrans sudah punya transaksinya) lalu membuat yang baru. Pelepasan yang sama dipanggil saat jendela Snap ditutup tanpa bayar, saat Snap melaporkan gagal, dan saat tamu menutup modal sebelum DP dibayar, jadi kamar kembali `vacant` tanpa menunggu batas waktu. Bila Midtrans sudah punya transaksi (mis. VA dibuat), pelepasan ditolak dan kamar tetap ditahan | `ReservationController::release`, [RoomReservationModal.jsx](../../fe-react/src/landing/RoomReservationModal.jsx) |
| Kamar harus `vacant` dan dikunci menjadi `reserved`. DP tetap Rp500.000 | [Reservation::DP_AMOUNT](../../be-laravel/app/Models/Reservation.php) |
| Masa tahan dan batas bayar DP `RESERVATION_HOLD_MINUTES` (default 30). Lewat batas → `expired`, kamar dilepas (scheduler tiap menit). Batas ini jaring pengaman, misalnya saat tab ditutup paksa atau pembayaran VA tidak diselesaikan | [ReservationService.php](../../be-laravel/app/Services/ReservationService.php) |
| DP yang masuk setelah reservasi tidak aktif atau kamar sudah tidak `reserved` → `payment_conflict`. Pemilik menutupnya setelah DP dikembalikan manual lewat `POST /owner/reservations/{id}/resolve-conflict` (kamar tidak diubah) | [MidtransReconciler.php](../../be-laravel/app/Services/Gateway/MidtransReconciler.php) |
| Pemilik membatalkan reservasi berbayar: wajib memilih `dp_action` = `refund` (DP dikembalikan) atau `forfeit` (DP hangus, `reason` wajib). Tanpa pilihan, API menjawab 422 `DP_ACTION_REQUIRED` dan reservasi tidak berubah. Pilihan dicatat di `dp_outcome` (`refunded`/`forfeited`) dan `cancel_reason`. Sistem tidak memindahkan dana | `ReservationController::cancel` |
| Saat ditempatkan, DP menjadi `rent_credit_balance` dan memotong tagihan pertama | `OccupancyManagementController::store` |
| Penempatan dari reservasi untuk penyewa baru: nama dikunci dari pemesan, nomor HP boleh dikoreksi pemilik dan disimpan ke reservasi. Untuk mantan penyewa yang cocok, akun lama dipakai ulang dan tidak ada akun baru | `OccupancyManagementController::store` |

### Keluhan
| Aturan | Sumber |
|---|---|
| Penyewa membuat keluhan untuk kamar yang dihuni: kategori, urgensi, judul ≤150, deskripsi ≤2000, 1–3 foto wajib | [ComplaintController::store](../../be-laravel/app/Http/Controllers/Api/V1/ComplaintController.php) |
| Fasilitas harus ada di kamar penyewa atau fasilitas bersama | idem |
| Transisi hanya lewat aksi sah per role (tabel di bawah). Setiap perubahan dicatat di riwayat dan memicu notifikasi | [ComplaintService.php](../../be-laravel/app/Services/ComplaintService.php) |
| `resolved` tanpa respons 3 hari kalender otomatis menjadi `confirmed` | `autoConfirm` |

### Notifikasi
Tipe notifikasi yang ditemukan di kode (`Notifier::send` / `toOwners`):

| Tipe | Pemicu | Penerima |
|---|---|---|
| `invoice_issued` | Tagihan terbit | Penyewa |
| `period_choice` | H-21..H-15: pilih periode berikutnya | Penyewa |
| `invoice_due` | H-7 / H-3 / H-0, hanya tagihan `unpaid` | Penyewa |
| `invoice_overdue` | H+1 lalu tiap 3 hari | Penyewa + pemilik |
| `payment_verified`, `payment_rejected` | Keputusan verifikasi | Penyewa |
| `payment_conflict` | Pembayaran Midtrans untuk tagihan berhasil, tetapi tidak bisa diterapkan ([MidtransReconciler::applyPaymentStatus](../../be-laravel/app/Services/Gateway/MidtransReconciler.php)) | Pemilik |
| `reservation_paid` | DP reservasi lunas | Pemilik |
| `occupancy_period` | Penyewa mengganti paket periode | Pemilik |
| `complaint_created` | Keluhan baru | Pemilik |
| `complaint_status`, `complaint_comment` | Perubahan status / komentar baru | Pihak lawan |

Notifikasi memakai `event_key` unik per user, sehingga scheduler yang berjalan ulang tidak membuat notifikasi ganda ([BillingReminders.php](../../be-laravel/app/Services/BillingReminders.php)). Kanal yang ada baru notifikasi dalam aplikasi. WhatsApp masih fase 2.

## 3.5 Diagram status

### Tagihan (`invoices.status`)
```mermaid
stateDiagram-v2
    [*] --> unpaid: terbit (penempatan / H-14 / terbit ulang)
    unpaid --> paid: kredit sewa menutup penuh
    unpaid --> pending_verification: bukti transfer (jalur lama, sudah dihapus)
    overdue --> pending_verification: bukti transfer (jalur lama)
    unpaid --> overdue: scheduler, due_date < hari ini
    pending_verification --> paid: pemilik terima
    pending_verification --> unpaid: pemilik tolak (sebelum jatuh tempo)
    pending_verification --> overdue: pemilik tolak (lewat jatuh tempo)
    unpaid --> paid: tunai / Midtrans settlement
    overdue --> paid: tunai / Midtrans settlement
    unpaid --> cancelled: pemilik batalkan
    overdue --> cancelled: pemilik batalkan
    cancelled --> [*]: terbit ulang = tagihan BARU
    paid --> [*]
```

### Pembayaran (`payments.status`)
```mermaid
stateDiagram-v2
    [*] --> pending: Snap dibuka (dulu juga: unggah bukti transfer)
    [*] --> approved: tunai / kredit sewa
    pending --> approved: verifikasi pemilik / Midtrans settlement
    pending --> rejected: ditolak pemilik / Midtrans gagal / digantikan transaksi baru
    approved --> rejected: kredit dikembalikan saat tagihan dibatalkan
```

### Hunian (`occupancies.status`)
```mermaid
stateDiagram-v2
    [*] --> active: penempatan
    active --> moved: pindah kamar (hunian baru dibuat)
    active --> ended: checkout
    moved --> [*]
    ended --> [*]
```

### Kamar (`rooms.status`)
```mermaid
stateDiagram-v2
    [*] --> vacant
    vacant --> reserved: tamu reservasi
    reserved --> vacant: reservasi kedaluwarsa / dibatalkan / Snap gagal dibuat
    reserved --> occupied: penempatan dari reservasi
    vacant --> occupied: penempatan langsung / pindah masuk
    occupied --> vacant: checkout / pindah keluar
    vacant --> maintenance: diubah pemilik
    maintenance --> vacant: diubah pemilik
```

### Reservasi (`reservations.status`)
```mermaid
stateDiagram-v2
    [*] --> pending_payment
    pending_payment --> paid: Midtrans settlement
    pending_payment --> expired: lewat expires_at / Snap gagal
    pending_payment --> cancelled: pemilik batalkan
    paid --> placed: pemilik tempatkan
    paid --> cancelled: pemilik batalkan (pilih refund atau forfeit)
    expired --> payment_conflict: DP masuk terlambat
    cancelled --> payment_conflict: DP masuk terlambat
```

### Keluhan (`complaints.status`)
```mermaid
stateDiagram-v2
    [*] --> submitted: penyewa kirim
    submitted --> accepted: pemilik accept
    accepted --> in_progress: pemilik start_processing
    in_progress --> resolved: pemilik resolve
    resolved --> confirmed: penyewa confirm / otomatis 3 hari
    resolved --> in_progress: penyewa reopen
    confirmed --> [*]
```

## Temuan

1. **Lingkup kode lebih luas dari PRD/SRS**: reservasi + DP, Midtrans, landing page, dan kredit sewa. Lihat [audit 15 Des](../Audit_Kesesuaian_PRD_SRS_KostKuy_2026-12-15.md) §1–4.
2. **Nasib DP saat pemilik membatalkan reservasi berbayar** kini diputuskan eksplisit oleh pemilik (`refund`/`forfeit` + alasan) dan tercatat. Sebelumnya DP hangus otomatis hanya lewat pesan respons API. Pengembalian dana tetap manual di luar aplikasi.
3. **Reservasi `payment_conflict` diselesaikan manual.** Uang sudah diterima Midtrans, tetapi reservasinya tidak aktif. Backend hanya menulis `Log::error` tanpa notifikasi ke pemilik ([MidtransReconciler::markReservationPaid](../../be-laravel/app/Services/Gateway/MidtransReconciler.php)). Di UI, reservasi ini diberi label "Perlu tindak lanjut" dan pemilik diminta menghubungi calon penyewa ([OwnerTenantsPage.jsx](../../fe-react/src/pages/owner/OwnerTenantsPage.jsx)). Pemilik menutup reservasi ini lewat tombol "Tandai DP sudah dikembalikan" (`POST /owner/reservations/{id}/resolve-conflict`, status menjadi `cancelled`, kamar tidak diubah). Sistem tidak memindahkan dana dan tidak menyimpan catatan pengembalian, hanya siapa yang menutupnya (`cancelled_by`).
4. Penyewa yang sudah checkout tidak bisa login untuk melihat atau melunasi tunggakan. Pemilik harus mengaktifkan akunnya dulu.
5. Kunci periode H-15 (penyewa tidak boleh mengganti paket mendekati jatuh tempo) belum diterapkan.

## Ketidakpastian

- Diagram transisi `rooms.status` untuk `maintenance` disimpulkan dari validasi `RoomManagementController` dan tes. Semua kombinasi transisi yang diizinkan tidak diverifikasi satu per satu.
- Kanal notifikasi selain dalam aplikasi (WhatsApp) belum ada di kode, jadi tidak didokumentasikan.
