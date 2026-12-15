import { NavLink } from 'react-router-dom';

export default function TenantFooter() {
  return (
    <>
      <footer className="max-w-6xl mx-auto px-4 sm:px-6 mt-12 pt-6 border-t border-[#E5E1D8] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#5F6B63]">
        <span>© 2026 KostKuy · Portal penyewa</span>
        <span>Butuh bantuan mendesak? Hubungi pemilik kost atau buat keluhan darurat di menu Keluhan.</span>
      </footer>

      {/* Bottom Nav: hanya tampil di mobile (md:hidden) */}
      <nav
        aria-label="Menu utama"
        className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[94%] max-w-md rounded-full bg-[#112A1C]/95 backdrop-blur-md border border-white/15 px-1.5 py-1 shadow-2xl flex items-center justify-around"
      >
        {[
          { to: '/penghuni/dashboard', label: 'Ringkasan' },
          { to: '/penghuni/kamar', label: 'Kamar' },
          { to: '/penghuni/tagihan', label: 'Tagihan' },
          { to: '/penghuni/keluhan', label: 'Keluhan' },
          { to: '/penghuni/profil', label: 'Profil' },
        ].map((nav) => (
          <NavLink
            key={nav.to}
            to={nav.to}
            className={({ isActive }) =>
              `inline-flex min-h-11 flex-auto items-center justify-center px-2 rounded-full text-[11px] font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                isActive
                  ? 'bg-[#F5A623] text-[#112A1C] shadow'
                  : 'text-white/75 hover:text-white'
              }`
            }
          >
            {nav.label}
          </NavLink>
        ))}
      </nav>
    </>
  );
}