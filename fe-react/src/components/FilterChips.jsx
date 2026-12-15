// Filter status yang langsung terlihat beserta jumlahnya, pengganti dropdown:
// pemilik tidak perlu membuka menu untuk tahu ada berapa tagihan menunggu.
export default function FilterChips({ label, options, value, onChange, className = '' }) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] sm:min-h-9 ${
              active
                ? 'border-[#14532D] bg-[#14532D] font-semibold text-white'
                : 'border-[#D6D1C4] bg-white text-[#112A1C] hover:border-[#14532D]'
            }`}
          >
            {opt.label}
            {opt.count != null && (
              <span className={`tabular-nums ${active ? 'text-white/80' : opt.alert && opt.count > 0 ? 'font-semibold text-[#B42318]' : 'text-[#5F6B63]'}`}>
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
