import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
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
 * `onChanged` dipanggil setelah persetujuan, karena daftar hunian ikut berubah.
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
        onChanged?.();
      } else {
        await api.post(`/owner/room-move-requests/${request.id}/reject`, { reason });
        notify('Pengajuan ditolak. Penyewa mendapat notifikasi beserta alasannya.');
      }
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
          <li
            key={request.id}
            className={`grid gap-x-6 gap-y-3 ${panelRow} md:grid-cols-[minmax(0,1fr)_auto] md:items-center`}
          >
            <article>
              <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="font-semibold text-[#112A1C]">{request.user?.name}</span>
                <span className="text-sm text-[#4B5850]">
                  Kamar {request.occupancy?.room?.number} → kamar {request.target_room?.number}, mulai {formatDate(request.move_date)}
                </span>
              </p>
              <p className="mt-1 text-sm text-[#4B5850]">“{request.reason}”</p>
              {request.has_unpaid_invoices && (
                <p className="mt-1 text-sm font-semibold text-[#8A5300]">Masih ada tagihan yang belum lunas.</p>
              )}
              {request.target_room?.status !== 'vacant' && (
                <p className="mt-1 text-sm font-semibold text-[#B42318]">
                  Kamar {request.target_room?.number} sudah tidak kosong. Tolak pengajuan ini dan beri tahu alasannya.
                </p>
              )}
            </article>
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
            <p className="text-[13.5px] text-[#4B5850]">
              Penyewa langsung tercatat di kamar {target.request.target_room?.number} mulai{' '}
              {formatDate(target.request.move_date)}, dan kamar {target.request.occupancy?.room?.number} menjadi kosong.
              Periode tagihan yang sedang berjalan tetap memakai tarif kamar lama.
            </p>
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
