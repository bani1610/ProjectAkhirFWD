# DESIGN.md: KostKuy

## Satu kalimat

KostKuy terasa seperti **buku nota ibu kost yang dirawat rapi**: kertas krem, tinta hijau tua, nomor pintu di plat, dan stempel LUNAS yang memang berarti lunas.

Bukan dasbor startup. Orang membuka aplikasi ini untuk satu hal: tahu berapa yang harus dibayar, kapan, dan sudah beres atau belum.

## Dari mana ciri ini datang

Semua dari benda nyata di kost, jadi tidak bisa tertukar dengan produk lain:

| Benda di kost | Jadi apa di layar |
|---|---|
| **Plat nomor pintu** | Nomor kamar selalu tampil sebagai plat: kotak bergaris, angka tebal (800), tidak pernah teks biasa. Dipakai di mana pun kamar disebut: kartu kamar, tagihan, daftar penyewa, modal reservasi. |
| **Nota / kwitansi** | Tagihan dan DP ditampilkan sebagai nota: baris rincian dengan titik penuntun (`Sewa Januari ........ Rp900.000`), garis total di bawah, tepi atas-bawah putus-putus seperti sobekan buku nota. Bukan tabel, bukan kartu angka. |
| **Stempel LUNAS** | Satu-satunya "dekorasi": cap miring sedikit, hijau tua, muncul hanya di nota yang benar-benar lunas. Karena jarang, ia terbaca. Tidak ada stempel untuk status lain. |
| **Kertas dan tinta** | Latar krem `#F8F6F1` seperti kertas nota, teks tinta hijau tua `#112A1C` (bukan hitam, bukan abu). Bidang putih murni hanya untuk isian yang sedang ditulis. |

Kalau satu layar tidak punya satu pun dari empat benda ini, tanyakan dulu kenapa layar itu perlu ada.

## Suara

Seperti ibu kost yang baik: hangat, langsung, tidak berbelit.

- "Bayar sebelum tanggal 5 ya." bukan "Mohon lakukan pembayaran sebelum jatuh tempo."
- "Nomor ini jadi login akunmu. Salah nomor, akun tidak bisa dibuat." bukan "Pastikan data yang Anda masukkan benar."
- Sapaan "kamu". Kalimat pendek. Angka selalu lengkap: `Rp500.000`, `5 Januari`.
- Tombol menyebut yang terjadi: "Bayar DP Rp500.000", "Kirim konfirmasi lewat WhatsApp".
- Tidak ada em dash, kata pemasaran, atau emoji hiasan.

## Warna

Hijau tinta, krem kertas, satu aksen. Hanya itu.

- **Tinta:** `brand-900` `#0B331C` (judul, garis), `#112A1C` (isi), `#4B5850` (sekunder).
- **Hijau kost:** `brand-700` `#1B6B3A` untuk tombol dan tautan; `brand-800` `#14532D` hover dan stempel.
- **Kertas:** `cream` `#F8F6F1`; garis nota `#E4E0D5` / `#CFC9BC`; hijau muda `brand-50` `#EEF6F0` untuk bidang header portal (ciri yang sudah ada, pertahankan).
- **Aksen kuning** `#F5A623`: dipakai untuk satu hal saja, penanda tagihan yang perlu perhatian (mendekati jatuh tempo). Tidak untuk dekorasi, tidak untuk teks kecil.
- **Merah** `#B42318` hanya untuk lewat jatuh tempo dan error. Selalu dengan kata, bukan warna saja.

## Bentuk

- Sudut kecil (`rounded-md`), garis tipis, hampir tanpa bayangan. Yang terangkat hanya dialog.
- Nota berbentuk persegi panjang dengan tepi putus-putus, bukan kartu bulat.
- Plat nomor: sudut hampir siku, garis 2px tinta, angka 800.
- Tanpa blur, glow, gradien, pola grid, atau ilustrasi stok.

## Huruf

Montserrat (sudah dipakai). Kekuatan karakternya ada di **berat**: angka uang dan nomor kamar 800, label 600, isi 400-500. Angka selalu `tabular-nums` agar titik penuntun dan kolom rupiah sejajar. Judul huruf biasa, tanpa kapital lebar.

## Gerak

Hampir diam. Stempel LUNAS boleh "jatuh" sekali saat tagihan baru lunas, lalu diam. Selebihnya hanya hover dan buka-tutup dialog.

## Aturan yang tidak ditawar

- HP dulu: tanpa overflow, target sentuh 44px, dialog muat tanpa scroll di layar ≥ 600px.
- Keyboard penuh, fokus terlihat (outline hijau 2px global), Escape menutup dialog.
- Kontras WCAG AA. Cek warna baru sebelum dipakai.
- Tidak ada angka, testimoni, atau klaim karangan. Belum ada data: kosongkan atau tulis `[DATA ASLI]`.
- Setiap data punya keadaan kosong, memuat, dan galat yang menyebut sebab dan langkah berikutnya.
- Kontrol yang tidak berfungsi tidak ditampilkan.

## Yang BUKAN KostKuy

Sidebar + empat kartu statistik + grafik. Badge "Beta/Baru". Gradien. Kartu fitur berjajar dengan ikon bulat. "Cara kerja 3 langkah" bernomor bulat. Logo "dipercaya oleh". Semua itu bisa ditempel di produk mana pun; KostKuy punya buku nota.

## Belum diputuskan (butuh Anda)

- Logo dan foto kamar asli. Sampai ada: teks "KostKuy" dan placeholder berlabel.
- Apakah plat nomor pintu mengikuti gaya kost yang sebenarnya (plat enamel, stiker, cat)? Kalau ada fotonya, bentuknya saya sesuaikan.
- Tanggal jatuh tempo "tanggal 5" di contoh suara hanyalah ilustrasi; pakai aturan tagihan asli.
