import { BellRing, Bike, Check, CookingPot, ExternalLink, MapPin, MessageCircle, Receipt, Shirt, Upload, WashingMachine, Wifi, Wrench } from 'lucide-react'
import { APP_FEATURES, CONTACT, FACILITY_INFO, FAQS, IMAGES, NAV, NEARBY, RULES, STEPS, waLink } from './content'
import { Logo } from './Hero'
import { Accordion, Reveal, SectionHeading } from './ui'
import { LoadingState } from '../components/states'

const FACILITY_ICONS = { WiFi: Wifi, Dapur: CookingPot, 'Parkir motor': Bike, 'Mesin cuci': WashingMachine, 'Ruang jemur': Shirt }
const FEATURE_ICONS = { Receipt, Upload, Wrench, BellRing }

export function SharedFacilities({ loading, facilities }) {
  return (
    <section id="fasilitas" className="mx-auto max-w-6xl px-4 py-20">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-start">
        <SectionHeading
          title="Semua yang kamu butuhkan sehari-hari"
          text="Dipakai bersama penghuni lain, dirawat pemilik, dan kerusakannya bisa dilaporkan lewat aplikasi."
        />
        <div>
          {loading && <LoadingState rows={2} />}
          {/* Daftar, bukan kartu: fasilitasnya setara dan cukup dibaca sekilas. */}
          <ul className="divide-y divide-[#E5E1D8] border-y border-[#E5E1D8]">
            {facilities?.map((f, i) => {
              const Icon = FACILITY_ICONS[f.name] ?? Check
              return (
                <Reveal as="li" key={f.id} delay={i * 70} className="flex items-start gap-4 py-4">
                  <Icon size={22} className="mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />
                  <div>
                    <h3 className="font-bold text-brand-800">{f.name}</h3>
                    {FACILITY_INFO[f.name] && <p className="mt-0.5 text-sm text-gray-600">{FACILITY_INFO[f.name]}</p>}
                  </div>
                </Reveal>
              )
            })}
          </ul>
        </div>
      </div>
    </section>
  )
}

const GALLERY = [
  { src: IMAGES.building, label: 'Tampak depan' },
  { src: IMAGES.bedroom, label: 'Kamar AC' },
  { src: IMAGES.kitchen, label: 'Dapur bersama' },
  { src: IMAGES.lounge, label: 'Ruang santai' },
]

export function Gallery() {
  return (
    <section className="py-20">
      <div className="mx-auto max-w-6xl px-4">
        <SectionHeading title="Intip suasana kost" text="Geser untuk melihat foto lainnya." />
      </div>
      {/* Pita foto yang bisa digeser (scroll-snap), di HP tidak menumpuk jadi daftar panjang. */}
      <ul className="mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden scroll-px-4 px-4 pb-4 [scrollbar-width:thin] lg:px-[max(1rem,calc((100vw_-_72rem)/2_+_1rem))] lg:scroll-px-[max(1rem,calc((100vw_-_72rem)/2_+_1rem))]">
        {GALLERY.map((g, i) => (
          <Reveal as="li" key={g.label} delay={i * 90} className="w-[78%] shrink-0 snap-start sm:w-[46%] lg:w-[34%]">
            <figure className="group relative overflow-hidden rounded-2xl">
              <img src={g.src} alt={g.label} loading="lazy" className="aspect-4/5 w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105" />
              <figcaption className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-800">{g.label}</figcaption>
            </figure>
          </Reveal>
        ))}
      </ul>
    </section>
  )
}

export function AppFeatures() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20">
      <div className="grid gap-10 rounded-3xl bg-brand-800 p-8 sm:p-12 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
        <SectionHeading
          light
          title="Urusan kost jadi gampang dengan aplikasi KostKuy"
          text="Tidak perlu lagi catatan di buku atau chat yang tenggelam."
        />
        <ul className="divide-y divide-white/10">
          {APP_FEATURES.map((f, i) => {
            const Icon = FEATURE_ICONS[f.icon]
            return (
              <Reveal as="li" key={f.title} delay={i * 90} className="flex gap-4 py-5 first:pt-0 last:pb-0">
                <Icon size={22} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <h3 className="font-bold text-white">{f.title}</h3>
                  <p className="mt-1 text-sm text-brand-100">{f.text}</p>
                </div>
              </Reveal>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

export function Steps() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20">
      <SectionHeading title="Empat langkah sampai kamu pegang kunci" />
      {/* Garis alur tergambar saat terlihat; di HP langkah tersusun vertikal dengan garis di kiri. */}
      <Reveal as="ol" className="relative mt-12 grid gap-8 lg:grid-cols-4 lg:gap-6">
        <span className="step-line absolute left-0 right-0 top-4 hidden h-0.5 bg-brand-100 lg:block" aria-hidden="true" />
        <span className="absolute bottom-4 left-4 top-4 w-0.5 bg-brand-100 lg:hidden" aria-hidden="true" />
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative flex gap-4 lg:block">
            <span className="relative z-10 grid size-9 shrink-0 place-items-center rounded-full bg-brand-700 text-sm font-bold text-white ring-4 ring-cream">
              {i + 1}
            </span>
            <div className="lg:mt-5">
              <h3 className="font-bold text-brand-800">{s.title}</h3>
              <p className="mt-1 text-sm text-gray-600">{s.text}</p>
            </div>
          </li>
        ))}
      </Reveal>
    </section>
  )
}

export function RulesFaq() {
  return (
    <section className="mx-auto grid max-w-6xl gap-12 px-4 py-20 lg:grid-cols-2">
      <div>
        <SectionHeading title="Biar semua penghuni nyaman" />
        <div className="mt-8"><Accordion items={RULES} /></div>
      </div>
      <div id="faq">
        <SectionHeading title="Pertanyaan yang sering muncul" />
        <div className="mt-8"><Accordion items={FAQS.map((f) => ({ title: f.q, text: f.a }))} /></div>
      </div>
    </section>
  )
}

export function Location() {
  const mapQuery = encodeURIComponent(CONTACT.address)
  return (
    <section id="lokasi" className="mx-auto grid max-w-6xl gap-6 px-4 py-20 lg:grid-cols-2">
      <Reveal className="rounded-2xl border border-gray-200 bg-[#f6f1e7] p-7">
        <SectionHeading title="Strategis, dekat kampus" />
        <p className="mt-4 flex items-start gap-2 text-sm text-gray-600">
          <MapPin size={18} className="mt-0.5 shrink-0 text-brand-700" /> {CONTACT.address}
        </p>
        <dl className="mt-6">
          {NEARBY.map((n) => (
            <div key={n.place} className="flex justify-between border-t border-gray-200 py-3 text-sm">
              <dt className="text-gray-600">{n.place}</dt>
              <dd className="font-semibold text-brand-800">{n.time}</dd>
            </div>
          ))}
        </dl>
        {/* Di luar peta: kartu info bawaan Google Maps menempati pojok kiri atas iframe. */}
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-brand-700 px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
        >
          Buka di Google Maps <ExternalLink size={14} />
        </a>
      </Reveal>
      <div className="relative min-h-80 overflow-hidden rounded-2xl bg-gray-200">
        <iframe
          title="Peta lokasi KostKuy"
          src={`https://maps.google.com/maps?q=${mapQuery}&z=16&output=embed`}
          className="absolute inset-0 size-full border-0"
          loading="lazy"
        />
      </div>
    </section>
  )
}

export function Cta({ vacantCount }) {
  return (
    <section className="px-4 py-12">
      <Reveal className="relative mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 overflow-hidden rounded-3xl bg-brand-700 p-8 sm:flex-row sm:items-center sm:p-12">
        <div>
          <h2 className="font-sans text-2xl font-bold text-white sm:text-3xl">
            {vacantCount ? `Masih ada ${vacantCount} kamar kosong.` : 'Tertarik ngekos di sini?'}
            <br />
            Amankan sebelum terisi.
          </h2>
          <p className="mt-2 text-sm text-brand-100">{CONTACT.hours}.</p>
        </div>
        <a href={waLink()} target="_blank" rel="noreferrer" className="relative flex shrink-0 items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-bold text-brand-900 hover:brightness-95 focus-visible:outline-white">
          <MessageCircle size={18} /> Chat pemilik di WhatsApp
        </a>
      </Reveal>
    </section>
  )
}

// Di HP tautan berjajar ke samping (bukan satu per baris) dengan tinggi tap 44px; mulai sm jadi kolom.
const FOOTER_LINK = 'inline-flex min-h-11 items-center hover:text-white sm:min-h-0 focus-visible:outline-white'

export function Footer() {
  return (
    <footer className="mt-8 bg-brand-900 text-sm text-brand-100">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-[1.4fr_1fr_1fr] sm:gap-10 sm:py-14">
        <div>
          <Logo light />
          <p className="mt-3 max-w-xs sm:mt-4">{CONTACT.address}</p>
        </div>
        <div>
          <h3 className="font-semibold text-white">Jelajahi</h3>
          <ul className="mt-2 flex flex-wrap gap-x-5 sm:mt-3 sm:block sm:space-y-2">
            {NAV.map((n) => <li key={n.href}><a href={n.href} className={FOOTER_LINK}>{n.label}</a></li>)}
          </ul>
        </div>
        <div>
          <h3 className="font-semibold text-white">Kontak</h3>
          <p className="mt-1 text-xs text-brand-100/80 sm:mt-2">{CONTACT.hours}</p>
          <ul className="mt-1 flex flex-wrap gap-x-5 sm:mt-3 sm:block sm:space-y-2">
            <li><a href={waLink()} target="_blank" rel="noreferrer" className={FOOTER_LINK}>WhatsApp {CONTACT.whatsappLabel}</a></li>
            {/* Satu tautan saja: tagihan dan keluhan sama-sama ada di balik login. */}
            <li><a href="/login" className={FOOTER_LINK}>Masuk aplikasi</a></li>
          </ul>
        </div>
      </div>
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 border-t border-white/10 px-4 py-6 text-xs">
        <p>© {new Date().getFullYear()} KostKuy. Proyek Akhir FWD, Kelompok 14.</p>
        <p>Foto: Unsplash</p>
      </div>
    </footer>
  )
}
