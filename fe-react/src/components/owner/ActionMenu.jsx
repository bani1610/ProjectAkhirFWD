import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Menu aksi "⋯" per baris. items: [{ label, onSelect, danger?, hidden? }].
 * Posisi `fixed` dihitung dari tombol supaya tidak terpotong wrapper tabel overflow-x-auto.
 */
export default function ActionMenu({ items, label = 'Aksi lainnya' }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const visible = items.filter((i) => !i.hidden);

  useLayoutEffect(() => {
    if (!open) return;
    const r = btnRef.current.getBoundingClientRect();
    const menuH = visible.length * (window.innerWidth < 640 ? 44 : 40) + 12;
    const below = window.innerHeight - r.bottom > menuH + 8;
    setPos({ top: below ? r.bottom + 6 : r.top - menuH - 6, right: window.innerWidth - r.right });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector('[role="menuitem"]')?.focus();
    const close = (e) => {
      if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      const els = [...(menuRef.current?.querySelectorAll('[role="menuitem"]') || [])];
      const i = els.indexOf(document.activeElement);
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        els[(i + 1) % els.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        els[(i - 1 + els.length) % els.length]?.focus();
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open]);

  if (!visible.length) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className={`w-9 h-9 max-sm:min-h-11 max-sm:min-w-11 grid place-items-center rounded-lg text-[#5F6B63] hover:bg-[#F3F0E8] hover:text-[#112A1C] focus-visible:outline-2 focus-visible:outline-[#1B6B3A] cursor-pointer ${
          open ? 'bg-[#F3F0E8] text-[#112A1C]' : ''
        }`}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
          <circle cx="3" cy="8" r="1.5" />
          <circle cx="8" cy="8" r="1.5" />
          <circle cx="13" cy="8" r="1.5" />
        </svg>
      </button>
      {open && pos && (
        <div
          ref={menuRef}
          role="menu"
          style={{ top: pos.top, right: pos.right }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-150 w-max min-w-44 py-1.5 bg-white rounded-xl border border-[#ECE8DF] shadow-[0_12px_32px_-8px_rgba(11,31,20,0.25)] animate-[modal-fade_120ms_ease-out]"
        >
          {visible.map((item, idx) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`w-full text-left px-3.5 h-10 max-sm:min-h-11 text-[13.5px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1B6B3A] cursor-pointer ${
                item.danger
                  ? 'text-[#B42318] hover:bg-[#FEF3F2] focus:bg-[#FEF3F2]'
                  : 'text-[#112A1C] hover:bg-[#F6F4EE] focus:bg-[#F6F4EE]'
              } ${item.danger && idx > 0 ? 'border-t border-[#F0EDE5] mt-1 pt-1' : ''}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
