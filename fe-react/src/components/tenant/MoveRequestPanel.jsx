import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatDateOnly, getSafeApiError } from '../../lib/format';
import { panel, panelBody } from '../surface';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] min-h-11 px-4 py-2 text-sm font-semibold text-[#112A1C] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#F1EDE3] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const fieldClass = `w-full rounded-md border border-[#7A867E] bg-white px-3 py-2 text-base text-[#112A1C] placeholder:text-[#5F6B63] md:text-sm ${focusRing}`;
const labelClass = 'mb-1 block text-sm font-medium text-[#112A1C]';

// Tanggal lokal (WIB), bukan UTC: toISOString() mundur sehari sebelum pukul 07.00.
const todayLocal = () => new Date().toLocaleDateString('en-CA');
const formatRp = (value) => 'Rp' + new Intl.NumberFormat('id-ID').format(Number(value) || 0);
const monthlyPrice = (room) => room.prices?.find((p) => p.period_months === 1)?.price;
const emptyForm = () => ({ target_room_id: '', move_date: todayLocal(), reason: '' });

/** Pengajuan pindah kamar oleh penyewa; pemilik yang menyetujui atau menolak. */
export default function MoveRequestPanel() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/tenant/room-move-requests');
      setData(res.data?.data);
      setLoadError('');
    } catch (err) {
      setLoadError(getSafeApiError(err, 'Data pengajuan pindah kamar belum dapat dimuat.'));
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  if (loadError) {
    return <p className={`${panel} ${panelBody} mt-3 text-sm text-[#B42318]`}>{loadError}</p>;
  }
  if (!data) return null;

  const requests = data.requests || [];
  const rooms = data.vacant_rooms || [];
  const pending = requests.find((r) => r.status === 'pending');
  const lastDecided = requests.find((r) => r.status === 'approved' || r.status === 'rejected');
  const targetId = form.target_room_id || rooms[0]?.id || '';

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/tenant/room-move-requests', { ...form, target_room_id: Number(targetId) });
      setOpen(false);
      setForm(emptyForm());
      await load();
    } catch (err) {
      const errors = err?.response?.data?.errors || {};
      setError(errors.move_date?.[0] || errors.reason?.[0] || getSafeApiError(err, 'Pengajuan belum terkirim. Coba lagi.'));
      if (err?.response?.status === 409) load();
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/tenant/room-move-requests/${pending.id}/cancel`);
      await load();
    } catch (err) {
      setError(getSafeApiError(err, 'Pengajuan belum dibatalkan. Coba lagi.'));
      load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${panel} ${panelBody} mt-3 text-sm text-[#4B5850]`}>
      {error && (
        <p role="alert" className="mb-3 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-[#B42318]">
          {error}
        </p>
      )}

      {pending ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Pengajuan pindah ke <strong className="text-[#112A1C]">kamar {pending.target_room?.number}</strong> mulai{' '}
            {formatDateOnly(pending.move_date)} sedang menunggu keputusan pemilik.
          </p>
          <button type="button" onClick={cancel} disabled={busy} className={secondaryButton}>
            Batalkan pengajuan
          </button>
        </div>
      ) : open ? (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="move-room" className={labelClass}>Kamar tujuan</label>
            <select
              id="move-room"
              required
              value={targetId}
              onChange={(e) => setForm({ ...form, target_room_id: e.target.value })}
              className={fieldClass}
            >
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  Kamar {room.number}, lantai {room.floor}
                  {room.type_name ? `, ${room.type_name}` : ''}
                  {monthlyPrice(room) ? ` (${formatRp(monthlyPrice(room))}/bulan)` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="move-date" className={labelClass}>Tanggal pindah</label>
            <input
              id="move-date"
              type="date"
              required
              min={todayLocal()}
              value={form.move_date}
              onChange={(e) => setForm({ ...form, move_date: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="move-reason" className={labelClass}>Alasan pindah</label>
            <textarea
              id="move-reason"
              required
              rows={3}
              maxLength={500}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className={fieldClass}
              placeholder="Contoh: butuh kamar dengan jendela ke luar."
            />
          </div>
          <p className="text-xs text-[#5F6B63]">
            Tagihan periode yang sedang berjalan tetap memakai tarif kamar sekarang. Tarif kamar baru berlaku mulai
            tagihan berikutnya, dan saldo sewa Anda ikut pindah.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !form.reason.trim()} className={primaryButton}>
              {busy ? 'Mengirim…' : 'Kirim pengajuan'}
            </button>
            <button type="button" onClick={() => { setOpen(false); setError(''); }} className={secondaryButton}>
              Batal
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            {rooms.length === 0
              ? 'Belum ada kamar kosong untuk dituju saat ini.'
              : 'Ingin pindah ke kamar lain? Ajukan ke pemilik kost untuk disetujui.'}
          </p>
          {rooms.length > 0 && (
            <button type="button" onClick={() => setOpen(true)} className={primaryButton}>
              Ajukan pindah kamar
            </button>
          )}
        </div>
      )}

      {!pending && !open && lastDecided && (
        <p className="mt-3 border-t border-[#ECE8DF] pt-3 text-xs text-[#5F6B63]">
          Pengajuan terakhir ke kamar {lastDecided.target_room?.number}{' '}
          {lastDecided.status === 'approved'
            ? `disetujui ${formatDateOnly(lastDecided.decided_at)}.`
            : `ditolak. Alasan pemilik: ${lastDecided.reject_reason}`}
        </p>
      )}
    </div>
  );
}
