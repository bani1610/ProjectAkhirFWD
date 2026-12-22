import { useState, useEffect } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDate, formatDateOnly, getSafeApiError } from '../../lib/format';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState } from '../../components/states';
import { panel, panelBody, panelList, panelRow } from '../../components/surface';
import MoveRequestPanel from '../../components/tenant/MoveRequestPanel';
import { useMoveRequests } from '../../lib/useMoveRequests';

// Kondisi fasilitas: titik warna + label, sama gayanya dengan halaman Fasilitas milik pemilik.
const CONDITIONS = {
  good: { label: 'Baik', dot: 'bg-[#14532D]' },
  fair: { label: 'Kurang baik', dot: 'bg-[#C27803]' },
  damaged: { label: 'Rusak', dot: 'bg-[#B42318]' },
};
const conditionOf = (status) => CONDITIONS[status] ?? CONDITIONS.damaged;

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const formatRp = (value) =>
  'Rp' + new Intl.NumberFormat('id-ID').format(
    Number(value) || 0
  );

export default function TenantRoomPage() {
  const navigate = useNavigate();
  const [roomData, setRoomData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [photoError, setPhotoError] = useState('');
  const move = useMoveRequests();
  const [moveOpen, setMoveOpen] = useState(false);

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
    return <LoadingState />;
  }

  if (error) {
    return (
      <>
        <ErrorState message={error} />
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={`mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-md border border-[#CFC9BC] px-4 py-2 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] md:h-10 md:min-h-0 md:py-0 ${focusRing}`}
        >
          Muat ulang halaman
        </button>
      </>
    );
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
        <header className="page-hero">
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
              <dt className="text-[#5F6B63]">Masuk sejak</dt>
              <dd className="mt-0.5 font-semibold text-[#112A1C]">
                {formatDateOnly(roomData.occupancy?.start_date) || '-'}
              </dd>
            </div>
            <div>
              <dt className="text-[#5F6B63]">
                {roomData.occupancy?.paid_until ? 'Masa sewa aktif hingga' : 'Periode tagihan berlaku hingga'}
              </dt>
              <dd className="mt-0.5 font-semibold text-[#112A1C]">
                {formatDateOnly(
                  roomData.occupancy?.paid_until || roomData.occupancy?.current_period_end
                ) || '-'}
              </dd>
              {!roomData.occupancy?.paid_until && roomData.occupancy?.current_period_end && (
                <dd className="mt-0.5 text-xs text-[#5F6B63]">Belum ada pembayaran lunas.</dd>
              )}
            </div>
          </dl>
          {move.canRequest && !moveOpen && (
            <button
              type="button"
              onClick={() => setMoveOpen(true)}
              className={`mt-5 inline-flex min-h-11 cursor-pointer items-center rounded-md border border-[#CFC9BC] bg-white px-4 py-2 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] md:h-10 md:min-h-0 md:py-0 ${focusRing}`}
            >
              Ajukan pindah kamar
            </button>
          )}
        </header>

        <MoveRequestPanel move={move} open={moveOpen} onOpenChange={setMoveOpen} />

        <section aria-labelledby="kredit-sewa" className="pt-7">
          <h2 id="kredit-sewa" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Saldo sewa
          </h2>
          <p className={`${panel} ${panelBody} mt-3 text-sm text-[#4B5850]`}>
            Sisa DP yang belum terpakai:{' '}
            <strong className="tabular-nums text-[#112A1C]">{formatRp(roomData.occupancy?.rent_credit_balance)}</strong>.
            Saldo ini otomatis memotong tagihan berikutnya. Kalau masih ada sisa saat masa sewa berakhir, diselesaikan dengan pemilik kost.
          </p>
        </section>

        <section aria-labelledby="inventaris-kamar" className="pt-9">
          <h2 id="inventaris-kamar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Inventaris saat Anda masuk
          </h2>
          <p className="mt-1 max-w-prose text-sm text-[#4B5850]">
            Kondisi tiap fasilitas yang dicatat saat serah terima kamar. Kalau nanti ada keluhan, catatan ini
            jadi pembandingnya.
          </p>

          {photoError && (
            <p role="alert" className="mt-4 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
              {photoError}
            </p>
          )}

          {facilities.length === 0 ? (
            <p className={`${panel} ${panelBody} mt-3 text-sm text-[#5F6B63]`}>Belum ada fasilitas yang tercatat untuk kamar ini.</p>
          ) : (
            <ul className={`${panel} ${panelList} mt-3`}>
              {facilities.map((item) => {
                const condition = conditionOf(item.condition_status);
                return (
                  <li key={item.id} className={`${panelRow} flex items-start justify-between gap-4`}>
                    {/* Nama dan kondisi dulu; catatan, tanggal, dan foto sebagai keterangan kecil di bawahnya. */}
                    <div className="min-w-0">
                      <p className="font-semibold text-[#112A1C]">{item.name}</p>
                      {item.note && <p className="mt-0.5 text-sm text-[#4B5850]">{item.note}</p>}
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#5F6B63]">
                        <span>Dicatat {formatDate(item.recorded_at) || '-'}</span>
                        <span aria-hidden="true">·</span>
                        {item.photo_url ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoError('');
                              openFile(item.photo_url).catch(() =>
                                setPhotoError(
                                  `Foto awal ${item.name} belum dapat dibuka. Periksa koneksi, lalu coba lagi.`
                                )
                              );
                            }}
                            aria-label={`Lihat foto awal ${item.name}`}
                            className={`min-h-11 cursor-pointer text-sm font-semibold text-[#1B6B3A] underline underline-offset-4 md:min-h-0 ${focusRing}`}
                          >
                            Lihat foto awal
                          </button>
                        ) : (
                          <span>Belum ada foto</span>
                        )}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-2 text-sm text-[#112A1C]">
                      <span className={`size-2 rounded-full ${condition.dot}`} aria-hidden="true" />
                      {condition.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="fasilitas-bersama" className="pt-9">
          <h2 id="fasilitas-bersama" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Fasilitas bersama
          </h2>
          {sharedFacilities.length === 0 ? (
            <p className={`${panel} ${panelBody} mt-3 text-sm text-[#5F6B63]`}>Belum ada fasilitas bersama yang tercatat.</p>
          ) : (
            <ul className={`${panel} ${panelBody} mt-3 columns-2 gap-8 text-sm text-[#112A1C] sm:columns-3`}>
              {sharedFacilities.map((sf) => (
                <li key={sf.id} className="break-inside-avoid py-1">
                  {sf.name}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside>
        <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Peraturan kost</h2>
        {roomData.kost_rules ? (
          <div className={`${panel} ${panelBody} mt-3 whitespace-pre-line text-sm leading-7 text-[#112A1C]`}>
            {roomData.kost_rules}
          </div>
        ) : (
          <p className={`${panel} ${panelBody} mt-3 text-sm text-[#5F6B63]`}>Pemilik belum menuliskan peraturan kost.</p>
        )}
      </aside>
    </div>
  );
}
