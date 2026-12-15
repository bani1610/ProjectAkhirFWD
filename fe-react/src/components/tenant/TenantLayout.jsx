import { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { getSafeApiError } from '../../lib/format';
import { useNotifications } from '../../lib/useNotifications';
import { isAuthenticated, getCurrentUser } from '../../services/auth';
import TenantNavbar from './TenantNavbar';
import TenantFooter from './TenantFooter';

export default function TenantLayout() {
  const navigate = useNavigate();
  // Dibaca sekali: objek baru tiap render membuat efek di bawah memanggil API berulang-ulang.
  const [currentUser] = useState(getCurrentUser);

  // State awal: user dari auth, occupancy & notifications KOSONG (bukan dummy)
  const [shellData, setShellData] = useState({
    user: currentUser || { name: 'Penyewa' },
    occupancy: null,
  });
  const { notifications, markAllRead, markRead } = useNotifications();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    // Guard: redirect ke login jika belum authenticated
    if (!isAuthenticated()) {
      navigate('/login', { replace: true });
      return;
    }

    // Fetch data dari API (bukan hardcode)
    api
      .get('/tenant/dashboard')
      .then((res) => {
        const data = res.data?.data;
        setError('');
        if (data) {
          setShellData({
            user: data.user || currentUser || { name: 'Penyewa' },
            occupancy: data.occupancy || null,
          });
        }
      })
      .catch((err) => {
        if (err?.response?.status === 401) {
          navigate('/login', { replace: true });
          return;
        }
        // Jika error lain, biarkan data kosong (TIDAK pakai dummy)
        setError(getSafeApiError(err, 'Data akun belum dapat dimuat. Periksa koneksi, lalu muat ulang halaman.'));
      })
      .finally(() => setLoading(false));
  }, [navigate, currentUser]);

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center">
        <div className="text-center" role="status">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-[#14532D] border-r-transparent" />
          <p className="mt-4 text-sm font-semibold text-[#4B5850]">Memuat…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-[#112A1C] font-sans antialiased pb-24 flex flex-col">
      <TenantNavbar
        occupancy={shellData.occupancy}
        notifications={notifications}
        onMarkAllRead={markAllRead}
        onMarkRead={markRead}
      />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {/* Error banner jika API gagal (bukan data dummy) */}
        {error && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-11 cursor-pointer rounded-md font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B42318]"
            >
              Muat ulang halaman
            </button>
          </div>
        )}
        <Outlet context={shellData} />
      </main>
      <TenantFooter />
    </div>
  );
}