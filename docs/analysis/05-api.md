# 05. Referensi API

[← Kembali ke indeks](README.md)

Sumber: [be-laravel/routes/api/v1](../../be-laravel/routes/api/v1). Dokumen kontrak resmi: [API_Specification_KostKuy_v1.0.md](../API_Specification_KostKuy_v1.0.md). Tabel di bawah dibuat dari route aktual, jadi jika keduanya berbeda, yang benar adalah kode.

## 5.1 Konvensi

- **Base URL:** `/api/v1`
- **Autentikasi:** `Authorization: Bearer <token Sanctum>`
- **Format sukses:** `{ "success": true, "message": "...", "data": ..., "meta": {...}? }`
- **Format error:** `{ "success": false, "message": "...", "code": "KODE_ERROR", "errors": {...}? }` ([ApiResponse.php](../../be-laravel/app/Http/Responses/ApiResponse.php), [bootstrap/app.php](../../be-laravel/bootstrap/app.php))
- **Semua route `/api/*` selalu membalas JSON** (`ForceJsonResponse`). Di produksi (`APP_DEBUG=false`), error tak tertangani menjadi `500 SERVER_ERROR` tanpa detail.

### Kode error umum

| HTTP | `code` | Arti |
|---|---|---|
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` | Token tidak valid / login salah |
| 403 | `FORBIDDEN`, `ACCOUNT_INACTIVE`, `PASSWORD_CHANGE_REQUIRED` | Role salah / akun nonaktif / wajib ganti password |
| 404 | `NOT_FOUND` | Resource tidak ada |
| 409 | `OCCUPANCY_CHECKOUT_CONFLICT`, `PAYMENT_ALREADY_PROCESSED`, `INVOICE_PERIOD_ALREADY_BILLED`, `INVOICE_REISSUE_CONFLICT`, `INVOICE_NOT_PAYABLE`, `ROOM_NOT_AVAILABLE`, `OCCUPANCY_CONFLICT`, `PHONE_ALREADY_REGISTERED`, `RESERVATION_ALREADY_PENDING`, `RESERVATION_NOT_RELEASABLE`, `RESERVATION_NOT_CANCELLABLE`, `RESERVATION_NOT_IN_CONFLICT`, `CREDIT_BALANCE_REMAINING`, `MOVE_REQUEST_PENDING`, `MOVE_REQUEST_NOT_PENDING`, `HTTP_ERROR` | Konflik status |
| 422 | `VALIDATION_ERROR`, `INVALID_CURRENT_PASSWORD`, `ROOM_TYPE_PRICE_MISSING`, `RESERVATION_AMOUNT_MISMATCH`, `INVALID_IMAGE` (berkas gambar rusak) | Input tidak valid |
| 423 | `ACCOUNT_LOCKED` (+ `meta.locked_until`) | Terkunci setelah 5× gagal |
| 429 | `TOO_MANY_REQUESTS` (+ `meta.retry_after`) | Kena rate limit |

### Grup middleware

| Grup | Middleware |
|---|---|
| Publik | – (sebagian dengan `throttle`) |
| Login | `auth:sanctum` |
| Bersama | `auth:sanctum`, `active`, `password.changed` |
| Pemilik | + `role:owner` |
| Penyewa | + `role:tenant` |

## 5.2 Endpoint

Kolom **FE** menunjukkan apakah endpoint dipanggil oleh `fe-react/src` (✅) atau tidak (–). Cara pengecekannya ada di §5.5.

### Publik
| Method | Path | Controller | Catatan | FE |
|---|---|---|---|:-:|
| GET | `/ping` | `PingController` | Health check | – |
| GET | `/kost-info` | `KostInfoController` | Nama, alamat, WhatsApp | ✅ |
| GET | `/room-types` | `RoomTypeController@index` | + harga | ✅ |
| GET | `/room-types/{roomType}` | `RoomTypeController@show` | | – |
| GET | `/rooms` | `RoomController@index` | | ✅ |
| GET | `/rooms/{room}` | `RoomController@show` | | – |
| GET | `/facilities` | `FacilityController@index` | | ✅ |
| GET | `/reservations/check-phone` | `ReservationController@checkPhone` | `?phone=&name=` → `{available}`. Throttle `phone-check` 20/menit per IP. Nomor yang sudah jadi akun dianggap terpakai, kecuali mantan penyewa dengan nama sama | ✅ |
| POST | `/reservations` | `ReservationController@store` | Limiter `reservations` (3/menit + 10/jam per IP). Tolak 409 `PHONE_ALREADY_REGISTERED` bila nomor sudah jadi akun (kecuali mantan penyewa bernama sama), 1 reservasi tertunda per nomor HP, lalu membuat Snap DP | ✅ |
| POST | `/reservations/{bookingCode}/release` | `ReservationController@release` | throttle 20/menit. Tamu membatalkan reservasinya yang belum dibayar agar data bisa diubah. Menanyakan Midtrans lebih dulu; ditolak 409 `RESERVATION_NOT_RELEASABLE` bila bukan `pending_payment` atau Midtrans sudah punya transaksinya. Hasil: `cancelled`, kamar `vacant` | ✅ |
| POST | `/reservations/{bookingCode}/sync` | `ReservationController@sync` | throttle 20/menit | ✅ |
| POST | `/webhooks/midtrans` | `MidtransWebhookController@handle` | Signature SHA512, throttle 120/menit | Midtrans |

### Autentikasi
| Method | Path | Middleware | Catatan | FE |
|---|---|---|---|:-:|
| POST | `/auth/login` | throttle 5/menit | `{phone, password}` → token | ✅ |
| POST | `/auth/logout` | sanctum | Cabut token saat ini | ✅ |
| GET | `/auth/me` | sanctum | Profil + `profile_complete` | ✅ |
| POST | `/auth/change-password` | sanctum | `{current_password, new_password, new_password_confirmation, consent?}` | ✅ |

### Bersama (pemilik + penyewa)
| Method | Path | Controller | Catatan | FE |
|---|---|---|---|:-:|
| GET | `/notifications` | `NotificationController@index` | | ✅ |
| PATCH | `/notifications/read-all` | `@readAll` | | ✅ |
| PATCH | `/notifications/{id}/read` | `@read` | | ✅ |
| GET | `/complaints/{complaint}` | `ComplaintController@show` | Policy | – |
| POST | `/complaints/{complaint}/transition` | `@transition` | `accept`, `start_processing`, `resolve`, `confirm`, `reopen` | ✅ |
| POST | `/complaints/{complaint}/comments` | `@comment` | | ✅ |
| POST | `/complaints/{complaint}/photos` | `@photos` | | – |
| GET | `/complaints/{complaint}/status-histories` | `@histories` | | – |
| GET | `/files/{type}/{id}` | `FileController@show` | `signed:relative` + sanctum. Type: `payment-proof`, `room-facility-photo`, `tenant-photo`, `complaint-photo`, `complaint-comment-photo` | ✅ (openFile) |

### Pemilik (`/owner/*`)
| Method | Path | Controller@method | FE |
|---|---|---|:-:|
| GET | `/owner/dashboard` | `DashboardController` | ✅ |
| GET | `/owner/room-types` | `RoomTypeManagementController@index` | ✅ |
| POST | `/owner/room-types` | `@store` | ✅ |
| GET | `/owner/room-types/{roomType}` | `@show` | – |
| PUT | `/owner/room-types/{roomType}` | `@update` | ✅ |
| DELETE | `/owner/room-types/{roomType}` | `@destroy` | ✅ |
| GET | `/owner/rooms` | `RoomManagementController@index` | ✅ |
| POST | `/owner/rooms` | `@store` | ✅ |
| GET | `/owner/rooms/{room}` | `@show` | – |
| PUT | `/owner/rooms/{room}` | `@update` | ✅ |
| DELETE | `/owner/rooms/{room}` | `@destroy` | ✅ |
| GET | `/owner/facilities` | `FacilityManagementController@index` | ✅ |
| POST | `/owner/facilities` | `@store` | ✅ |
| GET | `/owner/facilities/{facility}` | `@show` | – |
| PUT | `/owner/facilities/{facility}` | `@update` | ✅ |
| DELETE | `/owner/facilities/{facility}` | `@destroy` | ✅ |
| GET | `/owner/rooms/{room}/facilities` | `RoomFacilityManagementController@index` | ✅ |
| POST | `/owner/rooms/{room}/facilities` | `@store` | ✅ |
| PUT | `/owner/rooms/{room}/facilities/{roomFacility}` | `@update` | ✅ |
| DELETE | `/owner/rooms/{room}/facilities/{roomFacility}` | `@destroy` | ✅ |
| POST | `/owner/rooms/{room}/facilities/{roomFacility}/photo` | `PhotoUploadController@roomFacilityPhoto` | ✅ |
| GET/POST | `/owner/rooms/{room}/facilities/{facility}/condition-histories` | `ConditionHistoryController@roomIndex/roomStore` | ✅ |
| GET/POST | `/owner/shared-facilities/{facility}/condition-histories` | `@sharedIndex/sharedStore` | ✅ |
| GET | `/owner/house-rules` | `HouseRuleManagementController@show` | ✅ |
| PUT | `/owner/house-rules` | `@update` | ✅ |
| GET | `/owner/settings` | `SettingController@show` | ✅ |
| PUT | `/owner/settings` | `@update` | ✅ |
| GET | `/owner/tenants` | `TenantAccountController@index` | – |
| POST | `/owner/tenants` | `@store` | – |
| GET | `/owner/tenants/{tenant}` | `@show` | ✅ |
| PUT | `/owner/tenants/{tenant}` | `@update` | ✅ |
| GET | `/owner/tenants/{tenant}/history` | `@history` | ✅ |
| PATCH | `/owner/tenants/{tenant}/activation` | `@activation` | ✅ |
| PATCH | `/owner/tenants/{tenant}/deactivate` | `@deactivate` | – |
| POST | `/owner/tenants/{tenant}/reset-password` | `@resetPassword` | ✅ |
| POST | `/owner/tenants/{tenant}/photo` | `PhotoUploadController@tenantPhoto` | – |
| GET | `/owner/reservations` | `ReservationController@ownerIndex` | ✅ |
| POST | `/owner/reservations/{reservation}/cancel` | `@cancel` | ✅ |
| POST | `/owner/reservations/{reservation}/resolve-conflict` | `@resolveConflict` (menutup `payment_conflict` setelah DP dikembalikan manual) | ✅ |
| GET | `/owner/occupancies` | `OccupancyManagementController@index` | ✅ |
| POST | `/owner/occupancies` | `@store` (penempatan + tagihan pertama). Dari reservasi: nama dikunci dari pemesan, nomor HP boleh dikoreksi pemilik; mantan penyewa yang cocok memakai akun lamanya | ✅ |
| GET | `/owner/occupancies/{occupancy}` | `@show` | – |
| POST | `/owner/occupancies/{occupancy}/move` | `@move` (pindah langsung oleh pemilik; menggugurkan pengajuan pindah yang menunggu) | ✅ |
| GET | `/owner/room-move-requests` | `RoomMoveRequestController@ownerIndex` `?status=pending\|approved\|rejected\|cancelled`, `?user_id=` (riwayat satu penyewa); yang menunggu di atas; untuk yang menunggu ada `period_months`, `current_price`, `target_price` (tarif pada paket penyewa), `unpaid_amount` (sisa tagihan seluruh rantai hunian), `has_unpaid_invoices` | ✅ |
| POST | `/owner/room-move-requests/{moveRequest}/approve` | `@approve` (menjalankan `RoomMoveService`, sama dengan pindah langsung) | ✅ |
| POST | `/owner/room-move-requests/{moveRequest}/reject` | `@reject` `{reason}` wajib | ✅ |
| POST | `/owner/occupancies/{occupancy}/checkout` | `@checkout` | ✅ |
| GET | `/owner/occupancies/{occupancy}/deposits` | `@deposits` (riwayat deposit lama) | ✅ |
| GET | `/owner/invoices` | `Owner\InvoiceController@index` | ✅ |
| GET | `/owner/invoices/{invoice}` | `@show` | – |
| POST | `/owner/invoices/{invoice}/cancel` | `InvoiceManagementController@cancel` | – |
| POST | `/owner/invoices/{invoice}/reissue` | `@reissue` | – |
| POST | `/owner/invoices/{invoice}/cash-payment` | `Owner\PaymentController@cash` | ✅ |
| GET | `/owner/payments/pending` | `@pending` | – |
| GET | `/owner/payments/{payment}` | `@show` | – |
| POST | `/owner/payments/{payment}/verify` | `@verify` `{decision: accept\|reject, reason?}` | ✅ |
| GET | `/owner/payments/{payment}/receipt` | `ReceiptController@owner` (PDF, hanya `approved`; memuat rincian DP bila tagihan dikurangi kredit DP) | ✅ |
| GET | `/owner/complaints` | `ComplaintController@ownerIndex` | ✅ |
| GET | `/owner/reports/payments\|arrears\|repairs` | `ReportController` | ✅ |
| GET | `/owner/reports/{type}/export` | `@export` (CSV) | ✅ |

### Penyewa (`/tenant/*`)
| Method | Path | Controller@method | FE |
|---|---|---|:-:|
| GET | `/tenant/dashboard` | `TenantPortalController@dashboard` | ✅ |
| GET | `/tenant/room` | `@room` | ✅ |
| GET | `/tenant/profile` | `@showProfile` | ✅ |
| PUT | `/tenant/profile` | `@updateProfile` | ✅ |
| PATCH | `/tenant/occupancy/next-period` | `@updateNextPeriod` `{next_period_months: 1\|6\|12}` | ✅ |
| GET | `/tenant/room-move-requests` | `RoomMoveRequestController@tenantIndex` (riwayat pengajuan, `current` = kamar dan tarif sekarang, kamar kosong dengan `facilities`, `price` dan `price_difference` pada paket penyewa; `null` bila tipe kamar belum punya harga paket itu) | ✅ |
| POST | `/tenant/room-move-requests` | `@store` `{target_room_id, move_date (≥ hari ini), reason}`; 422 `ROOM_TYPE_PRICE_MISSING` bila kamar tujuan tidak punya harga paket penyewa | ✅ |
| POST | `/tenant/room-move-requests/{moveRequest}/cancel` | `@cancel` (hanya milik sendiri yang masih menunggu) | ✅ |
| GET | `/tenant/complaints` | `ComplaintController@tenantIndex` | ✅ |
| POST | `/tenant/complaints` | `@store` (multipart, 1–3 foto) | ✅ |
| GET | `/tenant/invoices` | `Tenant\InvoiceController@index` | ✅ |
| GET | `/tenant/invoices/{invoice}` | `@show` | – |
| POST | `/tenant/invoices/{invoice}/snap-token` | `GatewayPaymentController@snapToken` | ✅ |
| POST | `/tenant/payments/{payment}/sync` | `PaymentController@sync` | ✅ |
| GET | `/tenant/payments/{payment}` | `@show` | – |
| GET | `/tenant/payments/{payment}/receipt` | `ReceiptController@show` (PDF, hanya `approved`; memuat rincian DP bila tagihan dikurangi kredit DP) | ✅ |

**Total:** 105 route (`php artisan route:list --path=api/v1`). GET/POST `condition-histories` dihitung dua, laporan dihitung tiga.

## 5.3 Contoh respons

Login sukses (`POST /auth/login`):
```json
{
  "success": true,
  "message": "Login berhasil.",
  "data": {
    "user": { "id": 2, "name": "…", "phone": "08…", "role": "tenant",
              "must_change_password": true, "profile_complete": false },
    "token": "1|…",
    "token_type": "Bearer"
  }
}
```

Konflik terbit ulang (`POST /owner/invoices/{id}/reissue`):
```json
{
  "success": false,
  "message": "Periode ini sudah punya tagihan aktif. Gunakan tagihan tersebut, tidak perlu diterbitkan ulang.",
  "code": "INVOICE_PERIOD_ALREADY_BILLED"
}
```

## 5.4 Command & scheduler (bukan HTTP)

| Command | Jadwal | Sumber |
|---|---|---|
| `kostkuy:heartbeat` | Harian 07.00 WIB | [routes/console.php](../../be-laravel/routes/console.php) |
| `billing:issue-invoices` | Harian | [IssueUpcomingInvoices.php](../../be-laravel/app/Console/Commands/Billing/IssueUpcomingInvoices.php) |
| `billing:mark-overdue` | Harian | [MarkOverdueInvoices.php](../../be-laravel/app/Console/Commands/Billing/MarkOverdueInvoices.php) |
| `billing:send-reminders` | Harian | [SendBillingReminders.php](../../be-laravel/app/Console/Commands/Billing/SendBillingReminders.php) |
| `complaints:auto-confirm` | Harian | |
| `reservations:expire-pending` | Tiap menit | closure di `routes/console.php` |

## 5.5 Cross-check frontend ↔ backend

**Cara:** semua pemanggilan `api.get/post/put/patch/delete(...)` di `fe-react/src` (selain file tes) diekstrak, termasuk pemanggilan yang ditulis lintas baris. Hasilnya 65 pola unik pada analisis 16 Des; pembaruan 18 Des menambah 2 pola (`GET /reservations/check-phone`, `POST /reservations/{code}/release`), jadi 67; pembaruan 21 Des menambah 1 pola (`POST /owner/reservations/{id}/resolve-conflict`), jadi 68. Pemanggilan lewat variabel (`ConditionHistoryModal`, `openFile`) dicek manual. Daftar ini lalu dicocokkan dengan route backend.

**Hasil:**
1. **Tidak ada pemanggilan frontend ke endpoint yang tidak ada.** POST `/owner/occupancies/{id}/deposits` yang dulu ada sudah dihapus bersama form deposit.
2. **21 endpoint backend tidak dipakai frontend** (bertanda – di atas). Yang berdampak ke fungsi:
   - `POST /owner/invoices/{id}/cancel` dan `/reissue`: **pemilik tidak bisa membatalkan atau menerbitkan ulang tagihan dari UI.**
   - `POST /complaints/{id}/photos`: tambahan foto keluhan setelah dibuat tidak tersedia di UI.
   - `GET /complaints/{id}/status-histories`: riwayat status keluhan tidak tampil (audit §5 menyebut ini kebutuhan "Must").
   - `POST /owner/tenants/{id}/photo`: unggah foto penyewa tidak tersedia di UI.
   - `POST /owner/tenants` dan `GET /owner/tenants`: frontend membuat akun penyewa lewat `POST /owner/occupancies` (sekalian menempatkan).
   - `PATCH /owner/tenants/{id}/deactivate` **duplikat** dengan `PATCH /activation {is_active:false}`.
   - Endpoint detail (`GET .../{id}`) untuk kamar, tipe kamar, fasilitas, tagihan, pembayaran, hunian, dan keluhan: frontend memakai data dari endpoint daftar.

## Ketidakpastian

- Payload request/response tiap endpoint tidak didokumentasikan field per field. Rujuk ke API Specification v1.0 dan aturan `validate()` di controller.
- Pemanggilan API yang path-nya disusun dari variabel di luar pola yang dicek manual bisa saja terlewat. Hasil "tidak dipakai FE" sebaiknya dikonfirmasi sebelum endpoint dihapus.
