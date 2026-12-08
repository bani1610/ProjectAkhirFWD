import { useState, useEffect } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDate, formatDateOnly, getSafeApiError } from '../../lib/format';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState } from '../../components/states';

export default function TenantRoomPage() {
  const navigate = useNavigate();
  const [roomData, setRoomData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true });
      return;
    }

    api
      .get('/tenant/room')
      .then((res) => setRoomData(res.data?.data))
      .catch((err) => {
        if (err?.response?.status === 401) {
          navigate('/login', { replace: true });
          return;
        }
        setError(getSafeApiError(err, 'Detail kamar belum dapat dimuat. Silakan coba lagi.'));
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  const conditionBadge = (status) => {
    if (status === 'good') return { label: 'Baik', cls: 'bg-[#E5F1EA] text-[#14532D]' };
    if (status === 'fair') return { label: 'Kurang Baik', cls: 'bg-[#FEF3C7] text-[#B45309]' };
    return { label: 'Rusak', cls: 'bg-[#FEE2E2] text-[#B91C1C]' };
  };

  if (loading) {
    return <LoadingState message="Memuat detail kamar..." />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  }

  const room = roomData.occupancy?.room;
  return (
    <>
      {/* Header Info Kamar */}
      <section className="rounded-3xl bg-white border border-[#E5E1D8] p-6 sm:p-8 shadow-sm mb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#1B6B3A]">
              <span className="h-0.5 w-4 rounded-full bg-[#F5A623]" />
              KAMAR SAYA
            </span>
            <h1 className="font-['Fraunces',Georgia,serif] text-2xl sm:text-3xl font-bold text-[#112A1C] mt-1">
              Kamar {room?.number} — Tipe {room?.room_type?.name}
            </h1>
            <p className="text-sm text-[#4B5850] mt-1">{room?.room_type?.description}</p>
          </div>
          <div className="rounded-2xl bg-[#E5F1EA] border border-[#1B6B3A]/20 px-5 py-3.5 text-right">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#14532D]">
              Sewa Aktif Sampai
            </div>
            <div className="font-['JetBrains_Mono',monospace] text-lg font-bold text-[#0B331C]">
              {formatDateOnly(roomData.occupancy?.active_until)}
            </div>
            <div className="text-[11px] text-[#4B5850]">
              Masuk sejak {formatDateOnly(roomData.occupancy?.start_date)} · Lantai {room?.floor}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Inventaris Fasilitas Kamar & Kondisi Awal */}
        <div className="lg:col-span-2 rounded-[22px] bg-white border border-[#E5E1D8] p-6 shadow-sm">
          <div className="mb-4">
            <h2 className="font-['Fraunces',Georgia,serif] text-xl font-bold text-[#112A1C]">
              Fasilitas Kamar
            </h2>
            <p className="text-xs text-[#4B5850] mt-0.5">
              Kondisi fasilitas saat Anda mulai tinggal di kamar ini.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {(roomData.room_facilities || []).map((item) => {
              const badge = conditionBadge(item.condition_status);
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#E5E1D8] bg-[#F8F6F1] p-4 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-[#112A1C]">{item.name}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5850]">{item.note || 'Tidak ada catatan khusus.'}</p>
                  <div className="flex items-center justify-between text-[11px] text-[#7A867E] pt-1 border-t border-[#E5E1D8]">
                    <span>Dicatat: {formatDate(item.recorded_at) || '-'}</span>
                    {item.photo_url ? (
                      <button
 type="button"
 onClick={() => openFile(item.photo_url).catch(() => alert('Gagal membuka foto.'))}
 className="font-bold text-[#1B6B3A] hover:underline cursor-pointer"
 >
                        Lihat Foto Awal
                      </button>
                    ) : (
                      <span>Belum ada foto</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {/* Fasilitas Bersama */}
          <div className="mt-6 pt-5 border-t border-[#E5E1D8]">
            <h3 className="text-sm font-bold text-[#112A1C] mb-3">Fasilitas Bersama Kost</h3>
            <div className="flex flex-wrap gap-2">
              {(roomData.shared_facilities || []).map((sf) => (
                <span
                  key={sf.id}
                  className="rounded-full bg-[#F1EDE3] border border-[#E5E1D8] px-3.5 py-1.5 text-xs font-semibold text-[#112A1C]"
                >
                  ✓ {sf.name}
                </span>
              ))}
            </div>
          </div>
        </div>
        {/* Peraturan Kost */}
        <div className="rounded-[22px] bg-white border border-[#E5E1D8] p-6 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#1B6B3A]">
            Tata Tertib Hunian
          </span>
          <h2 className="font-['Fraunces',Georgia,serif] text-xl font-bold text-[#112A1C] mt-0.5 mb-4">
            Peraturan Kost
          </h2>
          <div className="rounded-2xl bg-[#F8F6F1] border border-[#E5E1D8] p-4 space-y-2.5 text-xs text-[#112A1C] leading-relaxed whitespace-pre-line">
            {roomData.kost_rules}
          </div>
        </div>
      </div>
    </>
  );
}