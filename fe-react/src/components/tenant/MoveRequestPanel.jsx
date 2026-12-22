import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatDateOnly, formatPriceDifference, formatRupiah, getSafeApiError } from '../../lib/format';
import { panel, panelBody } from '../surface';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] bg-white min-h-11 px-4 py-2 text-sm font-semibold text-[#112A1C] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#F1EDE3] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const fieldClass = `w-full rounded-md border border-[#7A867E] bg-white px-3 py-2 text-base text-[#112A1C] placeholder:text-[#5F6B63] md:text-sm ${focusRing}`;
const labelClass = 'mb-1 block text-sm font-medium text-[#112A1C]';
const REASON_MAX = 500;
const SEEN_KEY = 'kostkuy.moveRequestSeen';

// Tanggal lokal (WIB), bukan UTC: toISOString() mundur sehari sebelum pukul 07.00.
const todayLocal = () => new Date().toLocaleDateString('en-CA');
const emptyForm = () => ({ target_room_id: '', move_date: todayLocal(), reason: '' });

// Hasil pengajuan yang sudah ditutup penyewa. shortcut: disimpan per browser, jadi bisa muncul sekali lagi di perangkat lain.
const readSeen = () => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY)) || [];
  } catch {
    return [];
  }
};

/** Pengajuan pindah kamar oleh penyewa; pemilik yang menyetujui atau menolak. */
export default function MoveRequestPanel() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [seen, setSeen] = useState(readSeen);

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
  const current = data.current;
  const pending = requests.find((r) => r.status === 'pending');
  // Hasil hanya untuk pengajuan terbaru: setelah mengajukan lagi, hasil lama sudah tidak relevan.
  const latest = requests[0];
  const outcome =
    latest && ['approved', 'rejected'].includes(latest.status) && !seen.includes(latest.id) ? latest : null;
  const selectable = rooms.filter((room) => room.price != null);

  const dismissOutcome = () => {
    const next = [...seen, outcome.id];
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    setSeen(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/tenant/room-move-requests', { ...form, target_room_id: Number(form.target_room_id) });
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
    <div className="mt-3 space-y-3">
      {outcome && <OutcomeBanner request={outcome} onDismiss={dismissOutcome} />}

      <div className={`${panel} ${panelBody} text-sm text-[#4B5850]`}>
        {error && (
          <p role="alert" className="mb-4 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-[#B42318]">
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
          <form onSubmit={submit} className="space-y-5">
            {current && (
              <p className="rounded-lg bg-[#F1EDE3] px-4 py-3">
                Kamar sekarang: <strong className="text-[#112A1C]">Kamar {current.room_number}</strong>
                {current.type_name ? `, ${current.type_name}` : ''}
                {current.price != null && (
                  <>
                    {' '}· <span className="tabular-nums">{formatRupiah(current.price)}</span> per paket {current.period_months} bulan
                  </>
                )}
              </p>
            )}

            <fieldset>
              <legend className={labelClass}>Kamar tujuan</legend>
              {current && (
                <p className="mb-2 text-xs text-[#5F6B63]">
                  Harga di bawah untuk paket {current.period_months} bulan, sesuai paket Anda sekarang.
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                {rooms.map((room) => (
                  <RoomOption
                    key={room.id}
                    room={room}
                    months={current?.period_months}
                    checked={String(form.target_room_id) === String(room.id)}
                    onChange={() => setForm({ ...form, target_room_id: room.id })}
                  />
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="move-date" className={labelClass}>Tanggal pindah</label>
              <input
                id="move-date"
                type="date"
                required
                min={todayLocal()}
                value={form.move_date}
                onChange={(e) => setForm({ ...form, move_date: e.target.value })}
                className={`${fieldClass} sm:max-w-xs`}
              />
            </div>

            <div>
              <label htmlFor="move-reason" className={labelClass}>Alasan pindah</label>
              <textarea
                id="move-reason"
                required
                rows={3}
                maxLength={REASON_MAX}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className={fieldClass}
                aria-describedby="move-reason-count"
                placeholder="Contoh: butuh kamar dengan jendela ke luar."
              />
              <p id="move-reason-count" className="mt-1 text-right text-xs tabular-nums text-[#5F6B63]">
                {form.reason.length}/{REASON_MAX}
              </p>
            </div>

            <p className="text-xs text-[#5F6B63]">
              Tagihan periode yang sedang berjalan tetap memakai tarif kamar sekarang. Tarif kamar baru berlaku mulai
              tagihan berikutnya, dan saldo sewa Anda ikut pindah.
            </p>

            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy || !form.target_room_id || !form.reason.trim()} className={primaryButton}>
                {busy ? 'Mengirim…' : 'Kirim pengajuan'}
              </button>
              <button type="button" onClick={() => { setOpen(false); setError(''); setForm(emptyForm()); }} className={secondaryButton}>
                Batal
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              {selectable.length === 0
                ? 'Belum ada kamar kosong yang bisa dituju saat ini.'
                : `Ada ${selectable.length} kamar kosong. Ajukan pindah ke pemilik kost untuk disetujui.`}
            </p>
            {selectable.length > 0 && (
              <button type="button" onClick={() => setOpen(true)} className={primaryButton}>
                Ajukan pindah kamar
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Hasil keputusan pemilik; tetap tampil sampai penyewa menutupnya. */
function OutcomeBanner({ request, onDismiss }) {
  const approved = request.status === 'approved';

  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-4 rounded-2xl border px-5 py-4 text-sm ${
        approved ? 'border-[#B7D7C1] bg-[#EEF5F0] text-[#14532D]' : 'border-[#F1C4BF] bg-[#FDF1F0] text-[#7A1A12]'
      }`}
    >
      <div>
        <p className="font-semibold">
          {approved
            ? `Pengajuan pindah ke kamar ${request.target_room?.number} disetujui`
            : `Pengajuan pindah ke kamar ${request.target_room?.number} ditolak`}
        </p>
        <p className="mt-1">
          {approved
            ? `Anda tercatat di kamar ${request.target_room?.number} mulai ${formatDateOnly(request.move_date)}. Tarif kamar baru berlaku mulai tagihan berikutnya.`
            : `Alasan pemilik: ${request.reject_reason}`}
        </p>
        {!approved && <p className="mt-1">Anda bisa mengajukan lagi ke kamar lain.</p>}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Tutup pemberitahuan pengajuan pindah"
        className={`-mr-1 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-lg leading-none hover:bg-white/70 ${focusRing}`}
      >
        ×
      </button>
    </div>
  );
}

/** Satu kamar tujuan sebagai pilihan radio: tipe, fasilitas, harga paket penyewa, dan selisihnya. */
function RoomOption({ room, months, checked, onChange }) {
  const disabled = room.price == null;
  const diff = formatPriceDifference(room.price_difference);
  const facilities = room.facilities || [];
  const shown = facilities.slice(0, 3);

  return (
    <label
      className={`relative flex gap-3 rounded-xl border px-4 py-3 transition ${
        disabled
          ? 'cursor-not-allowed border-[#E5E1D8] bg-[#FAF8F3] opacity-70'
          : checked
            ? 'cursor-pointer border-[#14532D] bg-[#EEF5F0] ring-1 ring-[#14532D]'
            : 'cursor-pointer border-[#CFC9BC] bg-white hover:border-[#7A867E]'
      }`}
    >
      <input
        type="radio"
        name="target_room_id"
        value={room.id}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="mt-1 size-4 shrink-0 accent-[#14532D]"
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold text-[#112A1C]">Kamar {room.number}</span>
          {diff && (
            <span
              className={`text-xs font-semibold ${
                room.price_difference > 0 ? 'text-[#8A5300]' : 'text-[#14532D]'
              }`}
            >
              {diff}
            </span>
          )}
        </span>
        <span className="block text-[#4B5850]">
          Lantai {room.floor}
          {room.type_name ? ` · ${room.type_name}` : ''}
        </span>
        <span className="mt-1 block tabular-nums text-[#112A1C]">
          {disabled ? (
            <span className="text-[#5F6B63]">Belum ada harga paket {months} bulan untuk kamar ini</span>
          ) : (
            <>
              {formatRupiah(room.price)}
              <span className="text-[#5F6B63]"> / {months} bulan</span>
            </>
          )}
        </span>
        {shown.length > 0 && (
          <span className="mt-1 block text-xs text-[#5F6B63]">
            {shown.join(', ')}
            {facilities.length > shown.length ? `, +${facilities.length - shown.length} lainnya` : ''}
          </span>
        )}
      </span>
    </label>
  );
}
