# Progress Proyek KostKuy, Kelompok 12

Laporan progress mingguan untuk mentor ada di [`Progress_KostKuy_Kelompok12.xlsx`](Progress_KostKuy_Kelompok12.xlsx).

## Wajib: update Excel setiap kali ada perubahan

Setiap PR yang menyelesaikan atau memajukan tugas di sprint **harus ikut meng-update file Excel ini di PR yang sama**. Kalau tidak di-update, progress kamu tidak terlihat di laporan ke mentor.

### Langkah

1. Sebelum mengedit, ambil versi terbaru dulu:
   ```bash
   git checkout main
   git pull
   git checkout -b <branch-kamu>
   ```
2. Buka `docs/Progress_KostKuy_Kelompok12.xlsx`, cari minggu dan baris **nama kamu sendiri**.
3. Isi kolom berikut:

   | Kolom | Isi |
   |---|---|
   | Target Individu (%) | Persentase tugasmu yang sudah selesai |
   | Problem/Solved | `Problem: ... Solved: ...` jika ada kendala |
   | Status di Repo | `Selesai` / `Sebagian` / `Belum` |
   | Bukti | Nomor PR atau issue, misalnya `PR #32, closes #17` |

4. Ubah juga warna sel Status: hijau untuk Selesai, kuning untuk Sebagian, merah untuk Belum.
5. Commit Excel bersama kodenya, lalu centang checklist di deskripsi PR.

### Aturan supaya tidak konflik

File `.xlsx` adalah file biner, jadi **Git tidak bisa menggabungkan konfliknya**. Kalau dua orang mengedit berbarengan, salah satu harus mengulang editannya.

- Edit **hanya baris milikmu sendiri**.
- Selalu `git pull` dulu sebelum membuka Excel.
- Edit Excel **di akhir**, tepat sebelum push, supaya jeda dengan main sependek mungkin.
- Kalau PR-mu konflik di file Excel: ambil versi main (`git checkout --theirs docs/Progress_KostKuy_Kelompok12.xlsx`), isi ulang barismu, lalu commit.

### Kolom Target Hasil (%) per minggu

Kolom ini diisi oleh ketua kelompok setelah review mingguan, bukan oleh masing-masing anggota.
