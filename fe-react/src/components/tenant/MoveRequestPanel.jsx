import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { formatDateOnly, formatPriceDifference, formatRupiah, getSafeApiError } from '../../lib/format';
import { panel, panelBody } from '../surface';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] bg-white min-h-11 px-4 py-2 text-sm font-semibold text-[#112A1C] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#F1EDE3] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const dangerButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#F1C4BF] bg-white min-h-11 px-4 py-2 text-sm font-semibold text-[#B42318] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#FEF3F2] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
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

/**
 * Pengajuan pindah kamar oleh penyewa; pemilik yang menyetujui atau menolak.
 * Hanya tampil bila ada isinya: formulir terbuka, pengajuan menunggu, hasil baru, atau galat.
 */
export default function MoveRequestPanel({ move, open, onOpenChange }) {
  const { data, loadError, load, pending } = move;
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [seen, setSeen] = useState(readSeen);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const headingRef = useRef(null);

  // Dibuka dari tombol di header kamar: bawa penyewa ke formulirnya.
  useEffect(() => {
    if (!open) return;
    headingRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    headingRef.current?.focus({ preventScroll: true });
  }, [open]);

  const requests = data?.requests || [];
  const rooms = data?.vacant_rooms || [];
  const current = data?.current;
  // Hasil hanya untuk pengajuan terbaru: setelah mengajukan lagi, hasil lama sudah tidak relevan.
  const latest = requests[0];
  const outcome =
    latest && ['approved', 'rejected'].includes(latest.status) && !seen.includes(latest.id) ? latest : null;

  if (!loadError && !open && !pending && !outcome && !error) return null;

  const close = () => {
    onOpenChange(false);
    setError('');
    setForm(emptyForm());
  };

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
      onOpenChange(false);
      setForm(emptyForm());
      setJustSent(true);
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
      setConfirmCancel(false);
      setJustSent(false);
      await load();
    } catch (err) {
      setError(getSafeApiError(err, 'Pengajuan belum dibatalkan. Coba lagi.'));
      load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="pindah-kamar" className="pt-7">
      <h2
        id="pindah-kamar"
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-24 font-sans text-xl font-bold text-[#112A1C] outline-none"
      >
        Pindah kamar
      </h2>

      <div className="mt-3 space-y-3">
        {outcome && <OutcomeBanner request={outcome} onDismiss={dismissOutcome} />}

        {(loadError || error || pending || open) && (
          <div className={`${panel} ${panelBody} text-sm text-[#4B5850]`}>
            {(loadError || error) && (
              <p role="alert" className="mb-4 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-[#B42318]">
                {error || loadError}
              </p>
            )}

            {pending ? (
              <PendingRequest
                request={pending}
                justSent={justSent}
                busy={busy}
                confirming={confirmCancel}
                onAskCancel={() => setConfirmCancel(true)}
                onKeep={() => setConfirmCancel(false)}
                onCancel={cancel}
              />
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
              <button type="button" onClick={close} className={secondaryButton}>
                Batal
              </button>
            </div>
          </form>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

/** Pengajuan yang menunggu: ringkasannya, langkah berikutnya, dan pembatalan dengan konfirmasi. */
function PendingRequest({ request, justSent, busy, confirming, onAskCancel, onKeep, onCancel }) {
  const datePassed = request.move_date && request.move_date.slice(0, 10) < todayLocal();

  return (
    <div className="space-y-4">
      {justSent && (
        <p role="status" className="font-semibold text-[#14532D]">
          Pengajuan terkirim ke pemilik kost.
        </p>
      )}
      <div>
        <p className="inline-flex items-center gap-2 font-semibold text-[#112A1C]">
          <span className="size-2 rounded-full bg-[#2F5D9E]" aria-hidden="true" />
          Menunggu keputusan pemilik
        </p>
        <p className="mt-1">Anda mendapat notifikasi begitu pemilik menyetujui atau menolak pengajuan ini.</p>
      </div>

      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
        <div>
          <dt className="text-[#5F6B63]">Kamar tujuan</dt>
          <dd className="mt-0.5 font-semibold text-[#112A1C]">
            Kamar {request.target_room?.number}
            {request.target_room?.floor ? `, lantai ${request.target_room.floor}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-[#5F6B63]">Tanggal pindah</dt>
          <dd className="mt-0.5 font-semibold text-[#112A1C]">{formatDateOnly(request.move_date)}</dd>
        </div>
        <div>
          <dt className="text-[#5F6B63]">Diajukan</dt>
          <dd className="mt-0.5 font-semibold text-[#112A1C]">{formatDateOnly(request.created_at)}</dd>
        </div>
        <div className="sm:col-span-3">
          <dt className="text-[#5F6B63]">Alasan</dt>
          <dd className="mt-0.5 text-[#112A1C]">{request.reason}</dd>
        </div>
      </dl>

      {datePassed && (
        <p className="border-l-4 border-[#C27803] bg-[#FDF6E7] px-4 py-3 text-[#6B4300]">
          Tanggal pindah yang Anda pilih sudah lewat. Pemilik masih bisa menyetujuinya dengan tanggal itu. Hubungi
          pemilik bila ingin mengubah tanggal, atau batalkan lalu ajukan ulang.
        </p>
      )}

      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#ECE8DF] pt-4">
          <p className="mr-2 font-semibold text-[#112A1C]">Batalkan pengajuan ini?</p>
          <button type="button" onClick={onCancel} disabled={busy} className={dangerButton}>
            {busy ? 'Membatalkan…' : 'Ya, batalkan'}
          </button>
          <button type="button" onClick={onKeep} disabled={busy} className={secondaryButton}>
            Tidak
          </button>
        </div>
      ) : (
        <div className="border-t border-[#ECE8DF] pt-4">
          <button type="button" onClick={onAskCancel} className={secondaryButton}>
            Batalkan pengajuan
          </button>
        </div>
      )}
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
