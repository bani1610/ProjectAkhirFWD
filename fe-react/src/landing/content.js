// Teks & konfigurasi statis landing page. Data kamar, harga, dan fasilitas diambil dari API.

// Nomor WhatsApp dan alamat diisi dari /kost-info (Pengaturan kost milik pemilik) saat landing dimuat.
// Nilai di sini hanya cadangan bila API belum menjawab.
export const CONTACT = {
  whatsapp: '', // format wa.me: 62812..., tanpa "+"
  whatsappLabel: '',
  hours: 'Survei setiap hari, 09.00–20.00 WIB',
  address: 'Jl. Lenteng Agung Raya No. 20, Srengseng Sawah, Jagakarsa, Jakarta Selatan',
}

/** "0812-3456" atau "+62 812..." menjadi "628123456" untuk wa.me. */
export const toWaNumber = (phone) => String(phone ?? '').replace(/\D/g, '').replace(/^0/, '62')

export function applyKostInfo(info) {
  if (info?.kost_whatsapp) {
    CONTACT.whatsapp = toWaNumber(info.kost_whatsapp)
    CONTACT.whatsappLabel = info.kost_whatsapp
  }
  if (info?.kost_address) CONTACT.address = info.kost_address
}

// Tanpa nomor, wa.me membuka pilihan kontak alih-alih nomor yang salah.
export const waLink = (text = 'Halo, saya tertarik dengan kost KostKuy.') =>
  `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(text)}`

const unsplash = (id, w = 1200) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`

export const IMAGES = {
  building: unsplash('1545324418-cc1a3fa10c00'),
  bedroom: unsplash('1522771739844-6a9f6d5f14af', 800),
  kitchen: unsplash('1556911220-bff31c812dba', 800),
  lounge: unsplash('1555041469-a586c61ea9bc', 1000),
  // Foto kamar dipakai bergiliran karena API belum menyediakan foto per kamar.
  rooms: [
    '1560448204-e02f11c3d0e2',
    '1522771739844-6a9f6d5f14af',
    '1616594039964-ae9021a400a0',
    '1505693416388-ac5ce068fe85',
    '1631049307264-da0ec9d70304',
    '1595526114035-0d45ed16cfbf',
  ].map((id) => unsplash(id, 600)),
}

export const NAV = [
  { href: '#kamar', label: 'Kamar' },
  { href: '#fasilitas', label: 'Fasilitas' },
  { href: '#harga', label: 'Harga' },
  { href: '#lokasi', label: 'Lokasi' },
  { href: '#faq', label: 'FAQ' },
]

// Deskripsi fasilitas bersama, dicocokkan dengan nama fasilitas dari API.
export const FACILITY_INFO = {
  WiFi: 'Internet cepat untuk kuliah dan kerja.',
  Dapur: 'Kompor, kulkas, dan alat masak.',
  'Parkir motor': 'Area parkir beratap dan berpagar.',
  'Mesin cuci': 'Bisa dipakai bergantian oleh penghuni.',
  'Ruang jemur': 'Jemuran di lantai atas, kena matahari.',
}

export const APP_FEATURES = [
  { icon: 'Receipt', title: 'Tagihan otomatis', text: 'Tagihan sewa dibuat tiap periode, lengkap dengan tanggal jatuh tempo.' },
  { icon: 'Upload', title: 'Bayar online atau transfer', text: 'Bayar langsung di aplikasi, atau transfer lalu unggah bukti transfer untuk dikonfirmasi pemilik.' },
  { icon: 'Wrench', title: 'Lapor keluhan', text: 'Kerusakan dilaporkan dengan foto dan statusnya bisa dipantau.' },
  { icon: 'BellRing', title: 'Pengingat', text: 'Notifikasi sebelum jatuh tempo, jadi tidak lupa bayar.' },
]

export const STEPS = [
  { title: 'Pilih kamar', text: 'Lihat kamar kosong di halaman ini, lalu tanya detail kamar dan aturan sewa ke pemilik lewat WhatsApp.' },
  { title: 'Bayar DP Rp500.000', text: 'Isi data, lalu bayar DP secara online. Kamar ditahan untukmu.' },
  { title: 'Akun dibuatkan', text: 'Pemilik menghubungimu dan membuatkan akun KostKuy saat kamu masuk.' },
  { title: 'Masuk dan lunasi', text: 'Masuk ke aplikasi, ganti kata sandi, lalu bayar sisa tagihan pertama.' },
]

export const RULES = [
  { title: 'Jam bertamu', text: 'Jam malam pukul 23.00 WIB. Tamu wajib lapor ke pemilik, dan tamu lawan jenis dilarang masuk kamar.' },
  { title: 'Kebersihan', text: 'Jaga kebersihan kamar, dapur, dan kamar mandi bersama setelah dipakai. Dilarang merokok di dalam kamar.' },
  { title: 'Keamanan & ketenangan', text: 'Hormati penghuni lain dan jaga ketenangan, terutama di malam hari. Kerusakan fasilitas segera dilaporkan lewat menu Keluhan.' },
  { title: 'Listrik & peralatan', text: 'Matikan AC, lampu, dan peralatan listrik saat meninggalkan kamar.' },
]

export const FAQS = [
  { q: 'Bisa bayar per berapa bulan?', a: 'Bisa per 1, 6, atau 12 bulan. Makin lama periodenya, makin hemat.' },
  { q: 'Bagaimana cara bayarnya?', a: 'Bayar online lewat aplikasi KostKuy, atau transfer ke rekening pemilik lalu unggah bukti transfernya. Transfer manual dikonfirmasi pemilik.' },
  { q: 'Apakah ada deposit?', a: 'Tidak ada deposit terpisah. Saat reservasi kamu membayar DP Rp500.000, yang langsung mengurangi tagihan sewa pertama.' },
  { q: 'Listrik dan air bayar terpisah?', a: 'Tidak. Harga sewa sudah termasuk listrik, air, dan WiFi.' },
  { q: 'Kalau telat bayar kena denda?', a: 'Tidak ada denda keterlambatan, tapi pembayaran tetap wajib dilakukan paling lambat pada tanggal jatuh tempo.' },
  { q: 'Bisa pesan kamar lewat situs ini?', a: 'Bisa. Tanyakan dulu detail kamar dan aturan sewa ke pemilik lewat WhatsApp. Setelah cocok, pilih kamar kosong, isi data, lalu bayar DP Rp500.000 secara online. Kamar ditahan sebentar sampai DP dibayar; batas waktunya tampil saat kamu memesan. DP hangus jika reservasi dibatalkan.' },
]

export const NEARBY = [
  { place: 'Kampus STT Terpadu Nurul Fikri', time: '3 menit' },
  { place: 'Stasiun Lenteng Agung', time: '7 menit' },
  { place: 'Minimarket & laundry', time: '1 menit' },
  { place: 'Warung makan & kafe', time: '2 menit' },
]

export const rupiah = (value) => 'Rp' + Number(value).toLocaleString('id-ID')

// Persentase hemat dibanding bayar bulanan selama periode yang sama.
export const savingPercent = (monthly, price, months) =>
  Math.round((1 - Number(price) / (Number(monthly) * months)) * 100)
