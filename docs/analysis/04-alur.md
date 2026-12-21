# 04. User Flow, System Flow, dan Sequence Diagram

[← Kembali ke indeks](README.md)

## 4.1 Peta rute frontend

Sumber: [fe-react/src/App.jsx](../../fe-react/src/App.jsx), [RoleRoute.jsx](../../fe-react/src/components/RoleRoute.jsx).

| Rute | Halaman | Akses |
|---|---|---|
| `/` | `landing/Landing` (+ `RoomReservationModal`) | Publik |
| `/login` | `pages/auth/Login` | Publik |
| `/change-password` | `pages/auth/ChangePassword` | Harus login (dicek di halaman) |
| `/penghuni/dashboard`, `kamar`, `tagihan`, `keluhan`, `profil` | `pages/tenant/*` | Login + role `tenant` |
| `/owner/dashboard`, `kamar`, `fasilitas`, `penghuni`, `tagihan`, `keluhan`, `laporan`, `pengaturan` | `pages/owner/*` | Login + role `owner` |
| `*` | Redirect ke `/` | |

### Guard di frontend

```mermaid
flowchart TD
    A["Buka rute terlindungi"] --> B{"auth_token ada<br/>di localStorage?"}
    B -- tidak --> L["/login"]
    B -- ya --> C{"auth_user.role ada?"}
    C -- tidak --> L
    C -- ya --> D{"must_change_password?"}
    D -- ya --> CP["/change-password"]
    D -- tidak --> E{"tenant & profile_complete === false<br/>& bukan /penghuni/profil?"}
    E -- ya --> PR["/penghuni/profil"]
    E -- tidak --> F{"role diizinkan?"}
    F -- tidak --> H["Beranda role sendiri"]
    F -- ya --> OK["Tampilkan halaman"]
```

Guard ini hanya mengatur tampilan. Keamanan data ditegakkan di backend (middleware + policy).

## 4.2 User flow per role

### Calon penyewa (tamu)
```mermaid
flowchart LR
    A["Buka landing /"] --> B["Lihat tipe kamar, harga,<br/>fasilitas, info kost"]
    B --> C{"Mau pesan?"}
    C -- "Hubungi" --> W["Tombol WhatsApp pemilik"]
    C -- "Reservasi" --> D["Isi nama, HP, periode,<br/>tanggal masuk"]
    D --> E["Popup Snap Midtrans<br/>bayar DP Rp500.000"]
    E -- sukses --> F["Sinkron status<br/>POST /reservations/{code}/sync"]
    F --> G["Kamar terkunci, tunggu<br/>dihubungi pemilik"]
    E -- "tutup / gagal" --> X["Kamar dilepas saat kedaluwarsa"]
```

### Penyewa
```mermaid
flowchart TD
    A["Terima nomor HP + password<br/>sementara dari pemilik"] --> B["/login"]
    B --> C["/change-password<br/>+ setujui kebijakan"]
    C --> D{"Biodata lengkap?"}
    D -- tidak --> E["/penghuni/profil<br/>isi pekerjaan + kontak darurat"]
    D -- ya --> F["/penghuni/dashboard"]
    E --> F
    F --> G["Kamar: fasilitas + kondisi,<br/>aturan kost"]
    F --> H["Tagihan"]
    H --> H2["Bayar via Midtrans"]
    H --> H3["Unduh kuitansi (lunas)"]
    F --> I["Keluhan: buat (1-3 foto),<br/>komentar, konfirmasi / buka ulang"]
    F --> J["Pilih paket periode<br/>berikutnya 1/6/12 bln"]
    F --> K["Notifikasi (lonceng)"]
```

### Pemilik
```mermaid
flowchart TD
    A["/login"] --> B["/owner/dashboard<br/>okupansi, tunggakan, keluhan"]
    B --> K["Kamar: tipe + harga, kamar, status"]
    B --> FS["Fasilitas: master, per kamar,<br/>kondisi + foto, riwayat"]
    B --> P["Penghuni"]
    P --> P1["Tambah penyewa + tempatkan<br/>(password sementara tampil sekali)"]
    P --> P2["Tempatkan dari reservasi berbayar<br/>(nomor HP bisa dikoreksi;<br/>mantan penyewa pakai akun lama)"]
    P --> P3["Pindah kamar / akhiri sewa"]
    P --> P4["Detail: profil, saldo sewa,<br/>riwayat, reset password, aktif/nonaktif"]
    B --> T["Tagihan: verifikasi bukti,<br/>catat tunai, kuitansi"]
    B --> KL["Keluhan: terima → proses → selesai,<br/>akar masalah, biaya"]
    B --> LP["Laporan: pembayaran, tunggakan,<br/>perbaikan, ekspor CSV"]
    B --> S["Pengaturan: info kost,<br/>aturan kost"]
```

## 4.3 Sequence diagram

### Login dan ganti password pertama
Sumber: [AuthController.php](../../be-laravel/app/Http/Controllers/Api/V1/AuthController.php), [services/auth.js](../../fe-react/src/services/auth.js).

```mermaid
sequenceDiagram
    actor U as Penyewa
    participant FE as React
    participant API as AuthController
    participant DB as users / tokens

    U->>FE: nomor HP + password
    FE->>API: POST /auth/login (throttle 5/menit)
    API->>DB: cari user by phone
    alt terkunci (locked_until di masa depan)
        API-->>FE: 423 ACCOUNT_LOCKED
    else password salah
        API->>DB: failed_login_attempts++ (≥5 → kunci 15 menit)
        API-->>FE: 401 INVALID_CREDENTIALS / 423
    else akun nonaktif
        API-->>FE: 403 ACCOUNT_INACTIVE
    else sukses
        API->>DB: reset counter, buat token Sanctum
        API-->>FE: {user{role, must_change_password, profile_complete}, token}
        FE->>FE: simpan auth_token + auth_user di localStorage
    end
    FE->>FE: RoleRoute: must_change_password → /change-password
    U->>FE: password lama, baru, konfirmasi, consent
    FE->>API: POST /auth/change-password
    API->>DB: hash password, must_change_password=false,<br/>consented_at, hapus token lain
    API-->>FE: 200
```

### Penempatan penyewa dan tagihan pertama
Sumber: [OccupancyManagementController::store](../../be-laravel/app/Http/Controllers/Api/V1/Owner/OccupancyManagementController.php), [InvoiceService.php](../../be-laravel/app/Services/InvoiceService.php), [RentCreditService.php](../../be-laravel/app/Services/RentCreditService.php).

```mermaid
sequenceDiagram
    actor O as Pemilik
    participant C as OccupancyManagementController
    participant DB as Database
    participant INV as InvoiceService
    participant RC as RentCreditService
    participant N as Notifier

    O->>C: POST /owner/occupancies {room_id, penyewa baru/lama, start_date, periode, reservation_id?}
    C->>DB: BEGIN, lock rooms (+ reservation)
    alt kamar tidak vacant/reserved sesuai kasus
        C-->>O: 409
    end
    alt penyewa baru
        C->>DB: User::createTenant (password sementara acak, must_change_password)
    else penyewa lama
        C->>DB: lock user, cek is_active & tidak punya hunian aktif
    end
    C->>DB: insert occupancy (rent_credit_balance = DP reservasi atau 0)
    C->>DB: room.status = occupied, reservation.status = placed
    C->>INV: issueFirst(occupancy)
    INV->>DB: cek tagihan aktif periode anchor (idempotent)
    INV->>DB: insert invoice (unique: 1 aktif/periode)
    INV->>RC: applyToInvoice (kredit DP memotong tagihan)
    INV->>N: invoice_issued → penyewa
    C->>DB: COMMIT
    C-->>O: 201 {occupancy, temporary_password?}
```

### Verifikasi bukti transfer lama
Unggah bukti transfer oleh penyewa sudah dihapus. Pemilik tetap bisa memverifikasi bukti lama yang masih `pending` lewat `POST /owner/payments/{id}/verify` ([PaymentService::verify](../../be-laravel/app/Services/PaymentService.php)): diterima → tagihan `paid`, ditolak (alasan wajib) → tagihan kembali `unpaid`/`overdue`.

### Pembayaran tagihan via Midtrans
Sumber: [GatewayPaymentController.php](../../be-laravel/app/Http/Controllers/Api/V1/Tenant/GatewayPaymentController.php), [MidtransWebhookController.php](../../be-laravel/app/Http/Controllers/Api/V1/Gateway/MidtransWebhookController.php), [MidtransReconciler.php](../../be-laravel/app/Services/Gateway/MidtransReconciler.php).

```mermaid
sequenceDiagram
    actor T as Penyewa
    participant FE as TenantBillsPage
    participant GW as GatewayPaymentController
    participant MS as MidtransService
    participant MT as Midtrans
    participant WH as MidtransWebhookController
    participant REC as MidtransReconciler
    participant DB as Database

    T->>FE: Bayar online
    FE->>GW: POST /tenant/invoices/{id}/snap-token
    GW->>MS: createSnapTransaction(orderId, sisa tagihan)
    MS->>MT: Snap API
    MT-->>MS: token, redirect_url
    GW->>DB: payment gateway lama → rejected; insert payment gateway pending
    GW-->>FE: token
    FE->>MT: Snap.js popup, penyewa membayar
    par Webhook (produksi)
        MT->>WH: POST /webhooks/midtrans
        WH->>MS: verifySignature (SHA512)
        WH->>REC: applyPaymentStatus
    and Sinkron manual (localhost / cadangan)
        FE->>GW: POST /tenant/payments/{id}/sync
        GW->>REC: syncPayment → MS.transactionStatus (Core API)
    end
    REC->>DB: settlement → payment approved, invoice paid<br/>gagal/expire → payment rejected
```

### Reservasi kamar dengan DP
Sumber: [ReservationController.php](../../be-laravel/app/Http/Controllers/Api/V1/ReservationController.php), [ReservationService.php](../../be-laravel/app/Services/ReservationService.php).

```mermaid
sequenceDiagram
    actor G as Tamu
    participant RC as ReservationController
    participant DB as Database
    participant MS as MidtransService
    participant MT as Midtrans
    participant REC as MidtransReconciler
    participant SCH as Scheduler (tiap menit)

    G->>RC: GET /reservations/check-phone (saat nomor diisi, 20/menit per IP)
    RC-->>G: available true/false
    G->>RC: POST /reservations (limiter 3/menit + 10/jam per IP)
    RC->>DB: tolak 409 PHONE_ALREADY_REGISTERED bila nomor sudah jadi akun<br/>(kecuali mantan penyewa bernama sama)
    RC->>DB: tolak 409 bila nomor HP masih punya reservasi pending
    RC->>DB: BEGIN, lock room (harus vacant)
    RC->>DB: insert reservation pending_payment (DP 500.000, expires_at), room → reserved
    RC->>MS: createReservationTransaction
    alt Midtrans gagal
        RC->>DB: reservation → expired, room → vacant
        RC-->>G: error
    else
        RC-->>G: token Snap + booking_code
    end
    G->>MT: bayar DP
    MT->>REC: webhook (order RSV-..., cek nominal = dp_amount)
    G->>RC: POST /reservations/{booking_code}/sync
    REC->>DB: reservasi masih pending & kamar reserved → paid<br/>selain itu → payment_conflict
    SCH->>DB: expirePending: lewat expires_at → expired, room → vacant
    opt Tamu mengubah data sebelum DP dibayar
        G->>RC: POST /reservations/{booking_code}/release
        RC->>REC: syncReservation (tanya Midtrans)
        alt Midtrans sudah punya transaksi atau status bukan pending_payment
            RC-->>G: 409 RESERVATION_NOT_RELEASABLE
        else
            RC->>DB: reservation → cancelled, room → vacant
            G->>RC: POST /reservations (data baru)
        end
    end
```

### Siklus keluhan
Sumber: [ComplaintService.php](../../be-laravel/app/Services/ComplaintService.php).

```mermaid
sequenceDiagram
    actor T as Penyewa
    actor O as Pemilik
    participant CS as ComplaintService
    participant DB as Database
    participant N as Notifier

    T->>CS: POST /tenant/complaints (kategori, urgensi, 1-3 foto)
    CS->>DB: complaint submitted + foto + riwayat
    CS->>N: complaint_created → pemilik
    O->>CS: transition accept → start_processing → resolve (akar masalah, tindakan, biaya)
    CS->>DB: status + riwayat (changed_by = pemilik)
    CS->>N: complaint_status → penyewa
    alt penyewa puas
        T->>CS: transition confirm
    else belum beres
        T->>CS: transition reopen → in_progress
    else diam 3 hari
        Note over CS,DB: complaints:auto-confirm → confirmed (changed_by = null)
    end
```

### Scheduler harian (07.00 Asia/Jakarta)
Sumber: [routes/console.php](../../be-laravel/routes/console.php).

```mermaid
flowchart LR
    CRON["cron * * * * *<br/>schedule:run"] --> HB["kostkuy:heartbeat"]
    CRON --> I["billing:issue-invoices<br/>terbit H-14"]
    CRON --> M["billing:mark-overdue<br/>unpaid → overdue"]
    CRON --> R["billing:send-reminders<br/>pilih periode, jatuh tempo, terlambat"]
    CRON --> C["complaints:auto-confirm<br/>resolved 3 hari → confirmed"]
    CRON --> X["reservations:expire-pending<br/>tiap menit"]
```

Semua tugas harian memakai `withoutOverlapping()` dan `onOneServer()`. Urutan pendaftaran adalah issue → mark-overdue → reminders. Laravel menjalankan tugas yang jatuh tempo pada menit yang sama sesuai urutan pendaftaran.

## Temuan

1. Ada dua jalur konfirmasi Midtrans (webhook + sinkron manual). Keduanya memakai `MidtransReconciler` yang sama, jadi hasilnya konsisten dan tidak dobel.
2. Penahanan biodata penyewa yang belum lengkap **hanya ada di frontend** (`RoleRoute`). API penyewa lain tetap bisa dipanggil langsung.
3. Endpoint terbitkan ulang dan batalkan tagihan tidak dipanggil dari frontend mana pun, jadi pemilik belum bisa memakainya lewat UI. Lihat [05-api.md](05-api.md#55-cross-check-frontend--backend).

## Ketidakpastian

- Detail tampilan tiap halaman tidak diperiksa baris per baris. User flow disusun dari rute, pemanggilan API, dan nama komponen.
- Perilaku Snap.js di sisi browser (callback `onSuccess`/`onClose`) tidak diuji langsung.
