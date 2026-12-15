import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { logout, getCurrentUser } from '../../services/auth';
import { getNotificationPath } from '../../lib/notificationNavigation';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';

export default function TenantNavbar({ occupancy, notifications = [], onMarkAllRead, onMarkRead }) {
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);
  const bellRef = useRef(null);
  const user = getCurrentUser();
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  useEffect(() => {
    if (!notifOpen) return undefined;

    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      setNotifOpen(false);
      // Panel hilang bersama fokus di dalamnya; kembalikan ke lonceng.
      bellRef.current?.focus();
    };
    const onClick = (event) => {
      if (!notifRef.current?.contains(event.target)) setNotifOpen(false);
    };

    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [notifOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F8F6F1]/90 backdrop-blur-md border-b border-[#E5E1D8]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand */}
        <NavLink to="/penghuni/dashboard" className={`inline-flex shrink-0 items-center gap-2.5 rounded-md group ${focusRing}`}>
          <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#1B6B3A] to-[#0B331C] text-white flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </span>
          <div>
            <span className="font-sans text-xl font-bold tracking-tight text-[#112A1C] block leading-none">
              KostKuy
            </span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#1B6B3A]">
              Portal penyewa
            </span>
          </div>
        </NavLink>

        {/* Desktop Nav Pills: hanya di md ke atas */}
        <nav aria-label="Menu utama" className="hidden md:flex items-center gap-1 rounded-full bg-[#F1EDE3] p-1 border border-[#E5E1D8]">
          {[
            { to: '/penghuni/dashboard', label: 'Ringkasan' },
            { to: '/penghuni/kamar', label: 'Kamar saya' },
            { to: '/penghuni/tagihan', label: 'Tagihan' },
            { to: '/penghuni/keluhan', label: 'Keluhan' },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-bold transition-all lg:px-4 ${focusRing} ${
                  isActive ? 'bg-[#14532D] text-white shadow-sm' : 'text-[#4B5850] hover:text-[#112A1C]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5 relative" ref={notifRef}>
          {/* Notification Bell */}
          <button
            ref={bellRef}
            type="button"
            onClick={() => setNotifOpen(!notifOpen)}
            className={`relative h-11 w-11 shrink-0 rounded-full bg-white border border-[#E5E1D8] hover:border-[#1B6B3A] flex items-center justify-center text-[#112A1C] transition cursor-pointer ${focusRing}`}
            aria-label={unreadCount > 0 ? `Notifikasi, ${unreadCount} belum dibaca` : 'Notifikasi'}
            aria-expanded={notifOpen}
            title="Notifikasi"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-[#B42318] text-white text-[10px] font-bold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Notification Dropdown */}
          {notifOpen && (
            <div className="absolute right-0 top-13 w-[min(20rem,calc(100vw-2rem))] sm:w-96 rounded-2xl bg-white border border-[#E5E1D8] shadow-xl p-4 z-50">
              <div className="flex items-center justify-between pb-2.5 border-b border-[#E5E1D8]">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#112A1C]">
                  Notifikasi ({unreadCount} baru)
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className={`-my-2 min-h-11 text-xs font-bold text-[#1B6B3A] underline-offset-4 hover:underline cursor-pointer ${focusRing}`}
                  >
                    Tandai semua dibaca
                  </button>
                )}
              </div>
              <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#F1EDE3] mt-1">
                {notifications.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[#4B5850]">Belum ada notifikasi.</p>
                ) : (
                  notifications.map((n) => (
                    <button
                      type="button"
                      key={n.id}
                      onClick={() => {
                        onMarkRead?.(n.id);
                        navigate(getNotificationPath(n.type, 'tenant', n));
                        setNotifOpen(false);
                      }}
                      className={`block w-full cursor-pointer text-left py-2.5 px-2 rounded-lg text-sm break-words transition hover:bg-[#F1EDE3] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1B6B3A] ${!n.read_at ? 'bg-[#E5F1EA]/50' : ''}`}
                    >
                      <div className="font-bold text-[#112A1C]">
                        {!n.read_at && <span className="sr-only">Belum dibaca: </span>}
                        {n.title}
                      </div>
                      <p className="text-[#4B5850] mt-0.5 leading-relaxed">{n.body}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Profile Link — sembunyikan di mobile agar tidak penuh */}
          <NavLink
            to="/penghuni/profil"
            aria-label={`Profil ${user?.name || 'penyewa'}`}
            title={user?.name || undefined}
            className={`hidden sm:inline-flex shrink-0 items-center gap-2 rounded-full bg-white border border-[#E5E1D8] hover:border-[#1B6B3A] p-1.5 lg:pr-3 transition ${focusRing}`}
          >
            <span className="h-7 w-7 rounded-full bg-[#14532D] text-white text-xs font-bold flex items-center justify-center">
              {(user?.name || 'P')[0]}
            </span>
            <span className="hidden lg:inline text-xs font-bold text-[#112A1C] max-w-27.5 truncate">
              {user?.name || 'Penyewa'}
            </span>
            {occupancy?.room?.number && (
              <span className="hidden lg:inline rounded-full bg-[#E5F1EA] text-[#14532D] px-2 py-0.5 tabular-nums text-[11px] font-bold">
                #{occupancy.room.number}
              </span>
            )}
          </NavLink>

          {/* Logout Button — hanya di desktop */}
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar"
            aria-label="Keluar"
            className={`hidden md:inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-white border border-[#E5E1D8] px-3.5 hover:bg-[#FDF1F0] hover:text-[#B42318] hover:border-[#F1C4BF] justify-center text-[#4B5850] transition cursor-pointer ${focusRing}`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span className="hidden lg:inline text-xs font-semibold">Keluar</span>
          </button>
        </div>
      </div>
    </header>
  );
}