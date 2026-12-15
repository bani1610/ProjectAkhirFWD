import { Link } from 'react-router-dom'
// Kartu data (mis. kamar, fasilitas) dan kartu angka ringkasan (dashboard).

// Grid responsif: 1 kolom di 360px, 2 kolom di sm, 3 kolom di lg
export function CardGrid({ children }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
}

/**
 * <DataCard title="Kamar A1" subtitle="Lantai 1 · Tipe Standar" badge={<StatusBadge status="Kosong" />}
 *           footer={<button>Detail</button>}>
 *   isi tambahan (opsional)
 * </DataCard>
 */
export default function DataCard({ title, subtitle, badge, children, footer }) {
  return (
    <article className="flex flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:shadow-md">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold text-brand-800">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
        {badge}
      </header>
      {children && <div className="mt-4 text-sm text-gray-700">{children}</div>}
      {footer && <footer className="mt-4 border-t border-gray-100 pt-3">{footer}</footer>}
    </article>
  )
}

// Kartu angka ringkasan: <StatCard label="Tunggakan" value="Rp0" hint="2 tagihan" icon={AlertTriangle} to="/owner/tagihan" />
// valueClass dipakai hanya bila angkanya menandai keadaan nyata (mis. merah saat ada tunggakan).
export function StatCard({ label, value, hint, icon: Icon, to, valueClass = 'text-[#112A1C]' }) {
  const body = (
    <>
      <div className="flex items-center gap-2.5">
        {Icon && (
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#EEF5F0] text-[#14532D] max-sm:hidden">
            <Icon className="size-4" aria-hidden="true" />
          </span>
        )}
        <p className="text-[13px] font-semibold text-[#4B5850]">{label}</p>
      </div>
      <p className={`mt-2 text-lg font-bold tabular-nums sm:mt-3 sm:truncate sm:text-2xl ${valueClass}`}>{value}</p>
      {hint && <p className="mt-1 text-xs leading-relaxed text-[#5F6B63]">{hint}</p>}
    </>
  )
  const cls = 'block rounded-2xl border border-[#E5E1D8] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(17,42,28,0.05)]'
  return to ? (
    <Link
      to={to}
      className={`${cls} transition-colors hover:border-[#A9C9B3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]`}
    >
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}
