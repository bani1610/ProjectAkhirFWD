import { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { api } from '../../lib/api';
import { useNotifications } from '../../lib/useNotifications';
import OwnerNavbar from './OwnerNavbar';

export default function OwnerLayout({ children }) {
  const [counts, setCounts] = useState({ pendingPayments: 1, activeComplaints: 3 });
  const [toast, setToast] = useState('');
  const { notifications, markAllRead } = useNotifications();

  useEffect(() => {
    api
      .get('/owner/dashboard')
      .then((res) => {
        if (res.data) {
          setCounts({
            pendingPayments: res.data.pending_verifications_count ?? 1,
            activeComplaints: res.data.open_complaints_count ?? 3,
          });
        }
      })
      .catch(() => {});
  }, []);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3400);
  };

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#4B5850] font-['Plus_Jakarta_Sans',-apple-system,sans-serif] leading-[1.55] antialiased">
      <OwnerNavbar
        notifications={notifications}
        onMarkAllRead={markAllRead}
        pendingPaymentsCount={counts.pendingPayments}
        activeComplaintsCount={counts.activeComplaints}
      />

      <main className="max-w-345 mx-auto px-4 sm:px-8 pt-8 pb-16">
        {children || <Outlet context={{ notify, setCounts }} />}
      </main>

      {toast && (
        <div className="fixed bottom-6 right-6 z-300 bg-[#0B331C] text-white px-5 py-3.5 rounded-full text-[13px] font-semibold shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#F5A623]" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
