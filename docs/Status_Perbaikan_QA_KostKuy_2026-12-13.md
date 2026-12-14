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
| QA-016, QA-018, QA-019, QA-029 | Sudah beres sebelum putaran ini | Terverifikasi sudah diperbaiki oleh refactor UI #54–#57. |
| QA-011–QA-015, QA-017, QA-020–QA-026, QA-031–QA-034 | Ditunda | Termasuk polish UX, deep link notifikasi, lokalisasi menyeluruh, dan notifikasi pembayaran. |

## Verifikasi

- Backend: `php artisan test` — seluruh tes lulus, termasuk `QaRegressionTest`
  untuk validasi HP, sync Midtrans, pembatalan/kedaluwarsa reservasi,
  status terlambat saat dibaca, sync pembayaran gateway, bukti demo, dan
  penolakan bukti >5 MB.
- Frontend: `pnpm test`, `pnpm lint` (0 error), `pnpm build` lulus.
- Pengujian Midtrans lokal: jalankan `php artisan schedule:work` dan isi
  kredensial sandbox; webhook tetap dipakai di produksi.
