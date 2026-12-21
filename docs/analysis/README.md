# Analisis Teknis KostKuy

| | |
|---|---|
| Tanggal analisis | 16 Desember 2026 (diperbarui 18 dan 21 Desember 2026, lihat catatan di bawah) |
| Kode yang dianalisis | branch `fix/audit-bug-sisa` (dari `origin/main` `f19243d` + perbaikan BUG-2 s.d. BUG-5, pembatasan reservasi, dan penghapusan unggah bukti transfer) |
| Pembaruan 18 Des | Diselaraskan dengan branch `fix/rollback-unique-tagihan`: cek nomor HP terdaftar saat reservasi (`check-phone`, 409 `PHONE_ALREADY_REGISTERED`), pelepasan reservasi (`release`), akun mantan penyewa dipakai ulang, koreksi nomor HP oleh pemilik saat penempatan, kuitansi dari pembayaran pelunasan dengan rincian DP, dan penghapusan rekening bank dari pengaturan. Yang dihitung ulang: jumlah endpoint (98) dan tes (173 backend, 31 frontend). Angka dan bagian lain tidak dibaca ulang. |
| Pembaruan 21 Des | Branch `fix/audit-lanjutan-reservasi-checkout`: endpoint `POST /owner/reservations/{id}/resolve-conflict` untuk menutup reservasi `payment_conflict`, checkout yang mewajibkan `credit_action` bila saldo sewa tersisa (409 `CREDIT_BALANCE_REMAINING`), dan gambar rusak ditolak 422 `INVALID_IMAGE`. Yang dihitung ulang: jumlah endpoint (99), tes (188 backend, 36 frontend), dan pola pemanggilan frontend (68). Narasi `payment_conflict` dan checkout di 03, daftar kode error di 05, dan pelepasan kamar saat pembayaran Snap dibatalkan juga sudah disesuaikan. |
| Cara | Membaca kode backend, frontend, migrasi, route, dan workflow CI; menjalankan seluruh tes; mencocokkan pemanggilan API frontend dengan route backend |
| Tidak mengubah | Kode aplikasi. Dokumen ini hanya menambah file di `docs/analysis/` |

KostKuy adalah aplikasi pengelolaan **satu kost**: pemilik mengelola kamar, fasilitas, penyewa, tagihan, dan keluhan, sedangkan penyewa membayar tagihan dan melaporkan kerusakan. Backend memakai Laravel 12 (REST API + Sanctum), frontend memakai React 19 (Vite SPA), dan database MySQL 8.

## Daftar dokumen

| No | Dokumen | Isi |
|---|---|---|
| 01 | [Arsitektur](01-arsitektur.md) | Teknologi, struktur folder, lapisan, komunikasi FE↔BE, modul, dependensi service |
| 02 | [Database](02-database.md) | ERD, kebijakan FK, unique/index, konvensi data, evolusi skema |
| 03 | [Proses bisnis](03-proses-bisnis.md) | Aktor, matriks hak akses, aturan bisnis per modul, diagram status |
| 04 | [Alur](04-alur.md) | Rute frontend, user flow per role, sequence diagram proses utama, scheduler |
| 05 | [API](05-api.md) | 99 endpoint, format respons, kode error, cross-check FE↔BE |
| 06 | [Keamanan & kualitas](06-keamanan-kualitas.md) | Auth, otorisasi, temuan keamanan, kualitas kode, tes, CI, rekomendasi |

Dokumen terkait yang sudah ada sebelumnya: [PRD v1.2](../PRD_KostKuy_v1.2_Revisi_Lengkap.md), [SRS v2.0](../SRS_KostKuy_v2.0_Revisi_Selaras_PRD_v1.2.md), [SDD v1.0](../System_Design_Document_KostKuy_v1.0.md), [API Spec v1.0](../API_Specification_KostKuy_v1.0.md), [Audit 15 Des](../Audit_Kesesuaian_PRD_SRS_KostKuy_2026-12-15.md).

## Ringkasan

```mermaid
flowchart LR
    G["Tamu"] -->|reservasi + DP| FE
    T["Penyewa"] --> FE
    O["Pemilik"] --> FE
    FE["React SPA"] -->|"/api/v1 + Bearer"| BE["Laravel API"]
    BE --> DB[("MySQL")]
    BE --> FS[("Berkas privat")]
    BE <-->|Snap / webhook| MT["Midtrans"]
    CRON["Scheduler harian"] --> BE
```

**Angka utama**

| | |
|---|---|
| Endpoint API | 99 |
| Tabel domain | 19 (+ tabel bawaan Laravel) |
| Model / Service / Policy | 19 / 11 / 3 |
| Halaman frontend | 2 auth + 5 penyewa + 8 pemilik + landing |
| Tes | Backend 188 lulus, frontend 36 lulus |

## Temuan utama (lintas dokumen)

| # | Temuan | Detail |
|---|---|---|
| 1 | Fitur inti MVP lengkap dan teruji: auth, kamar, fasilitas, hunian, tagihan otomatis, pembayaran + verifikasi, kuitansi, keluhan, notifikasi, laporan | [03](03-proses-bisnis.md) |
| 2 | Kode memuat fitur **di luar lingkup PRD/SRS**: reservasi + DP, Midtrans, landing page, kredit sewa (pengganti deposit). Dokumen PRD/SRS belum diperbarui | [03](03-proses-bisnis.md), audit §2 |
| 3 | ~~Reservasi publik bisa menahan kamar 24 jam tanpa bayar~~ **Sudah diperbaiki**: masa tahan 30 menit, satu reservasi tertunda per nomor HP, dan limiter per IP | [06 S1](06-keamanan-kualitas.md#64-temuan-keamanan) |
| 4 | **21 endpoint backend tidak dipakai frontend**, termasuk batal/terbit ulang tagihan, riwayat status keluhan, dan unggah foto penyewa | [05 §5.5](05-api.md#55-cross-check-frontend--backend) |
| 5 | CI frontend tidak menjalankan tes Vitest | [06 §6.6](06-keamanan-kualitas.md#66-pengujian) |
| 6 | Sisa model deposit (kolom, tabel, endpoint GET) masih ada setelah diganti kredit sewa | [02](02-database.md#temuan) |
| 7 | Kebutuhan PRD yang belum ada: kunci periode H-15, audit log, ekspor xlsx | [03](03-proses-bisnis.md#temuan), [06](06-keamanan-kualitas.md) |
| 8 | Integritas data uang kuat: transaksi + row lock + FK restrict + unique tagihan per periode | [02](02-database.md#temuan) |

## Verifikasi silang

| Pasangan | Hasil |
|---|---|
| Frontend → route backend | Semua 68 pola pemanggilan + pemanggilan via variabel cocok dengan route yang ada |
| Route → controller | Dibaca dari `routes/api/v1/*.php`, jumlahnya cocok dengan `php artisan route:list` (99) |
| Model ↔ migrasi | Relasi Eloquent cocok dengan FK di migrasi. Kolom virtual `active_period_start` disembunyikan dari API |
| Status di kode ↔ enum DB | Konstanta `STATUS_*` cocok dengan enum migrasi terakhir (termasuk `reserved`, `gateway`, `rent_credit`) |
| Kode ↔ PRD/SRS | Tidak diulang di sini. Lihat [audit 15 Des](../Audit_Kesesuaian_PRD_SRS_KostKuy_2026-12-15.md) |

## Batasan analisis

- Analisis dilakukan dengan membaca kode dan menjalankan tes otomatis. **Aplikasi tidak dijalankan di browser** dan tidak ada uji penetrasi.
- Migrasi terbaru (`2026_12_17_000001`) baru diuji di SQLite. Pengujian di MySQL terjadi lewat CI `backend.yml`.
- Konfigurasi server produksi (`.env`, HTTPS, cron, queue worker) tidak bisa diperiksa dari repo.
- Field request/response tidak didokumentasikan per endpoint. Rujuk ke API Specification v1.0 dan aturan `validate()` di controller.
- Setiap dokumen punya bagian **Ketidakpastian** sendiri untuk hal yang tidak bisa dipastikan dari kode.
