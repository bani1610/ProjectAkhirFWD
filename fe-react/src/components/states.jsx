import { Inbox } from 'lucide-react'

export function EmptyState({ title = 'Belum ada data', text, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-brand-50 text-brand-700">
        <Inbox className="size-6" aria-hidden="true" />
      </span>
      <p className="mt-4 font-semibold text-gray-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-gray-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ message = 'Gagal memuat data. Coba muat ulang halaman.' }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {message}
    </div>
  )
}

export function LoadingState({ rows = 4, label = 'Memuat data…' }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3" aria-hidden="true">
          <div className="skeleton size-10 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-2/5 rounded" />
            <div className="skeleton h-3 w-4/5 rounded" />
          </div>
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}

/** Kerangka dasbor: empat kartu angka lalu dua panel daftar. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-[#E5E1D8] bg-white p-4">
            <div className="skeleton h-3 w-1/2 rounded" />
            <div className="skeleton mt-3 h-7 w-2/3 rounded" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-xl border border-[#E5E1D8] bg-white p-4 sm:p-5">
            <LoadingState rows={3} label="Memuat ringkasan…" />
          </div>
        ))}
      </div>
    </div>
  )
}
