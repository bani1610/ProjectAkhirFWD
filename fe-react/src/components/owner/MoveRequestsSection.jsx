import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, Bell, CircleCheck, CircleX, Clock, DoorOpen, ReceiptText, TriangleAlert, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatPriceDifference, formatRupiah } from '../../lib/format';
import { panel } from '../surface';
import Modal from './Modal';
import { btn, field } from './modalStyles';

const formatDate = (val) => {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

/**
 * Pengajuan pindah kamar yang menunggu keputusan pemilik. Tidak tampil bila
 * tidak ada yang menunggu; riwayat per penyewa ada di modal detail penyewa.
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
      const res = await api.get('/owner/room-move-requests', { params: { status: 'pending' } });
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

  return (
    <section aria-labelledby="pengajuan-pindah" className="mt-8">
      <h2 id="pengajuan-pindah" className="font-sans text-xl font-bold text-[#112A1C]">
        Pengajuan pindah kamar
        <span className="ml-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#1D4ED8] px-2 align-middle text-xs font-bold text-white">
          {requests.length}
        </span>
      </h2>
      <p className="mt-1 text-sm text-[#5F6B63]">
        Periksa tiap pengajuan, lalu setujui atau tolak. Penyewa mendapat notifikasi atas keputusan Anda.
      </p>
      <ul className="mt-3 space-y-4">
        {requests.map((request) => {
          const targetVacant = request.target_room?.status === 'vacant';
          return (
            <li key={request.id} className={`${panel} overflow-hidden`}>
              <div className="space-y-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#112A1C]">{request.user?.name}</p>
                    <p className="text-sm text-[#5F6B63]">
                      Diajukan {formatDate(request.created_at)} · ingin pindah mulai{' '}
                      <span className="font-semibold text-[#112A1C]">{formatDate(request.move_date)}</span>
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B8CCE6] bg-[#F3F7FC] px-2.5 py-1 text-xs font-semibold text-[#1E3A8A]">
                    <Clock aria-hidden="true" className="size-3.5" />
                    Menunggu keputusan Anda
                  </span>
                </div>

                <RoomComparison request={request} />

                <figure className="rounded-xl border-l-4 border-[#CFC9BC] bg-[#FAF8F3] px-4 py-3">
                  <figcaption className="text-xs font-semibold uppercase tracking-wide text-[#5F6B63]">Alasan penyewa</figcaption>
                  <blockquote className="mt-1 text-sm text-[#112A1C]">“{request.reason}”</blockquote>
                </figure>

                <div>
                  <p className="text-sm font-semibold text-[#112A1C]">Periksa sebelum memutuskan</p>
                  <ul className="mt-2 space-y-2 text-sm">
                    {targetVacant ? (
                      <Check tone="ok">Kamar {request.target_room?.number} masih kosong.</Check>
                    ) : (
                      <Check tone="block">
                        <span className="font-semibold">Kamar {request.target_room?.number} sudah terisi.</span> Pengajuan ini
                        tidak bisa disetujui; tolak dan beri tahu alasannya.
                      </Check>
                    )}
                    {request.unpaid_amount > 0 ? (
                      <Check tone="warn">
                        <span className="font-semibold">Sisa tagihan {formatRupiah(request.unpaid_amount)}</span> belum lunas.{' '}
                        <Link to="/owner/tagihan" className="font-semibold text-[#14532D] underline underline-offset-4">
                          Lihat tagihan
                        </Link>
                      </Check>
                    ) : (
                      <Check tone="ok">Tidak ada tagihan yang belum lunas.</Check>
                    )}
                    {request.occupancy?.rent_credit_balance > 0 && (
                      <Check tone="info">
                        Saldo sewa {formatRupiah(request.occupancy.rent_credit_balance)} ikut pindah ke kamar baru.
                      </Check>
                    )}
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEEAE2] bg-[#FAF8F3] px-4 py-3 sm:px-5">
                <p className="text-sm text-[#5F6B63]">Tarif kamar baru berlaku mulai tagihan berikutnya.</p>
                <div className="flex w-full gap-2 sm:w-auto">
                  <button
                    type="button"
                    className={`${btn.secondary} flex-1 sm:flex-none`}
                    onClick={() => setTarget({ request, mode: 'reject', reason: '' })}
                  >
                    Tolak
                  </button>
                  <button
                    type="button"
                    className={`${btn.primary} flex-1 sm:flex-none`}
                    disabled={!targetVacant}
                    onClick={() => setTarget({ request, mode: 'approve', reason: '' })}
                  >
                    Setujui pindah
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {target && (
        <Modal
          title={target.mode === 'approve' ? 'Setujui pindah kamar?' : 'Tolak pengajuan pindah?'}
          subtitle={`${target.request.user?.name} · kamar ${target.request.occupancy?.room?.number} → ${target.request.target_room?.number}`}
          size="sm"
          dismissible={!target.reason.trim()}
          error={error}
          onClose={close}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={close}>
                Batal
              </button>
              <button
                type="button"
                className={target.mode === 'approve' ? btn.primary : btn.danger}
                onClick={submit}
                disabled={saving || (target.mode === 'reject' && !target.reason.trim())}
              >
                {saving ? 'Memproses…' : target.mode === 'approve' ? 'Setujui dan pindahkan' : 'Tolak pengajuan'}
              </button>
            </>
          }
        >
          {target.mode === 'approve' ? (
            <ApproveSummary request={target.request} />
          ) : (
            <RejectForm
              request={target.request}
              reason={target.reason}
              onChange={(reason) => setTarget({ ...target, reason })}
            />
          )}
        </Modal>
      )}
    </section>
  );
}

const CHECK_TONES = {
  ok: { Icon: CircleCheck, color: 'text-[#14532D]', text: 'text-[#4B5850]' },
  warn: { Icon: TriangleAlert, color: 'text-[#B54708]', text: 'text-[#8A5300]' },
  block: { Icon: CircleX, color: 'text-[#B42318]', text: 'text-[#B42318]' },
  info: { Icon: Wallet, color: 'text-[#5F6B63]', text: 'text-[#4B5850]' },
};

function Check({ tone, children }) {
  const { Icon, color, text } = CHECK_TONES[tone];
  return (
    <li className={`flex gap-2 ${text}`}>
      <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${color}`} />
      <span>{children}</span>
    </li>
  );
}

/** Akibat persetujuan, langkah demi langkah, supaya pemilik tahu persis apa yang berubah. */
function ApproveSummary({ request }) {
  const from = request.occupancy?.room?.number;
  const to = request.target_room?.number;
  const priceChanged = request.current_price != null && request.current_price !== request.target_price;
  const steps = [
    { Icon: ArrowRightLeft, text: `${request.user?.name} tercatat di kamar ${to} mulai ${formatDate(request.move_date)}.` },
    { Icon: DoorOpen, text: `Kamar ${from} menjadi kosong dan bisa disewakan lagi.` },
    request.target_price != null && {
      Icon: ReceiptText,
      text: `Tagihan berikutnya ${formatRupiah(request.target_price)} per ${request.period_months} bulan${
        priceChanged ? ` (sebelumnya ${formatRupiah(request.current_price)})` : ''
      }. Periode yang sedang berjalan tetap memakai tarif lama.`,
    },
    request.occupancy?.rent_credit_balance > 0 && {
      Icon: Wallet,
      text: `Saldo sewa ${formatRupiah(request.occupancy.rent_credit_balance)} ikut pindah.`,
    },
    { Icon: Bell, text: 'Penyewa mendapat notifikasi persetujuan.' },
  ].filter(Boolean);

  return (
    <div className="space-y-3 text-[13.5px] text-[#4B5850]">
      <p className="font-semibold text-[#112A1C]">Yang terjadi setelah Anda menyetujui:</p>
      <ul className="space-y-2.5">
        {steps.map(({ Icon, text }) => (
          <li key={text} className="flex gap-2.5">
            <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#14532D]" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      {request.unpaid_amount > 0 && (
        <p className="flex gap-2.5 rounded-lg border border-[#F5D9A8] bg-[#FFF8EB] px-3 py-2.5 text-[#8A5300]">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>Sisa tagihan {formatRupiah(request.unpaid_amount)} tetap tercatat dan harus dilunasi penyewa.</span>
        </p>
      )}
    </div>
  );
}

function RejectForm({ request, reason, onChange }) {
  const quick = [
    request.target_room?.status !== 'vacant' && `Kamar ${request.target_room?.number} sudah terisi.`,
    `Kamar ${request.target_room?.number} sedang diperbaiki atau direnovasi.`,
    request.unpaid_amount > 0 && 'Mohon lunasi tagihan yang tertunggak terlebih dahulu.',
  ].filter(Boolean);

  return (
    <div>
      <p className="text-[13px] font-semibold text-[#112A1C]">Alasan cepat</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {quick.map((text) => (
          <button
            key={text}
            type="button"
            aria-pressed={reason === text}
            onClick={() => onChange(text)}
            className={`rounded-full border px-3 py-1.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] cursor-pointer ${
              reason === text
                ? 'border-[#14532D] bg-[#EEF5F0] font-semibold text-[#14532D]'
                : 'border-[#CFC9BC] bg-white text-[#4B5850] hover:bg-[#F1EDE3]'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
      <label htmlFor="move-reject-reason" className={`${field.label} mt-4`}>Alasan penolakan</label>
      <textarea
        id="move-reject-reason"
        rows={3}
        maxLength={500}
        value={reason}
        onChange={(e) => onChange(e.target.value)}
        className={field.textarea}
        placeholder="Pilih alasan cepat di atas atau tulis sendiri."
      />
      <p className={field.hint}>Alasan ini dikirim ke penyewa.</p>
    </div>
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
