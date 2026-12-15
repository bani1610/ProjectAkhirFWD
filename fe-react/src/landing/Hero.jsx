import { BedDouble, Home, LogIn, MessageCircle } from 'lucide-react'
import { CountUp } from './ui'
import { IMAGES, NAV, rupiah, waLink } from './content'

export function Logo({ light = false }) {
  return (
    <a href="#" className={`flex min-h-11 items-center gap-2 text-lg font-extrabold ${light ? 'text-white focus-visible:outline-white' : 'text-brand-800'}`}>
      <span className={`grid size-8 place-items-center rounded-lg ${light ? 'bg-white text-brand-800' : 'bg-brand-700 text-white'}`}>
        <Home size={18} />
      </span>
      KostKuy
    </a>
  )
}

export function Navbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-gray-200/70 bg-cream/90 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Logo />
        <ul className="hidden gap-8 text-sm font-medium text-gray-600 md:flex">
          {NAV.map((n) => (
            <li key={n.href}><a href={n.href} className="hover:text-brand-700">{n.label}</a></li>
          ))}
        </ul>
        <div className="flex gap-2">
          <a href="/login" className="flex items-center gap-1.5 rounded-full border border-brand-700 px-4 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
            <LogIn size={16} className="hidden sm:block" /> Masuk
          </a>
          <a href={waLink()} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-full bg-brand-700 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-800">
            <MessageCircle size={16} /> Hubungi
          </a>
        </div>
      </nav>
    </header>
  )
}

export function Hero({ loading, vacantRooms, minPrice, totalRooms }) {
  // Jeda bertahap supaya judul, teks, dan tombol masuk berurutan.
  const step = (i) => ({ animationDelay: `${i * 110}ms` })
  const vacantCount = vacantRooms?.length

  return (
    <>
    {/* Latar krem dengan motif atap rumah (dari logo KostKuy) agar pembuka halaman tidak polos. */}
    <section className="hero-motif relative isolate">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-10 sm:py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
        <div>
          <h1 className="font-sans text-4xl font-bold leading-[1.1] tracking-tight text-brand-800 sm:text-5xl lg:text-[3.25rem]">
            <span className="rise-in block" style={step(0)}>Cari kost?</span>
            {/* Judul tidak boleh bohong: saat semua kamar terisi, ajak tanya kamar berikutnya. */}
            <span className="rise-in block" style={step(1)}>
              {vacantRooms && vacantCount === 0 ? 'Tanya kamar berikutnya.' : 'Ada kamar kosong.'}
            </span>
          </h1>
          <p className="rise-in mt-5 max-w-md text-lg leading-relaxed text-gray-700" style={step(2)}>
            Kamar siap huni di Lenteng Agung, harga sudah termasuk listrik, air, dan WiFi.
          </p>

          {/* Ketersediaan nyata dari API: nomor kamar kosong yang bisa langsung diklik. */}
          <div className="rise-in mt-7 rounded-2xl border border-[#E5E1D8] bg-white p-4 shadow-sm sm:p-5" style={step(4)}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-sm font-semibold text-brand-800">
                {loading
                  ? 'Mengecek kamar kosong…'
                  : vacantCount
                    ? `${vacantCount} dari ${totalRooms} kamar kosong hari ini`
                    : vacantRooms
                      ? 'Semua kamar sedang terisi'
                      : 'Ketersediaan kamar belum bisa dimuat'}
              </p>
              {minPrice && (
                <p className="text-sm text-gray-600">
                  mulai <span className="font-bold text-brand-800">{rupiah(minPrice)}</span>/bulan
                </p>
              )}
            </div>
            {vacantCount > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {vacantRooms.map((r, i) => (
                  <li key={r.id} className="rise-in" style={{ animationDelay: `${520 + i * 60}ms` }}>
                    <a
                      href={`#kamar-${r.number}`}
                      aria-label={`Lihat Kamar ${r.number}${r.room_type?.name ? `, tipe ${r.room_type.name}` : ''}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-100 bg-brand-50 px-3 text-sm font-semibold text-brand-800 transition hover:-translate-y-0.5 hover:border-brand-700 hover:bg-white sm:min-h-9"
                    >
                      {r.number}
                      <span className="text-xs font-medium text-brand-700/80">{r.room_type?.name}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rise-in mt-6 flex flex-wrap gap-3" style={step(5)}>
            <a href="#kamar" className="flex items-center gap-2 rounded-full bg-brand-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-800">
              <BedDouble size={18} /> Pilih kamar
            </a>
            <a href={waLink()} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-full border border-brand-700 bg-white px-5 py-3 text-sm font-semibold text-brand-700 transition hover:bg-brand-50">
              <MessageCircle size={18} /> Tanya pemilik dulu
            </a>
          </div>
        </div>

        {/* Foto gedung + foto kamar bertumpuk di atas blok hijau brand. */}
        <div className="relative mx-auto w-full max-w-md pb-10 pl-6 sm:pl-10">
          <div className="hero-block absolute bottom-0 left-0 right-14 top-16 rounded-[2rem] bg-brand-700" aria-hidden="true" />
          <img
            src={IMAGES.building}
            alt="Tampak depan gedung kost"
            className="photo-in relative aspect-4/5 w-full rounded-3xl object-cover shadow-xl max-sm:aspect-square"
          />
          <figure className="rise-in absolute bottom-0 left-0 w-[46%] rotate-[-4deg] rounded-2xl bg-white p-1.5 shadow-xl transition-transform duration-500 hover:rotate-0" style={step(6)}>
            <img src={IMAGES.bedroom} alt="Contoh kamar AC" className="aspect-square w-full rounded-xl object-cover" />
            <figcaption className="px-1.5 pb-0.5 pt-1.5 text-xs font-semibold text-brand-800">Contoh kamar AC</figcaption>
          </figure>
        </div>
      </div>
    </section>

    <section className="mx-auto max-w-6xl px-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-8 border-y border-[#E5E1D8] py-8 sm:grid-cols-4">
        {[
          [<CountUp key="kampus" value={3} format={(n) => `${n} menit`} />, 'ke Kampus STT NF'],
          ['Rp0', 'tambahan listrik, air, WiFi'],
          [<CountUp key="dp" value={500} format={(n) => `Rp${n}rb`} />, 'DP untuk menahan kamar'],
          ['1·6·12', 'pilihan bulan bayar'],
        ].map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="mt-1 text-sm text-gray-600">{label}</dt>
            <dd className="text-3xl font-extrabold tabular-nums text-brand-800 sm:text-4xl">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
    </>
  )
}
