import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatPriceDifference, formatRupiah } from '../../lib/format';
import { panel, panelList, panelRow } from '../surface';
import Modal from './Modal';
import { btn, field } from './modalStyles';

const HISTORY_STATUS = {
  approved: { label: 'Disetujui', dot: 'bg-[#14532D]' },
  rejected: { label: 'Ditolak', dot: 'bg-[#B42318]' },
  cancelled: { label: 'Dibatalkan', dot: 'bg-[#7A867E]' },
};

const formatDate = (val) => {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

/**
 * Pengajuan pindah kamar dari penyewa: yang menunggu keputusan di atas,
 * riwayat keputusan terlipat di bawahnya. Tidak tampil bila belum pernah ada pengajuan.
 * `onChanged` dipanggil setelah keputusan: daftar hunian dan badge navbar ikut berubah.
 */
export default function MoveRequestsSection({ notify, onChanged }) {
  const [requests, setRequests] = useState([]);
  const [target, setTarget] = useState(null); // { request, mode: 'approve' | 'reject', reason }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/owner/room-move-requests');
      setRequests(res.data?.data || []);
      setLoadError('');
    } catch {
      // Galat tampil di bagian ini, bukan lewat notify: notify bisa berganti tiap render dan memicu muat ulang terus-menerus.
      setLoadError('Pengajuan pindah kamar belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.');
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const close = () => {
    setTarget(null);
    setError('');
  };

  const submit = async () => {
    const { request, mode, reason } = target;
    setSaving(true);
    setError('');
    try {
      if (mode === 'approve') {
        await api.post(`/owner/room-move-requests/${request.id}/approve`);
        notify(`${request.user?.name} dipindahkan ke kamar ${request.target_room?.number}.`);
      } else {
        await api.post(`/owner/room-move-requests/${request.id}/reject`, { reason });
        notify('Pengajuan ditolak. Penyewa mendapat notifikasi beserta alasannya.');
      }
      onChanged?.();
      close();
      load();
    } catch (err) {
      setError(err?.response?.data?.message || 'Keputusan belum tersimpan. Periksa koneksi, lalu coba lagi.');
      // Pengajuan bisa sudah diputuskan atau gugur di tempat lain: segarkan daftar.
      if (err?.response?.status === 409) load();
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return <p role="alert" className="mt-8 text-sm text-[#B42318]">{loadError}</p>;
  }
  if (requests.length === 0) return null;
  const pending = requests.filter((r) => r.status === 'pending');
  const history = requests.filter((r) => r.status !== 'pending');

  return (
    <section aria-labelledby="pengajuan-pindah" className="mt-8">
      <h2 id="pengajuan-pindah" className="font-sans text-xl font-bold text-[#112A1C]">Pengajuan pindah kamar</h2>
      <p className="mt-1 text-sm text-[#5F6B63]">
        Tarif kamar baru berlaku mulai tagihan berikutnya. Saldo sewa penyewa ikut pindah.
      </p>
      {pending.length === 0 && (
        <p className="mt-3 text-sm text-[#5F6B63]">Tidak ada pengajuan yang menunggu keputusan.</p>
      )}
      {pending.length > 0 && (
      <ul className={`mt-3 ${panel} ${panelList}`}>
        {pending.map((request) => (
          <li key={request.id} className={`${panelRow} space-y-4`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-[#112A1C]">{request.user?.name}</p>
                <p className="text-sm text-[#5F6B63]">
                  Diajukan {formatDate(request.created_at)} · ingin pindah mulai{' '}
                  <span className="font-semibold text-[#112A1C]">{formatDate(request.move_date)}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btn.primary}
                  disabled={request.target_room?.status !== 'vacant'}
                  onClick={() => setTarget({ request, mode: 'approve', reason: '' })}
                >
                  Setujui
                </button>
                <button
                  type="button"
                  className={btn.secondary}
                  onClick={() => setTarget({ request, mode: 'reject', reason: '' })}
                >
                  Tolak
                </button>
              </div>
            </div>

            <RoomComparison request={request} />

            <p className="text-sm text-[#4B5850]">
              <span className="text-[#5F6B63]">Alasan penyewa: </span>“{request.reason}”
            </p>

            {(request.unpaid_amount > 0 || request.occupancy?.rent_credit_balance > 0 || request.target_room?.status !== 'vacant') && (
              <ul className="space-y-1 text-sm">
                {request.target_room?.status !== 'vacant' && (
                  <li className="font-semibold text-[#B42318]">
                    Kamar {request.target_room?.number} sudah tidak kosong. Tolak pengajuan ini dan beri tahu alasannya.
                  </li>
                )}
                {request.unpaid_amount > 0 && (
                  <li className="text-[#8A5300]">
                    <span className="font-semibold">Sisa tagihan {formatRupiah(request.unpaid_amount)}</span> belum lunas.{' '}
                    <Link to="/owner/tagihan" className="font-semibold text-[#14532D] underline underline-offset-4">
                      Lihat tagihan
                    </Link>
                  </li>
                )}
                {request.occupancy?.rent_credit_balance > 0 && (
                  <li className="text-[#4B5850]">
                    Saldo sewa {formatRupiah(request.occupancy.rent_credit_balance)} ikut pindah ke kamar baru.
                  </li>
                )}
              </ul>
            )}
          </li>
        ))}
      </ul>
      )}

      {history.length > 0 && (
        <details className="mt-3 group">
          <summary className="cursor-pointer text-sm font-semibold text-[#14532D] underline underline-offset-4">
            Riwayat pengajuan ({history.length})
          </summary>
          <ul className={`mt-3 ${panel} ${panelList}`}>
            {history.map((request) => {
              const status = HISTORY_STATUS[request.status] ?? HISTORY_STATUS.cancelled;
              return (
                <li key={request.id} className={`${panelRow} text-sm text-[#4B5850]`}>
                  <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="font-semibold text-[#112A1C]">{request.user?.name}</span>
                    <span>
                      Kamar {request.occupancy?.room?.number} → kamar {request.target_room?.number}, mulai {formatDate(request.move_date)}
                    </span>
                    <span className="inline-flex items-center gap-2 text-[#112A1C]">
                      <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                      {status.label} {formatDate(request.decided_at)}
                      {request.decider?.name ? ` oleh ${request.decider.name}` : ''}
                    </span>
                  </p>
                  <p className="mt-1">Alasan penyewa: “{request.reason}”</p>
                  {request.reject_reason && (
                    <p className="mt-1">
                      {request.status === 'rejected' ? 'Alasan penolakan' : 'Keterangan'}: {request.reject_reason}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {target && (
        <Modal
          title={target.mode === 'approve' ? 'Setujui pindah kamar?' : 'Tolak pengajuan pindah'}
          subtitle={`${target.request.user?.name} · kamar ${target.request.occupancy?.room?.number} → ${target.request.target_room?.number}`}
          size="sm"
          dismissible={!target.reason.trim()}
          error={error}
          onClose={close}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={close}>
                Kembali
              </button>
              <button
                type="button"
                className={btn.primary}
                onClick={submit}
                disabled={saving || (target.mode === 'reject' && !target.reason.trim())}
              >
                {saving ? 'Memproses…' : target.mode === 'approve' ? 'Setujui dan pindahkan' : 'Tolak pengajuan'}
              </button>
            </>
          }
        >
          {target.mode === 'approve' ? (
            <div className="space-y-3 text-[13.5px] text-[#4B5850]">
              <p>
                Penyewa langsung tercatat di kamar {target.request.target_room?.number} mulai{' '}
                {formatDate(target.request.move_date)}, dan kamar {target.request.occupancy?.room?.number} menjadi kosong.
              </p>
              {target.request.target_price != null && (
                <p>
                  Tagihan berikutnya menjadi{' '}
                  <span className="font-semibold text-[#112A1C]">
                    {formatRupiah(target.request.target_price)} per {target.request.period_months} bulan
                  </span>
                  {target.request.current_price != null && target.request.current_price !== target.request.target_price
                    ? ` (sebelumnya ${formatRupiah(target.request.current_price)}).`
                    : '.'}{' '}
                  Periode yang sedang berjalan tetap memakai tarif lama.
                </p>
              )}
              {target.request.unpaid_amount > 0 && (
                <p className="text-[#8A5300]">
                  Sisa tagihan {formatRupiah(target.request.unpaid_amount)} tetap tercatat dan harus dilunasi penyewa.
                </p>
              )}
            </div>
          ) : (
            <div>
              <label htmlFor="move-reject-reason" className={field.label}>Alasan penolakan</label>
              <textarea
                id="move-reject-reason"
                rows={3}
                maxLength={500}
                value={target.reason}
                onChange={(e) => setTarget({ ...target, reason: e.target.value })}
                className={field.textarea}
                placeholder="Contoh: kamar 202 akan direnovasi bulan depan."
              />
              <p className={field.hint}>Alasan ini dikirim ke penyewa.</p>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}

/** Kamar sekarang dan kamar tujuan berdampingan, dengan tarif pada paket penyewa. */
function RoomComparison({ request }) {
  const diff =
    request.target_price != null && request.current_price != null ? request.target_price - request.current_price : null;
  const period = request.period_months ? ` / ${request.period_months} bulan` : '';
  const rooms = [
    { label: 'Kamar sekarang', room: request.occupancy?.room, price: request.current_price },
    { label: 'Kamar tujuan', room: request.target_room, price: request.target_price },
  ];

  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch">
      {rooms.map(({ label, room, price }, index) => (
        <div key={label} className="contents">
          {index === 1 && (
            <span aria-hidden="true" className="hidden self-center text-lg text-[#7A867E] sm:block">→</span>
          )}
          <div className={`rounded-xl border px-4 py-3 ${index === 1 ? 'border-[#B8CCE6] bg-[#F3F7FC]' : 'border-[#E5E1D8] bg-[#FAF8F3]'}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5F6B63]">{label}</p>
            <p className="mt-1 font-semibold text-[#112A1C]">
              Kamar {room?.number}
              <span className="font-normal text-[#4B5850]">
                {room?.room_type?.name ? ` · ${room.room_type.name}` : ''}
                {room?.floor ? ` · lantai ${room.floor}` : ''}
              </span>
            </p>
            <p className="mt-0.5 text-sm tabular-nums text-[#4B5850]">
              {price != null ? `${formatRupiah(price)}${period}` : `Belum ada harga paket ${request.period_months} bulan`}
              {index === 1 && diff != null && (
                <span className={`ml-2 font-semibold ${diff > 0 ? 'text-[#8A5300]' : 'text-[#14532D]'}`}>
                  {formatPriceDifference(diff)}
                </span>
              )}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
