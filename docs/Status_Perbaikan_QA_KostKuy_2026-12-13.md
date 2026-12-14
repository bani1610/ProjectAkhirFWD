# Status Perbaikan QA KostKuy — 13 Desember 2026

Dokumen ini mencatat status tindak lanjut atas Laporan QA KostKuy tanggal
13 Desember 2026. Putaran perbaikan ini mencakup triage seluruh temuan,
lalu implementasi P0 (kritis) dan P1 (tinggi).

## Keputusan lingkup

- Foto keluhan tetap **wajib** sesuai SRS; copy UI diperjelas (QA-008).
- Pembayaran sebagian **ditunda**; aturan pelunasan penuh dipertahankan dan
  copy diperjelas (QA-009).
- Deposit tidak diaktifkan kembali sebagai transaksi tulis karena model
  proyek sudah beralih ke DP/kredit sewa. UI kini menampilkan sisa DP/kredit
  di akhir sewa dan di Kamar Saya (QA-010).
- Sinkronisasi status Midtrans ditambahkan agar pengembangan lokal tidak
  bergantung pada webhook (QA-001, QA-004).

## Ringkasan status

| ID | Status | Tindak lanjut |
| --- | --- | --- |
| QA-001 | Diperbaiki | Endpoint sync reservasi + konsiliasi Midtrans; Snap memverifikasi status setelah sukses. |
| QA-002 | Diperbaiki | Seeder menulis berkas bukti transfer demo ke disk privat; ada tes regresi. |
| QA-003 | Diperbaiki | Validasi nomor HP `^08[0-9]{8,13}$` di server dan form reservasi. |
| QA-004 | Diperbaiki | Tombol Bayar Online (Snap) di tagihan penyewa + sync status. |
| QA-005 | Diperbaiki | Kamar "dipesan" dihitung dan ditampilkan di dashboard; periode pemasukan disebutkan. |
| QA-006 | Diperbaiki | Status terlambat diselaraskan saat dashboard/tagihan dibaca dan oleh scheduler; scheduler lokal didokumentasikan. |
| QA-007 | Diperbaiki | Reservasi pending dapat dibatalkan; hold kedaluwarsa dilepas saat daftar reservasi dibuka. |
| QA-008 | Diterima sesuai SRS | Foto tetap wajib; label dan pesan validasi diperjelas. |
| QA-009 | Ditunda | Pembayaran sebagian belum didukung; copy menegaskan nominal harus sama dengan sisa tagihan. |
| QA-010 | Disesuaikan | Deposit lama bersifat baca-saja; UI menampilkan sisa DP/kredit sewa saat checkout dan di Kamar Saya. |
| QA-027 | Diperbaiki | `/tenant/dashboard` mengirim harga periode dan hitungan keluhan; simpan periode divalidasi. |
| QA-028 | Diperbaiki | Payload mengirim `paid_until` dan `current_period_end`; UI menampilkan periode tagihan bila belum ada pembayaran lunas. |
| QA-030 | Diperbaiki | Validasi tipe/ukuran 5 MB di klien, batas waktu unggah, dan pesan error jelas. |
| QA-011 | Diperbaiki | Tombol pembayaran nonaktif setelah DP lunas; warna pesan mengikuti jenis hasil. |
| QA-012 | Diperbaiki | Notifikasi menandai dirinya dibaca dan membuka item terkait lewat anchor. |
| QA-013 | Diperbaiki | Duplikat nomor kamar menampilkan pesan inline di formulir. |
| QA-014 | Diperbaiki | Error nomor HP duplikat tampil inline di formulir penyewa. |
| QA-015 | Diperbaiki | Tanggal transfer diformat lengkap dengan waktu WIB. |
| QA-016, QA-018, QA-019, QA-029 | Sudah beres sebelum putaran ini | Terverifikasi sudah diperbaiki oleh refactor UI #54–#57. |
| QA-017 | Diperbaiki | Definisi keluhan terbuka/menunggu konfirmasi ditampilkan terpisah dan konsisten. |
| QA-020 | Diperbaiki | Sandi sementara disamarkan dengan tombol lihat/sembunyikan. |
| QA-021 | Sebagian | Esc, klik luar, label navigasi, dan tombol Keluar teks sudah ada; focus trap belum. |
| QA-022 | Diperbaiki | Unduh kuitansi memberi umpan balik; klaim hero tidak lagi menyebut SLA tak terverifikasi. |
| QA-023 | Diperbaiki | Waktu komentar tampil di sisi penyewa dan riwayat diskusi pemilik. |
| QA-024 | Diperbaiki | Kolom tagihan menjadi "Sisa / total tagihan". |
| QA-025 | Tidak tereproduksi | Latensi login tidak muncul di lingkungan pengujian; perlu profiling bila berulang. |
| QA-026 | Diperbaiki | Pesan kunci akun konsisten dan menyebut waktu buka. |
| QA-031 | Diperbaiki | Pesan validasi berbahasa Indonesia lewat `lang/id`. |
| QA-032 | Diperbaiki | Foto keluhan ditampilkan dan dapat dibuka di sisi penyewa. |
| QA-033 | Diperbaiki | Notifikasi bukti masuk, pembayaran diterima, dan penolakan dibuat untuk kedua peran. |
| QA-034 | Diperbaiki | Daftar tagihan dimuat ulang setelah unggah sehingga banner penolakan lama hilang. |

## Verifikasi

- Backend: `php artisan test` — **152 tes lulus**, termasuk `QaRegressionTest`
  untuk validasi HP, sync Midtrans, pembatalan/kedaluwarsa reservasi,
  status terlambat saat dibaca, sync pembayaran gateway, bukti demo,
  notifikasi pembayaran, dan penolakan bukti >5 MB.
- Frontend: `pnpm test` (**21 tes lulus**), `pnpm lint` (0 error), `pnpm build` lulus.
- Pengujian Midtrans lokal: jalankan `php artisan schedule:work` dan isi
  kredensial sandbox; webhook tetap dipakai di produksi.
