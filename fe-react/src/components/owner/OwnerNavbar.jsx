import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { logout, getCurrentUser } from '../../services/auth';
import { getNotificationPath } from '../../lib/notificationNavigation';

const OWNER_NAV_ITEMS = [
  { to: '/owner/dashboard', label: 'Ringkasan' },
  { to: '/owner/kamar', label: 'Kamar & Tarif' },
  { to: '/owner/fasilitas', label: 'Fasilitas' },
  { to: '/owner/penghuni', label: 'Penyewa' },
  { to: '/owner/tagihan', label: 'Tagihan', badgeKey: 'unpaidBills', badgeColor: 'bg-[#F59E0B]' },
  { to: '/owner/keluhan', label: 'Keluhan', badgeKey: 'openComplaints', badgeColor: 'bg-[#DC2626]' },
  { to: '/owner/laporan', label: 'Laporan' },
  { to: '/owner/pengaturan', label: 'Pengaturan' },
];

export default function OwnerNavbar({
  notifications = [],
  onMarkAllRead,
  onMarkRead,
  badges = { unpaidBills: 0, openComplaints: 0 },
}) {
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const notifRef = useRef(null);
  const user = getCurrentUser();
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  useEffect(() => {
    if (!notifOpen) return undefined;

    const onKey = (event) => {
      if (event.key === 'Escape') setNotifOpen(false);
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

  const toggleNotif = () => {
    setNotifOpen((prev) => !prev);
    setMobileMenuOpen(false);
  };

  const toggleMobileMenu = () => {
    setMobileMenuOpen((prev) => !prev);
    setNotifOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F8F6F1]/90 backdrop-blur-md border-b border-[#E5E1D8]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 relative">
        {/* Brand */}
        <NavLink to="/owner/dashboard" className="inline-flex items-center gap-2.5 group shrink-0">
          <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#1B6B3A] to-[#0B331C] text-white flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </span>
          <div className="flex items-center gap-2">
            <div>
              <span className="font-['Fraunces',Georgia,serif] text-xl font-bold tracking-tight text-[#112A1C] block leading-none">
                KostKuy
              </span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#1B6B3A]">
                Portal Owner
              </span>
            </div>
          </div>
        </NavLink>

        {/* Desktop Nav Pills: tampil di lg ke atas agar tidak tersembunyi di layar 1280-1440 px. */}
        <nav className="hidden lg:flex items-center gap-0.5 rounded-full bg-[#F1EDE3] p-1 border border-[#E5E1D8]">
          {OWNER_NAV_ITEMS.map((item) => {
            const count = item.badgeKey ? badges?.[item.badgeKey] || 0 : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-all inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? 'bg-[#14532D] text-white shadow-sm'
                      : 'text-[#4B5850] hover:text-[#112A1C]'
                  }`
                }
              >
                <span>{item.label}</span>
                {count > 0 && (
                  <span
                    className={`h-4 min-w-4 px-1 rounded-full ${item.badgeColor} text-white text-[10px] font-bold flex items-center justify-center`}
                  >
                    {count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Notification Bell */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={toggleNotif}
              className="relative h-10 w-10 rounded-full bg-white border border-[#E5E1D8] hover:border-[#1B6B3A] flex items-center justify-center text-[#112A1C] transition cursor-pointer"
              aria-label="Notifikasi"
              title="Notifikasi"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown */}
            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 rounded-2xl bg-white border border-[#E5E1D8] shadow-xl p-4 z-50">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#E5E1D8]">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#112A1C]">
                    Notifikasi ({unreadCount} baru)
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="text-[11px] font-bold text-[#1B6B3A] hover:underline cursor-pointer"
                    >
                      Tandai dibaca
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#F1EDE3] mt-1">
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#7A867E]">Belum ada notifikasi.</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        type="button"
                        key={n.id}
                        onClick={() => {
                          onMarkRead?.(n.id);
                          navigate(getNotificationPath(n.type, 'owner', n));
                          setNotifOpen(false);
                        }}
                        className={`block w-full text-left py-2.5 px-2 rounded-lg text-xs transition hover:bg-[#F1EDE3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1B6B3A] ${!n.read_at ? 'bg-[#E5F1EA]/50' : ''}`}
                      >
                        <div className="font-bold text-[#112A1C]">{n.title}</div>
                        <p className="text-[#4B5850] mt-0.5 leading-relaxed">{n.body}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Owner Badge / Profile Shortcut — desktop */}
          <NavLink
            to="/owner/pengaturan"
            className="hidden md:inline-flex items-center gap-2 rounded-full bg-white border border-[#E5E1D8] hover:border-[#1B6B3A] pl-1.5 pr-3 py-1 transition"
          >
            <span className="h-7 w-7 rounded-full bg-[#14532D] text-white text-xs font-bold flex items-center justify-center">
              {(user?.name || 'O')[0]}
            </span>
            <span className="text-xs font-bold text-[#112A1C] max-w-25 truncate">
              {user?.name || 'Owner'}
            </span>
          </NavLink>

          {/* Logout Button — desktop */}
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar"
            aria-label="Keluar"
            className="hidden lg:inline-flex h-9 items-center gap-1.5 rounded-full bg-white border border-[#E5E1D8] px-3 hover:bg-[#FEE2E2] hover:text-[#B91C1C] hover:border-[#FCA5A5] justify-center text-[#4B5850] transition cursor-pointer"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span className="text-xs font-semibold">Keluar</span>
          </button>

          {/* Hamburger Button — HANYA tampil saat nav desktop disembunyikan (lg:hidden) */}
          <button
            type="button"
            onClick={toggleMobileMenu}
            aria-label="Toggle Menu Navigasi"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden h-10 w-10 rounded-xl bg-white border border-[#112A1C] flex items-center justify-center text-[#112A1C] hover:bg-[#F1EDE3] transition cursor-pointer"
          >
            {mobileMenuOpen ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Dropdown Menu Mobile/Tablet — HANYA muncul jika mobileMenuOpen && di bawah xl */}
      {mobileMenuOpen && (
        <div className="lg:hidden px-4 sm:px-6 pb-4 pt-2">
          <nav className="rounded-2xl bg-white border border-[#E5E1D8] shadow-xl p-2 flex flex-col gap-1">
            {OWNER_NAV_ITEMS.map((item) => {
              const count = item.badgeKey ? badges?.[item.badgeKey] || 0 : 0;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `w-full px-4 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-between ${
                      isActive
                        ? 'bg-[#14532D] text-white shadow-sm'
                        : 'text-[#4B5850] hover:bg-[#F1EDE3] hover:text-[#112A1C]'
                    }`
                  }
                >
                  <span>{item.label}</span>
                  {count > 0 && (
                    <span
                      className={`h-5 min-w-5 px-1.5 rounded-full ${item.badgeColor} text-white text-[11px] font-bold flex items-center justify-center`}
                    >
                      {count}
                    </span>
                  )}
                </NavLink>
              );
            })}

            <div className="my-1 border-t border-[#E5E1D8]" />

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleLogout();
              }}
              className="w-full px-4 py-2.5 rounded-xl text-sm font-bold text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-between transition cursor-pointer"
            >
              <span>Keluar</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}