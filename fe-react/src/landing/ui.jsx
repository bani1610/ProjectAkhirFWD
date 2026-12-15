import { useEffect, useRef, useState } from 'react'

// Muncul sekali saat masuk layar. Tanpa IntersectionObserver (mis. jsdom) langsung tampil.
function useInView() {
  const ref = useRef(null)
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (inView || !ref.current) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    )
    io.observe(ref.current)
    return () => io.disconnect()
  }, [inView])
  return [ref, inView]
}

/** <Reveal delay={120}>…</Reveal>: geser naik + muncul saat di-scroll ke layar. */
export function Reveal({ as: Tag = 'div', delay = 0, className = '', children, ...rest }) {
  const [ref, inView] = useInView()
  return (
    <Tag
      ref={ref}
      className={`reveal ${inView ? 'is-in' : ''} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      {...rest}
    >
      {children}
    </Tag>
  )
}

/** Angka menghitung naik dari 0 saat terlihat; teks non-angka tampil apa adanya. */
export function CountUp({ value, format = (n) => n }) {
  const [ref, inView] = useInView()
  const target = Number(value)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (!inView || !Number.isFinite(target)) return
    // Gerak minimal: langsung ke angka akhir di frame pertama.
    const duration = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 900
    let frame
    const start = performance.now()
    const tick = (now) => {
      const t = duration ? Math.min(1, (now - start) / duration) : 1
      setShown(Math.round(target * (1 - (1 - t) ** 3)))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [inView, target])
  return <span ref={ref}>{Number.isFinite(target) ? format(inView ? shown : 0) : value}</span>
}

export function SectionHeading({ title, text, light = false }) {
  return (
    <Reveal className="max-w-xl">
      <h2 className={`font-sans text-3xl font-bold tracking-tight sm:text-4xl ${light ? 'text-white' : 'text-brand-800'}`}>
        {title}
      </h2>
      {text && <p className={`mt-3 ${light ? 'text-brand-100' : 'text-gray-600'}`}>{text}</p>}
    </Reveal>
  )
}

export function Toggle({ label, options, value, onChange }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-gray-600">{label}</span>
      <div className="flex rounded-full border border-gray-200 bg-white p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`rounded-full px-3 py-3 font-medium transition sm:py-1 ${
              value === o.value ? 'bg-brand-700 text-white' : 'text-gray-600 hover:text-brand-700'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Accordion({ items }) {
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <details key={item.title} className="group rounded-xl border border-gray-200 bg-white transition-colors open:border-brand-100 open:bg-white hover:border-brand-100">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium text-gray-800 [&::-webkit-details-marker]:hidden">
            {item.title}
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700 transition group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="px-5 pb-4 text-sm leading-relaxed text-gray-600">{item.text}</p>
        </details>
      ))}
    </div>
  )
}
