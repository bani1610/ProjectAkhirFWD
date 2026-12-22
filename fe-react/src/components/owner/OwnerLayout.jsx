import { useState, useEffect, useCallback, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { api } from '../../lib/api';
import { useNotifications } from '../../lib/useNotifications';
import OwnerNavbar from './OwnerNavbar';

export default function OwnerLayout({ children }) {
  const [counts, setCounts] = useState({ pendingPayments: 0, activeComplaints: 0, pendingMoves: 0 });
  const [toast, setToast] = useState('');
  const { notifications, markAllRead, markRead } = useNotifications();
  const { pathname } = useLocation();
  const toastTimer = useRef(null);

  // Badge navbar dimuat ulang tiap pindah halaman dan setelah aksi (lewat refreshCounts).
  const refreshCounts = useCallback(() => {
    api
      .get('/owner/dashboard')
      .then((res) => {
        const summary = res.data?.data?.summary || {};
        setCounts({
          pendingPayments: summary.pending_verification_count ?? 0,
          activeComplaints: summary.open_complaints ?? 0,
          pendingMoves: summary.pending_move_requests ?? 0,
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts, pathname]);

  // Stabil antar-render: halaman memakai notify sebagai dependency useCallback pemuat data.
  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    // Pesan panjang tampil lebih lama supaya sempat dibaca.
    toastTimer.current = setTimeout(() => setToast(''), Math.max(3400, String(msg).length * 60));
  }, []);

  return (
    <div className="min-h-screen text-[#4B5850] font-sans leading-[1.55] antialiased">
      <OwnerNavbar
        notifications={notifications}
        onMarkAllRead={markAllRead}
        onMarkRead={markRead}
        badges={{ unpaidBills: counts.pendingPayments, openComplaints: counts.activeComplaints, pendingMoves: counts.pendingMoves }}
      />

      <main tabIndex={-1} className="max-w-345 mx-auto px-4 sm:px-8 pt-8 pb-16 outline-none">
        {children || <Outlet context={{ notify, setCounts, refreshCounts }} />}
      </main>

      {/* Wadah live region selalu ada supaya pembaca layar mengumumkan pesan baru. */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 top-20 z-300 flex justify-end sm:top-auto sm:bottom-6 sm:left-auto sm:right-6">
        {toast && (
          <div className="pointer-events-auto max-w-md bg-[#0B331C] text-white px-5 py-3.5 rounded-3xl text-[13px] font-semibold shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex items-start gap-2.5">
            <span className="mt-1.5 w-2 h-2 shrink-0 rounded-full bg-[#F5A623]" aria-hidden="true" />
            <span>{toast}</span>
          </div>
        )}
      </div>
    </div>
  );
}
