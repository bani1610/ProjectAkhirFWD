# 06. Keamanan, Kualitas Kode, dan Pengujian

[← Kembali ke indeks](README.md)

## 6.1 Autentikasi

| Aspek | Implementasi | Sumber |
|---|---|---|
| Mekanisme | Laravel Sanctum personal access token (Bearer), bukan cookie SPA | [AuthController.php](../../be-laravel/app/Http/Controllers/Api/V1/AuthController.php) |
| Masa berlaku token | 10.080 menit (7 hari), bisa diubah lewat `SANCTUM_EXPIRATION_MINUTES` | [config/sanctum.php](../../be-laravel/config/sanctum.php) |
| Penyimpanan di klien | `localStorage` (`auth_token`, `auth_user`) | [services/auth.js](../../fe-react/src/services/auth.js) |
| Brute force | Rate limit 5/menit per IP + kunci akun 15 menit setelah 5 kali gagal | `routes/api/v1/auth.php`, `AuthController::login` |
| Password | Hash bcrypt, minimal 8 karakter, password sementara acak 12 karakter | `User::createTenant` |
| Ganti password | Token lain dicabut | `changePassword` |
| Nonaktifkan / checkout | `is_active=false` + seluruh token dicabut | `TenantAccountController`, `OccupancyManagementController::checkout` |
| 401 di frontend | Hapus sesi dan redirect ke `/login` | [lib/api.js](../../fe-react/src/lib/api.js) |

## 6.2 Otorisasi

```mermaid
flowchart LR
    R["Request"] --> A{"auth:sanctum"}
    A -- gagal --> E401["401"]
    A --> B{"active"}
    B -- nonaktif --> E403a["403 + cabut token"]
    B --> C{"password.changed"}
    C -- belum --> E403b["403 PASSWORD_CHANGE_REQUIRED"]
    C --> D{"role:owner / role:tenant"}
    D -- salah --> E403c["403 FORBIDDEN"]
    D --> P{"Policy (data penyewa)<br/>Gate::before owner = true"}
    P -- bukan miliknya --> E404["403/404"]
    P --> OK["Controller"]
```

- **Pemisahan data penyewa** memakai Policy (`InvoicePolicy`, `ComplaintPolicy`, `OccupancyPolicy`) dan identitas dari token. Ada tes khusus di `tests/Feature/Security`.
- **Berkas privat**: route `/files/{type}/{id}` mewajibkan URL bertanda tangan (`signed:relative`, berlaku `SIGNED_URL_TTL` = 1800 detik) **dan** token. `FileController` juga mengecek kepemilikan (contoh: bukti bayar hanya untuk pemilik kost atau penyewa pemilik tagihan) ([FileController.php](../../be-laravel/app/Http/Controllers/Api/V1/FileController.php)).
- **Webhook Midtrans** diverifikasi dengan signature `SHA512(order_id + status_code + gross_amount + key)`. Nominal juga dicocokkan dengan DP reservasi dan nominal pembayaran tagihan ([MidtransReconciler.php](../../be-laravel/app/Services/Gateway/MidtransReconciler.php)).

## 6.3 Validasi input dan berkas

- Setiap endpoint tulis memakai `$request->validate()`, dan error dibungkus seragam (`422 VALIDATION_ERROR`).
- Unggahan: MIME dan ekstensi dicek di backend, maksimal 5 MB, gambar di-encode ulang menjadi JPEG lewat Intervention Image (lebar maks 1600 px, kualitas 75), nama berkas UUID, disk privat, path tidak pernah dikirim ke klien ([ImageStorageService.php](../../be-laravel/app/Services/ImageStorageService.php)).
- Operasi uang dan status dibungkus `DB::transaction` + `lockForUpdate`. Tagihan aktif per periode juga dijaga unique index.

## 6.4 Temuan keamanan

Diurutkan dari risiko tertinggi.

| # | Temuan | Dampak | Bukti | Saran |
|---|---|---|---|---|
| S1 | ~~Reservasi bisa dipakai untuk menahan kamar tanpa bayar~~ **Sudah diperbaiki.** Masa tahan kini `RESERVATION_HOLD_MINUTES` (default 30 menit, sebelumnya 24 jam), satu nomor HP satu reservasi tertunda, dan limiter per IP 3/menit + 10/jam | Sisa risiko: satu IP bisa menahan sekitar 5 kamar dalam satu masa tahan, dan nomor HP bisa dikarang | [ReservationController::store](../../be-laravel/app/Http/Controllers/Api/V1/ReservationController.php), [AppServiceProvider](../../be-laravel/app/Providers/AppServiceProvider.php) | Pertimbangkan captcha kalau penyalahgunaan masih terjadi |
| S2 | **Token di `localStorage`** | Kalau ada celah XSS, token 7 hari bisa dicuri | `services/auth.js` | Tetap minimalkan risiko XSS (React sudah melakukan escape secara default). Pertimbangkan masa token lebih pendek atau Sanctum cookie mode |
| S3 | **Kunci akun bisa dipicu orang lain.** Siapa pun yang tahu nomor HP bisa mengirim 5 password salah untuk mengunci akun 15 menit | Gangguan login (DoS ringan per akun) | `AuthController::login` | Bisa diterima untuk skala kost. Catat sebagai risiko yang disadari |
| S4 | **Respons login membocorkan keberadaan akun.** Nomor yang tidak terdaftar selalu dijawab 401, sedangkan akun terdaftar yang terkunci dijawab 423 | Enumerasi nomor HP terdaftar (dibatasi throttle) | `AuthController::login` | Rendah. Opsional: samakan respons |
| S5 | **`APP_DEBUG=true` di `.env.example`** | Kalau tersalin ke server, error 500 menampilkan stack trace | [.env.example](../../be-laravel/.env.example) | Pastikan `.env` produksi berisi `APP_ENV=production` dan `APP_DEBUG=false`. `deploy.yml` tidak menyentuh `.env` server |
| S6 | **Tidak ada audit log** untuk aksi pemilik (reset password, verifikasi, batal tagihan) | Sulit menelusuri sengketa | – (tidak ada tabel atau kode audit) | Lihat audit §5, kebutuhan "Must" |
| S7 | **Route `/files/*` tanpa middleware `active`** | Token akun nonaktif sudah dicabut saat dinonaktifkan, jadi praktis aman | `routes/api/v1/files.php` | Rendah. Bisa ditambah `active` demi konsistensi |

Hal yang **sudah baik**: tidak ada secret yang ter-commit (`.env` tidak dilacak git, `fe-react/.env.production` hanya berisi URL backend publik), signature webhook diverifikasi, berkas privat, password sementara acak, CORS tanpa credentials, dan rate limit di endpoint publik yang sensitif.

## 6.5 Kualitas kode

| Aspek | Kondisi | Sumber |
|---|---|---|
| Konsistensi respons API | Baik: satu `ApiResponse` + handler exception terpusat | `bootstrap/app.php` |
| Komentar | Bahasa Indonesia, menjelaskan alasan dan merujuk PRD/SRS/API Spec | seluruh `app/` |
| Ukuran file | Terbesar: `OccupancyManagementController` (sekitar 380 baris), `MidtransService`/`MidtransReconciler` (sekitar 330 baris) | |
| Jalan pintas yang ditandai | 4 `shortcut:`: tanpa paginasi keluhan dan tagihan (100 terbaru), ekspor CSV bukan xlsx, zona waktu `locked_until` | `ComplaintController`, `ReportController`, `OwnerBillsPage`, `Login.jsx` |
| Kode/kolom sisa | Kolom deposit di `occupancies`, tabel `deposit_transactions`, route `deactivate` (duplikat `activation`) | §2, §5.5 |
| Lint frontend | 0 error, 4 peringatan `react-hooks/exhaustive-deps` (`notify` di `OwnerRoomsPage`, `OwnerTenantsPage`) | `pnpm lint` |
| Logika di controller | Penempatan, pindah, dan checkout ada di controller, tidak di service | §1.4 |

## 6.6 Pengujian

Hasil dijalankan ulang pada 21 Desember 2026 di branch `fix/audit-lanjutan-reservasi-checkout` (hasil lint masih dari 16 Desember, tidak dijalankan ulang):

| Suite | Hasil | Perintah |
|---|---|---|
| Backend (PHPUnit, SQLite in-memory) | **206 lulus**, 909 assertion | `php artisan test` |
| Frontend (Vitest) | **55 lulus**, 16 file | `pnpm test` |
| Lint frontend | 0 error, 4 peringatan | `pnpm lint` |

Sebaran tes backend ([be-laravel/tests/Feature](../../be-laravel/tests/Feature)):

Semua tes berupa feature test. Tidak ada folder `tests/Unit`. Helper bersama ada di `tests/Concerns` (misalnya `BuildsBillingData`) dan `tests/Fixtures`.

| Folder | File tes |
|---|---|
| `Api/V1` | `ApiStructureTest`, `ChangePasswordConsentTest`, `ChangePasswordTokenRevocationTest`, `ComplaintTest`, `LoginLockoutTest`, `NotificationTest`, `RoomMoveRequestTest`, `SanctumSetupTest`, `TenantBillingTest` |
| `Api/V1/Owner` | `InvoiceManagementTest`, `OwnerOperationsTest`, `RoomOccupancyStatusTest` |
| `Billing` | `BillingFlowTest`, `BillingSchedulerTest`, `FirstInvoiceOnPlacementTest`, `InvoiceServiceTest` |
| `Security` | `OwnerSeederTest`, `TenantDataIsolationTest` |
| `Gateway` | `MidtransIntegrationTest` |
| `Reservation` | `ReservationFlowTest` |
| `Console`, `Queue`, `Upload` | `SchedulerTest`, `QueueSetupTest`, `PhotoUploadTest` |
| root | `CorsTest`, `QaRegressionTest` |

Tes frontend ada di [fe-react/tests](../../fe-react/tests), dengan susunan folder yang sama seperti `src/` (file setup: `tests/setup.js`). Cakupannya `Login`, `MoveRequestsSection`, `TenantDetailModal`, `RoomReservationModal`, `OwnerBillsPage`, `OwnerComplaintsPage`, `OwnerNavbar`, `TenantBillsPage`, `TenantComplaintsPage`, `TenantDashboardPage`, `TenantRoomPage`, dan helper `api`, `format`, `receipt`, `notificationNavigation`, `landing/content`.

### CI ([.github/workflows](../../.github/workflows))

| Workflow | Isi | Catatan |
|---|---|---|
| `backend.yml` | MySQL 8 service → `migrate:fresh --seed` → `migrate:rollback` → `php artisan test` | Migrasi dan rollback diuji di MySQL asli |
| `frontend.yml` | `pnpm install --frozen-lockfile` → `pnpm lint` → `pnpm build` | **Tidak menjalankan `pnpm test`** |
| `deploy.yml` | Push ke `main`: build lalu upload via lftp, tanpa menyentuh `.env` dan storage server | |

## Temuan

1. Fondasi keamanan sudah baik untuk aplikasi skala satu kost. Risiko terbesar justru ada di **fitur di luar MVP** (S1, reservasi publik).
2. **CI frontend tidak menjalankan tes.** 31 tes Vitest tidak menjaga PR.
3. Belum ada tes end-to-end (browser) dan belum ada tes beban.

## Rekomendasi

| Prioritas | Tindakan |
|---|---|
| Tinggi | Tambahkan `pnpm test` ke `frontend.yml` |
| Sedang | Audit log aksi pemilik (S6) |
| Sedang | Sediakan UI batal dan terbit ulang tagihan, serta riwayat status keluhan |
| Rendah | Hapus route `deactivate` yang duplikat dan kolom deposit lama (perlu migrasi + keputusan tim) |
| Rendah | Bereskan 4 peringatan lint |

## Ketidakpastian

- Tidak ada uji penetrasi. Temuan di atas berasal dari membaca kode.
- Konfigurasi server produksi (HTTPS, header keamanan, versi PHP, `.env`) tidak bisa diperiksa dari repo.
- Rate limit global untuk seluruh API tidak ditemukan di `bootstrap/app.php`. Belum diverifikasi apakah hosting memasang pembatasan di depan aplikasi.
