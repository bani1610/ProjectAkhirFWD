import { useEffect, useId, useRef } from 'react';

const SIZES = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-2xl', xl: 'max-w-4xl' };

/**
 * Modal dasar halaman pemilik: Esc / klik latar menutup, scroll halaman dikunci,
 * fokus pindah ke modal saat dibuka dan kembali ke pemicu saat ditutup.
 * `dismissible={false}` untuk form yang isinya hilang kalau tertutup tidak sengaja.
 * `error`: pesan galat submit, tampil sebagai role="alert" di dalam dialog.
 */
export default function Modal({ title, subtitle, onClose, footer, children, size = 'md', dismissible = true, headerExtra, bare = false, error }) {
  const titleId = useId();
  const panelRef = useRef(null);
  // Lewat ref supaya efek pasang/lepas (fokus, kunci scroll) hanya jalan sekali.
  const latest = useRef({ onClose, dismissible });
  useEffect(() => {
    latest.current = { onClose, dismissible };
  });

  useEffect(() => {
    const trigger = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();

    const onKey = (e) => {
      if (e.key === 'Escape' && latest.current.dismissible) latest.current.onClose();
      if (e.key !== 'Tab' || !panelRef.current) return;
      // Tab tetap berputar di dalam modal.
      const items = panelRef.current.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      // Fokus di panel, di luar modal, atau di tombol yang baru dinonaktifkan: kembalikan ke dalam.
      const active = document.activeElement;
      if (!panelRef.current.contains(active) || active === panelRef.current || active.disabled) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      // Pemicu bisa hilang setelah aksi sukses (mis. tombol "Periksa bukti"): pindah ke konten utama.
      if (trigger?.isConnected) trigger.focus?.();
      else document.querySelector('main')?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-200 flex items-end sm:items-center justify-center sm:p-6 bg-[#112A1C]/50 animate-[modal-fade_150ms_ease-out]"
      onMouseDown={(e) => dismissible && e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${SIZES[size]} bg-white flex flex-col max-h-[92vh] sm:max-h-[85vh] rounded-t-2xl sm:rounded-2xl shadow-[0_24px_60px_-12px_rgba(11,31,20,0.35)] outline-none animate-[modal-in_180ms_cubic-bezier(0.2,0.8,0.2,1)]`}
      >
        <header className="flex items-start gap-4 px-6 pt-5 pb-4 border-b border-[#ECE8DF]">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-sans text-[19px] leading-snug font-semibold text-[#112A1C] break-words">
              {title}
            </h2>
            {subtitle && <div className="mt-1 text-[13px] text-[#5F6B63]">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-2 -mt-1 w-9 h-9 max-sm:min-h-11 max-sm:min-w-11 shrink-0 grid place-items-center rounded-lg text-[#5F6B63] hover:bg-[#F3F0E8] hover:text-[#112A1C] focus-visible:outline-2 focus-visible:outline-[#1B6B3A] cursor-pointer"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {headerExtra}
        {error && (
          <p role="alert" className="mx-6 mt-4 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
            {error}
          </p>
        )}

        {/* bare: isi mengatur padding & footer sendiri (form lama dengan footer sticky). */}
        <div className={`flex-1 overflow-y-auto ${bare ? 'flex flex-col' : 'px-6 py-5'}`}>{children}</div>

        {footer && (
          <footer className="flex flex-wrap items-center gap-2 px-6 py-3.5 border-t border-[#ECE8DF] bg-[#FBFAF7] sm:rounded-b-2xl">{footer}</footer>
        )}
      </div>
    </div>
  );
}
