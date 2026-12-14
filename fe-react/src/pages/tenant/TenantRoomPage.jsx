import { useState, useEffect } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDate, formatDateOnly, getSafeApiError } from '../../lib/format';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState } from '../../components/states';

// Kondisi fasilitas: titik warna + label, sama gayanya dengan halaman Fasilitas milik pemilik.
const CONDITIONS = {
  good: { label: 'Baik', dot: 'bg-[#14532D]' },
  fair: { label: 'Kurang baik', dot: 'bg-[#C27803]' },
  damaged: { label: 'Rusak', dot: 'bg-[#B42318]' },
};
const conditionOf = (status) => CONDITIONS[status] ?? CONDITIONS.damaged;

const headingFont = "font-['Fraunces',Georgia,serif]";
const formatRp = (value) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(
    Number(value) || 0
  );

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

  if (loading) {
    return <LoadingState message="Memuat detail kamar..." />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  }

  const room = roomData.occupancy?.room;
  // Backend mengirim type_name; room_type dipertahankan sebagai cadangan.
  const typeName = room?.type_name ?? room?.room_type?.name;
  const typeDescription = room?.room_type?.description;
  const facilities = roomData.room_facilities || [];
  const sharedFacilities = roomData.shared_facilities || [];

  return (
    <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div>
        {/* Identitas kamar */}
        <header className="border-b border-[#E5E1D8] pb-6">
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Kamar {room?.number}
          </h1>
          <p className="mt-1 text-[#4B5850]">
            {typeName ? `Tipe ${typeName}, ` : ''}lantai {room?.floor}
          </p>
          {typeDescription && (
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">{typeDescription}</p>
          )}
          <dl className="mt-5 flex flex-wrap gap-x-12 gap-y-3 text-sm">
            <div>
              <dt className="text-[#7A867E]">Masuk sejak</dt>
              <dd className="mt-0.5 font-semibold text-[#112A1C]">
                {formatDateOnly(roomData.occupancy?.start_date) || '-'}
              </dd>
            </div>
            <div>
              <dt className="text-[#7A867E]">
                {roomData.occupancy?.paid_until ? 'Sewa aktif sampai' : 'Periode tagihan sampai'}
              </dt>
              <dd className="mt-0.5 font-semibold text-[#112A1C]">
                {formatDateOnly(
                  roomData.occupancy?.paid_until || roomData.occupancy?.current_period_end
                ) || '-'}
              </dd>
              {!roomData.occupancy?.paid_until && roomData.occupancy?.current_period_end && (
                <dd className="mt-0.5 text-xs text-[#7A867E]">Belum ada pembayaran lunas.</dd>
              )}
            </div>
          </dl>
        </header>

        {/* DP/kredit sewa yang masih tersisa */}
        <section aria-labelledby="kredit-sewa" className="border-b border-[#E5E1D8] py-6">
          <h2 id="kredit-sewa" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            DP / kredit sewa
          </h2>
          <p className="mt-2 max-w-prose text-sm text-[#4B5850]">
            Sisa DP yang menjadi kredit sewa:{' '}
            <strong className="tabular-nums text-[#112A1C]">{formatRp(roomData.occupancy?.rent_credit_balance)}</strong>.
            Kredit ini otomatis mengurangi tagihan berikutnya; penyelesaian sisa kredit dilakukan saat akhir masa sewa.
          </p>
        </section>

        {/* Inventaris serah terima kamar */}
        <section aria-labelledby="inventaris-kamar" className="pt-7">
          <h2 id="inventaris-kamar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Inventaris saat Anda masuk
          </h2>
          <p className="mt-1 max-w-prose text-sm text-[#4B5850]">
            Kondisi tiap fasilitas yang dicatat saat serah terima kamar. Kalau nanti ada keluhan, catatan ini
            jadi pembandingnya.
          </p>

          {facilities.length === 0 ? (
            <p className="mt-5 text-sm text-[#7A867E]">Belum ada fasilitas yang tercatat untuk kamar ini.</p>
          ) : (
            <ul className="mt-5 divide-y divide-[#E5E1D8] border-y border-[#E5E1D8]">
              {facilities.map((item) => {
                const condition = conditionOf(item.condition_status);
                return (
                  <li
                    key={item.id}
                    className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[8rem_7rem_minmax(0,1fr)_auto] sm:items-baseline"
                  >
                    <span className="font-semibold text-[#112A1C]">{item.name}</span>
                    <span className="inline-flex items-center gap-2 text-sm text-[#112A1C]">
                      <span className={`size-2 rounded-full ${condition.dot}`} aria-hidden="true" />
                      {condition.label}
                    </span>
                    <span className="text-sm text-[#4B5850]">
                      {item.note || 'Tidak ada catatan khusus.'}
                      <span className="block text-xs text-[#7A867E]">
                        Dicatat {formatDate(item.recorded_at) || '-'}
                      </span>
                    </span>
                    <span className="text-sm sm:text-right">
                      {item.photo_url ? (
                        <button
                          type="button"
                          onClick={() => openFile(item.photo_url).catch(() => alert('Gagal membuka foto.'))}
                          className="cursor-pointer font-semibold text-[#1B6B3A] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]"
                        >
                          Lihat Foto Awal
                        </button>
                      ) : (
                        <span className="text-[#7A867E]">Belum ada foto</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Fasilitas bersama */}
        <section aria-labelledby="fasilitas-bersama" className="pt-9">
          <h2 id="fasilitas-bersama" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Fasilitas bersama
          </h2>
          {sharedFacilities.length === 0 ? (
            <p className="mt-3 text-sm text-[#7A867E]">Belum ada fasilitas bersama yang tercatat.</p>
          ) : (
            <ul className="mt-3 columns-2 gap-8 text-sm text-[#112A1C] sm:columns-3">
              {sharedFacilities.map((sf) => (
                <li key={sf.id} className="break-inside-avoid py-1">
                  {sf.name}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Peraturan kost */}
      <aside className="lg:border-l lg:border-[#E5E1D8] lg:pl-8">
        <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Peraturan kost</h2>
        {roomData.kost_rules ? (
          <div className="mt-3 max-w-prose whitespace-pre-line text-sm leading-7 text-[#112A1C]">
            {roomData.kost_rules}
          </div>
        ) : (
          <p className="mt-3 text-sm text-[#7A867E]">Pemilik belum menuliskan peraturan kost.</p>
        )}
      </aside>
    </div>
  );
}
