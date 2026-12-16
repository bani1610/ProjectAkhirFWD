# 01. Arsitektur Sistem

[← Kembali ke indeks](README.md)

## 1.1 Teknologi

| Lapisan | Teknologi | Sumber |
|---|---|---|
| Backend | PHP 8.4, Laravel 12, Laravel Sanctum (token Bearer) | [be-laravel/composer.json](../../be-laravel/composer.json) |
| Database | MySQL 8 (produksi/dev), SQLite in-memory (tes) | [be-laravel/.env.example](../../be-laravel/.env.example), [be-laravel/phpunit.xml](../../be-laravel/phpunit.xml) |
| PDF | barryvdh/laravel-dompdf (kuitansi) | [Owner/ReceiptController.php](../../be-laravel/app/Http/Controllers/Api/V1/Owner/ReceiptController.php) |
| Payment gateway | Midtrans Snap + Core API (di luar MVP) | [MidtransService.php](../../be-laravel/app/Services/Gateway/MidtransService.php) |
| Frontend | React 19, React Router 7, Vite 8, Tailwind CSS v4, axios, lucide-react | [fe-react/package.json](../../fe-react/package.json) |
| Tes | PHPUnit (backend), Vitest + Testing Library (frontend) | [be-laravel/tests](../../be-laravel/tests), [fe-react/src](../../fe-react/src) |
| CI/CD | GitHub Actions: `backend.yml`, `frontend.yml`, `deploy.yml` (FTP via lftp ke hosting) | [.github/workflows](../../.github/workflows) |
| Package manager | Composer (backend), pnpm (frontend, wajib) | [README.md](../../README.md) |

## 1.2 Struktur repo

```
ProjectAkhirFWD/
├── be-laravel/              REST API
│   ├── app/
│   │   ├── Console/Commands/Billing/   command scheduler tagihan
│   │   ├── Exceptions/ApiException.php error API terstandar
│   │   ├── Http/
│   │   │   ├── Controllers/Api/V1/     controller publik + bersama
│   │   │   │   ├── Owner/              16 controller khusus pemilik
│   │   │   │   ├── Tenant/             5 controller khusus penyewa
│   │   │   │   └── Gateway/            webhook Midtrans
│   │   │   ├── Middleware/             active, password.changed, role, ForceJson
│   │   │   └── Responses/ApiResponse.php  amplop respons {success,message,data,meta}
│   │   ├── Models/                     19 model Eloquent
│   │   ├── Policies/                   Complaint, Invoice, Occupancy
│   │   └── Services/                   logika bisnis (+ Gateway/)
│   ├── config/kostkuy.php              aturan bisnis yang bisa diatur lewat .env
│   ├── database/migrations/            27 migrasi
│   └── routes/api/v1/*.php             13 file route per domain
├── fe-react/                SPA
│   └── src/
│       ├── App.jsx                     definisi rute + guard
│       ├── lib/api.js                  axios + interceptor token
│       ├── services/auth.js            login/logout, simpan sesi di localStorage
│       ├── landing/                    halaman publik + reservasi
│       ├── pages/{auth,owner,tenant}/  halaman per role
│       └── components/                 komponen bersama + per role
└── docs/                    PRD, SRS, SDD, API Spec, audit, analisis ini
```

## 1.3 Diagram arsitektur

```mermaid
flowchart LR
    subgraph Client["Browser"]
        L["Landing (publik)<br/>fe-react/src/landing"]
        O["Panel Pemilik<br/>/owner/*"]
        T["Portal Penyewa<br/>/penghuni/*"]
    end

    subgraph FE["fe-react (Vite SPA)"]
        API["lib/api.js<br/>axios + Bearer token"]
    end

    subgraph BE["be-laravel (Laravel 12)"]
        R["routes/api/v1/*<br/>prefix /api/v1"]
        MW["Middleware<br/>auth:sanctum · active ·<br/>password.changed · role"]
        C["Controllers<br/>Api/V1, Owner, Tenant, Gateway"]
        P["Policies + Gate::before<br/>(owner = semua akses)"]
        S["Services<br/>Invoice · Payment · RentCredit ·<br/>Complaint · Reservation · Notifier ·<br/>ImageStorage · Midtrans*"]
        M["Eloquent Models"]
        SCH["Scheduler (cron)<br/>billing:* · complaints:auto-confirm ·<br/>reservations:expire-pending"]
    end

    DB[("MySQL")]
    FS[("Disk privat<br/>storage/app/private")]
    MT["Midtrans<br/>Snap + Core API"]

    L & O & T --> API
    API -- "HTTP JSON /api/v1" --> R
    R --> MW --> C
    C --> P
    C --> S
    S --> M --> DB
    S --> FS
    S -- "createSnap / status" --> MT
    MT -- "webhook POST /webhooks/midtrans" --> R
    SCH --> S
```

## 1.4 Pola dan lapisan

| Lapisan | Tanggung jawab | Contoh |
|---|---|---|
| Route | Prefix `/api/v1`, satu file per domain, middleware per grup | [routes/api.php](../../be-laravel/routes/api.php) |
| Middleware | Autentikasi token, akun aktif, wajib ganti password, role | [bootstrap/app.php](../../be-laravel/bootstrap/app.php) |
| Controller | Validasi input (`$request->validate`), panggil service, bungkus respons | `OccupancyManagementController`, `PaymentController` |
| Policy | Kepemilikan data penyewa; pemilik lolos lewat `Gate::before` | [AppServiceProvider.php](../../be-laravel/app/Providers/AppServiceProvider.php) |
| Service | Aturan bisnis, transaksi DB + `lockForUpdate`, notifikasi | [InvoiceService.php](../../be-laravel/app/Services/InvoiceService.php) |
| Model | Konstanta status, relasi, cast | [Invoice.php](../../be-laravel/app/Models/Invoice.php) |
| Respons | Amplop seragam `{success, message, data, meta?}` dan `{success:false, message, code, errors?}` | [ApiResponse.php](../../be-laravel/app/Http/Responses/ApiResponse.php) |
| Exception | `ApiException` + render handler per jenis error di `bootstrap/app.php` | [ApiException.php](../../be-laravel/app/Exceptions/ApiException.php) |

Pola yang terlihat: **layered MVC dengan service layer** (bukan repository pattern). Konsistensi data dijaga dengan `DB::transaction` dan `lockForUpdate()` pada baris kamar, hunian, tagihan, dan pembayaran. Ini terlihat di penempatan, pindah kamar, checkout, verifikasi, kredit sewa, dan reservasi.

Catatan: tidak semua controller tipis. `OccupancyManagementController` (sekitar 380 baris) memuat logika penempatan, pindah kamar, dan checkout langsung di controller, tidak di service.

## 1.5 Komunikasi frontend ↔ backend

```mermaid
sequenceDiagram
    participant UI as Halaman React
    participant AX as lib/api.js (axios)
    participant V as Vite proxy (dev)
    participant L as Laravel /api/v1

    UI->>AX: api.get('/owner/rooms')
    AX->>AX: interceptor: Authorization: Bearer <localStorage.auth_token>
    AX->>V: GET /api/v1/owner/rooms
    V->>L: diteruskan ke http://localhost:8000
    L-->>AX: 200 {success, message, data, meta}
    AX-->>UI: res.data.data
    Note over AX,L: Bila 401 (selain /auth/login):<br/>hapus token + user, redirect ke /login
```

- **Base URL:** `${VITE_API_URL ?? ''}/api/v1`. Saat develop kosong (lewat proxy Vite), di produksi diisi `.env.production`. Lihat [lib/api.js](../../fe-react/src/lib/api.js).
- **Sesi:** token dan data user disimpan di `localStorage` (`auth_token`, `auth_user`). Lihat [services/auth.js](../../fe-react/src/services/auth.js).
- **Berkas privat** (foto, bukti, kuitansi) diambil lewat `openFile()` sebagai blob dengan token, bukan `<a href>`, karena endpoint berkas butuh token dan URL bertanda tangan.
- **CORS:** `supports_credentials=false`, origin diambil dari env. Lihat [config/cors.php](../../be-laravel/config/cors.php).

## 1.6 Modul aplikasi

| Modul | Backend | Frontend |
|---|---|---|
| Autentikasi | `AuthController`, middleware | `pages/auth/Login`, `ChangePassword` |
| Kamar & tipe kamar | `RoomManagementController`, `RoomTypeManagementController`, publik `RoomController`, `RoomTypeController` | `OwnerRoomsPage`, `landing/Rooms` |
| Fasilitas & kondisi | `FacilityManagementController`, `RoomFacilityManagementController`, `ConditionHistoryController`, `PhotoUploadController` | `OwnerFacilitiesPage`, `ConditionHistoryModal` |
| Penyewa & hunian | `TenantAccountController`, `OccupancyManagementController` | `OwnerTenantsPage`, `TenantDetailModal` |
| Tagihan | `InvoiceService`, `InvoiceStatusService`, `Owner/InvoiceController`, `InvoiceManagementController`, `Tenant/InvoiceController` | `OwnerBillsPage`, `TenantBillsPage` |
| Pembayaran | `PaymentService`, `RentCreditService`, `Owner/PaymentController`, `Tenant/PaymentController`, `ReceiptController` | `OwnerBillsPage`, `TenantBillsPage` |
| Payment gateway | `MidtransService`, `MidtransReconciler`, `GatewayPaymentController`, `MidtransWebhookController` | `TenantBillsPage`, `RoomReservationModal` |
| Reservasi publik | `ReservationController`, `ReservationService` | `landing/RoomReservationModal`, `OwnerTenantsPage` |
| Keluhan | `ComplaintController`, `ComplaintService`, `ComplaintPolicy` | `OwnerComplaintsPage`, `TenantComplaintsPage` |
| Notifikasi | `Notifier`, `BillingReminders`, `NotificationController` | `lib/useNotifications.js`, navbar |
| Dashboard & laporan | `DashboardController`, `ReportController` | `OwnerDashboardPage`, `OwnerReportsPage`, `TenantDashboardPage` |
| Pengaturan | `SettingController`, `HouseRuleManagementController`, `KostInfoController` | `OwnerSettingsPage`, landing |

### Ketergantungan antar service

```mermaid
flowchart TD
    OCC["OccupancyManagementController"] --> INV["InvoiceService"]
    INVM["InvoiceManagementController"] --> INV
    INVM --> RC["RentCreditService"]
    CMD["billing:issue-invoices"] --> INV
    INV --> RC
    INV --> N["Notifier"]
    PAY["PaymentService"] --> IMG["ImageStorageService"]
    PAY --> N
    GW["GatewayPaymentController"] --> MS["MidtransService"]
    WH["MidtransWebhookController"] --> MS
    WH --> REC["MidtransReconciler"]
    REC --> MS
    REC --> N
    RES["ReservationController"] --> MS
    RES --> REC
    CMP["ComplaintService"] --> IMG
    CMP --> N
    BR["BillingReminders"] --> N
```

## Temuan

1. Struktur folder dan pemisahan route per domain rapi dan konsisten. Prefix `/api/v1` siap untuk versi berikutnya.
2. Logika penempatan, pindah kamar, dan checkout ada di controller, bukan service. Ini berbeda dari modul lain (tagihan, pembayaran, keluhan) yang memakai service.
3. Frontend tidak memakai state management global. Sesi dibaca langsung dari `localStorage` di guard.

## Ketidakpastian

- Konfigurasi hosting produksi hanya dibaca dari `deploy.yml` dan [docs/DEPLOY_KostKuy.md](../DEPLOY_KostKuy.md). Lingkungan server sebenarnya tidak diperiksa.
- Queue `notifications` dikonfigurasi di `config/kostkuy.php`, tetapi tidak diperiksa apakah ada worker yang berjalan di produksi.
