# 02. Database

[← Kembali ke indeks](README.md)

Sumber utama: 27 file di [be-laravel/database/migrations](../../be-laravel/database/migrations) dan relasi di [be-laravel/app/Models](../../be-laravel/app/Models). Semua tabel memakai PK `id` BIGINT auto-increment, kecuali `sessions`, `cache`, dan `job_batches` (PK string).

## 2.1 ERD (tabel domain)

Tabel bawaan Laravel (`sessions`, `cache`, `cache_locks`, `jobs`, `job_batches`, `failed_jobs`) tidak digambar.

```mermaid
erDiagram
    users ||--o| tenant_profiles : "memiliki"
    users ||--o{ occupancies : "menghuni"
    users ||--o{ complaints : "melapor"
    users ||--o{ complaint_comments : "menulis"
    users ||--o{ notifications : "menerima"
    users ||--o{ personal_access_tokens : "tokenable (morph)"
    users |o--o{ payments : "verified_by"
    users |o--o{ deposit_transactions : "recorded_by"
    users |o--o{ facility_condition_histories : "recorded_by"
    users |o--o{ complaint_status_histories : "changed_by"
    users |o--o{ reservations : "cancelled_by"

    room_types ||--o{ room_type_prices : "harga per periode"
    room_types ||--o{ rooms : "tipe"
    rooms ||--o{ room_facilities : "fasilitas"
    facilities ||--o{ room_facilities : "dipasang di"
    facilities ||--o{ facility_condition_histories : "riwayat"
    rooms |o--o{ facility_condition_histories : "room_id null = fasilitas bersama"
    rooms ||--o{ occupancies : "ditempati"
    rooms ||--o{ complaints : "lokasi"
    rooms ||--o{ reservations : "dipesan"
    facilities |o--o{ complaints : "terkait"

    occupancies ||--o{ invoices : "ditagih"
    occupancies ||--o{ deposit_transactions : "deposit (lama)"
    occupancies |o--o| reservations : "hasil penempatan"
    invoices ||--o{ payments : "dibayar"

    complaints ||--o{ complaint_photos : "foto"
    complaints ||--o{ complaint_comments : "komentar"
    complaints ||--o{ complaint_status_histories : "riwayat status"

    users {
        bigint id PK
        enum role "owner|tenant"
        string phone UK
        string password
        string photo_path
        bool is_active
        bool must_change_password
        timestamp consented_at
        tinyint failed_login_attempts
        timestamp locked_until
    }
    tenant_profiles {
        bigint id PK
        bigint user_id FK, UK
        string occupation "nullable"
        string emergency_name "nullable"
        string emergency_relation "nullable"
        string emergency_phone "nullable"
    }
    room_types {
        bigint id PK
        string name UK
        text description
    }
    room_type_prices {
        bigint id PK
        bigint room_type_id FK
        tinyint period_months "1|6|12"
        int price
    }
    rooms {
        bigint id PK
        string number UK
        tinyint floor
        bigint room_type_id FK
        enum status "vacant|reserved|occupied|maintenance"
    }
    facilities {
        bigint id PK
        string name
        enum scope "room|shared"
    }
    room_facilities {
        bigint id PK
        bigint room_id FK
        bigint facility_id FK
        enum condition_status "good|fair|damaged"
        string photo_path
        timestamp recorded_at
    }
    occupancies {
        bigint id PK
        bigint user_id FK
        bigint room_id FK
        date start_date
        date end_date
        tinyint next_period_months
        int deposit_amount "selalu 0 sejak kredit sewa"
        int rent_credit_balance
        enum deposit_status
        enum status "active|moved|ended"
    }
    invoices {
        bigint id PK
        string number UK "INV-YYYYMM-XXXX"
        bigint occupancy_id FK
        date period_start
        date period_end
        tinyint period_months
        int amount
        date due_date
        enum status "unpaid|pending_verification|paid|overdue|cancelled"
        date active_period_start "virtual"
    }
    payments {
        bigint id PK
        bigint invoice_id FK
        enum method "transfer|cash|gateway|rent_credit"
        int amount
        date paid_at "nullable"
        string proof_path
        string gateway_reference UK
        enum status "pending|approved|rejected"
        bigint verified_by FK
    }
    deposit_transactions {
        bigint id PK
        bigint occupancy_id FK
        enum type "received|deducted|refunded|forfeited"
        int amount
        date transaction_date
    }
    reservations {
        bigint id PK
        uuid booking_code UK
        bigint room_id FK
        string guest_name
        string guest_phone
        tinyint period_months
        date start_date
        int dp_amount "500000"
        string gateway_reference UK "RSV-..."
        enum status
        timestamp expires_at
        bigint occupancy_id FK
    }
    complaints {
        bigint id PK
        bigint user_id FK
        bigint room_id FK
        bigint facility_id FK
        enum category
        enum urgency "normal|emergency"
        enum status "submitted|accepted|in_progress|resolved|confirmed"
        enum root_cause_category
        int repair_cost
    }
    complaint_photos {
        bigint id PK
        bigint complaint_id FK
        string path
    }
    complaint_comments {
        bigint id PK
        bigint complaint_id FK
        bigint user_id FK
        text body
        string photo_path
    }
    complaint_status_histories {
        bigint id PK
        bigint complaint_id FK
        string old_status
        string new_status
        bigint changed_by FK "null = sistem"
    }
    facility_condition_histories {
        bigint id PK
        bigint facility_id FK
        bigint room_id FK "nullable"
        enum condition_status
        timestamp recorded_at
    }
    notifications {
        bigint id PK
        bigint user_id FK
        string type
        string event_key
        json data
        timestamp read_at
        enum wa_status "fase 2"
    }
    settings {
        bigint id PK
        string setting_key UK
        text setting_value
    }
```

## 2.2 Kebijakan foreign key

| FK | On delete | Makna |
|---|---|---|
| `tenant_profiles.user_id`, `notifications.user_id` | cascade | Ikut terhapus bersama user |
| `room_type_prices.room_type_id`, `room_facilities.room_id` | cascade | Ikut terhapus bersama induk |
| `complaint_photos/comments/status_histories.complaint_id` | cascade | Ikut terhapus bersama keluhan |
| `facility_condition_histories.room_id` | cascade | Ikut terhapus bersama kamar |
| `rooms.room_type_id`, `room_facilities.facility_id`, `occupancies.*`, `invoices.occupancy_id`, `payments.invoice_id`, `complaints.user_id/room_id`, `reservations.room_id`, `deposit_transactions.occupancy_id`, `facility_condition_histories.facility_id` | restrict | Data keuangan dan hunian tidak bisa terhapus berantai |
| `payments.verified_by`, `*.recorded_by`, `complaint_status_histories.changed_by`, `reservations.cancelled_by/occupancy_id`, `complaints.facility_id` | set null | Jejak tetap ada walau pelaku/rujukan hilang |

## 2.3 Unique constraint dan index

| Tabel | Constraint | Tujuan |
|---|---|---|
| `users` | `phone` unique | Login memakai nomor HP |
| `tenant_profiles` | `user_id` unique | Relasi 1:1 |
| `room_types` | `name` unique | |
| `room_type_prices` | (`room_type_id`, `period_months`) | Satu harga per periode per tipe |
| `rooms` | `number` unique | |
| `facilities` | (`name`, `scope`) | |
| `room_facilities` | (`room_id`, `facility_id`) | Satu fasilitas sekali per kamar |
| `invoices` | `number` unique | |
| `invoices` | (`occupancy_id`, `active_period_start`) `invoices_active_period_unique` | Satu tagihan **aktif** per hunian per periode. `active_period_start` adalah kolom virtual, `NULL` untuk tagihan `cancelled` ([migrasi](../../be-laravel/database/migrations/2026_12_17_000001_add_unique_active_period_to_invoices.php)) |
| `payments` | `gateway_reference` unique | Order Midtrans tidak dobel |
| `reservations` | `booking_code`, `gateway_reference` unique | |
| `notifications` | (`user_id`, `event_key`) | Notifikasi idempotent dari scheduler |
| `settings` | `setting_key` unique | Penyimpanan key-value |

Index pencarian: `occupancies(room_id,status)`, `occupancies(user_id,status)`, `invoices(status,due_date)`, `payments(status,verified_at)`, `complaints(status,urgency)`, `complaints(facility_id,created_at)`, `notifications(user_id,read_at)`, `reservations(room_id,status)`, `reservations(status,expires_at)`, `fch_facility_room_recorded_idx`.

## 2.4 Konvensi data

- **Uang** disimpan sebagai `unsignedInteger` dalam Rupiah utuh, tanpa desimal.
- **Status** memakai `enum` di DB dan konstanta `STATUS_*` di model.
- **Berkas** disimpan sebagai path relatif (`*_path`) di disk privat. Path tidak pernah dikirim ke klien. Klien menerima URL bertanda tangan ([ImageStorageService.php](../../be-laravel/app/Services/ImageStorageService.php)).
- **Pengaturan kost** (nama, alamat, WhatsApp, aturan kost) ada di tabel `settings` sebagai key-value ([Setting.php](../../be-laravel/app/Models/Setting.php)). Kunci rekening bank (`bank_*`) sudah tidak dibaca atau ditulis; baris lama di database yang sudah berjalan tidak dihapus.
- **Rantai hunian:** pindah kamar menutup hunian lama (`status=moved`) dan membuat hunian baru. Siklus tagihan dihitung dari tanggal masuk hunian pertama dalam rantai ([InvoiceService::chain](../../be-laravel/app/Services/InvoiceService.php)).

## 2.5 Riwayat evolusi skema

| Tanggal | Perubahan | Dampak |
|---|---|---|
| 6 Nov | Skema inti (14 tabel domain) | MVP sesuai PRD |
| 4 Des | `notifications.event_key` + unique | Notifikasi idempotent |
| 7 Des | `payments.method` + `gateway`, `paid_at` nullable, `gateway_reference` | Midtrans |
| 7 Des | `deposit_transactions`, `facility_condition_histories`, `complaint_status_histories` | |
| 8 Des | `reservations`, status kamar `reserved` | Reservasi publik + DP |
| 8 Des | `occupancies.rent_credit_balance`, `payments.method` + `rent_credit` | Deposit diganti kredit sewa |
| 14 Des | `notifications.data` (JSON) | Navigasi dari notifikasi |
| 16 Des | Biodata `tenant_profiles` nullable | Penyewa melengkapi sendiri |
| 17 Des | Unique tagihan aktif per periode | Mencegah tagihan ganda |

## Temuan

1. **Integritas kuat untuk data uang.** FK `restrict` pada tagihan dan pembayaran, operasi kritis memakai `lockForUpdate`, dan sejak 17 Des ada unique index tagihan per periode.
2. **Kolom deposit lama masih ada:** `occupancies.deposit_amount`, `deposit_status`, `deposit_note`, dan tabel `deposit_transactions`. Kode penempatan selalu mengisi `deposit_amount = 0` dan `deposit_status = 'pending'`. Endpoint yang tersisa hanya GET riwayat deposit.
3. **Status kamar disimpan** di `rooms.status`, bukan dihitung dari hunian aktif. Konsistensinya dijaga karena status diperbarui dalam transaksi yang sama dengan hunian (lihat audit B4).
4. **Tidak ada unique "satu hunian aktif per kamar/per penyewa" di DB.** Ini dijaga di kode dengan lock dan pengecekan status kamar.
5. `notifications.wa_status` dan `wa_attempts` disiapkan untuk WhatsApp fase 2 dan belum dipakai kode.

## Ketidakpastian

- Migrasi `2026_12_17_000001` baru diuji di SQLite. CI backend menjalankan `migrate:fresh` di MySQL 8 ([backend.yml](../../.github/workflows/backend.yml)), jadi pengujian MySQL terjadi saat PR dijalankan.
- Isi seeder tidak dianalisis rinci. Data demo dihapus di commit `6374f62`.
