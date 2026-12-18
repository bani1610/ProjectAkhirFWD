import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { CONTACT, rupiah, waLink } from './content'

const DP_LABEL = rupiah(500000)
const PHONE_PATTERN = /^08[0-9]{8,13}$/
// text-base (16px) mencegah iOS zoom saat fokus; read-only dipakai setelah data terkirim.
const INPUT_CLASS = 'mt-1 w-full rounded-lg border px-3 py-2.5 text-base read-only:bg-gray-100 read-only:text-gray-600'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Batas tahan kamar dari server (expires_at), mis. "pukul 14.30".
const holdUntil = (data) =>
  'pukul ' + new Date(data.expires_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })

function loadSnapScript(url, clientKey) {
  if (window.snap) return Promise.resolve()

  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `${url}?clientKey=${encodeURIComponent(clientKey)}`
    script.dataset.midtransSnap = 'true'
    script.setAttribute('data-client-key', clientKey)
    script.onload = resolve
    script.onerror = () => {
      script.remove() // supaya percobaan berikutnya memuat ulang
      reject(new Error('snap'))
    }
    document.head.appendChild(script)
  })
}

export default function RoomReservationModal({ room, periodMonths, onClose, onReserved }) {
  const today = new Date().toLocaleDateString('en-CA') // tanggal lokal, bukan UTC
  const [form, setForm] = useState({ guest_name: '', guest_phone: '', start_date: today })
  const [phoneConfirm, setPhoneConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState('info')
  const [phoneError, setPhoneError] = useState('')
  // Reservasi yang sudah dibuat (token Snap disimpan agar pembayaran bisa dilanjutkan).
  const [booking, setBooking] = useState(null)
  // Snap sudah melaporkan pembayaran sukses: tidak boleh membayar lagi, apa pun hasil sinkronisasi.
  const [settled, setSettled] = useState(false)
  const [paid, setPaid] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [snapOpen, setSnapOpen] = useState(false)
  const dialogRef = useRef(null)
  // Data tidak boleh berubah selagi/sesudah dikirim ke pembayaran.
  const locked = busy || verifying || settled || Boolean(booking)
  const unpaidHold = Boolean(booking) && !settled
  const dirty = !booking && Boolean(form.guest_name || form.guest_phone)

  const say = (tone, text) => {
    setMessageTone(tone)
    setMessage(text)
  }

  // Menutup tidak boleh membuang isian atau jalur pembayaran tanpa bertanya.
  const dismiss = () => {
    if (busy || verifying) return
    if (unpaidHold && !window.confirm(`Tutup sebelum DP dibayar? Kamar tetap ditahan sampai ${holdUntil(booking)}, tetapi halaman pembayaran tidak bisa dibuka lagi dari sini.`)) return
    if (dirty && !window.confirm('Tutup formulir reservasi? Data yang sudah diisi akan hilang.')) return
    onClose()
  }

  useEffect(() => {
    const onKey = (event) => {
      // Selama jendela Snap terbuka, keyboard milik Snap.
      if (snapOpen) return
      if (event.key === 'Escape') dismiss()
      if (event.key !== 'Tab') return

      // Tab berputar di dalam dialog, termasuk saat fokus terlepas (tombol yang baru dinonaktifkan).
      const panel = dialogRef.current
      const items = panel.querySelectorAll('button:not(:disabled), input')
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const outside = !panel.contains(active) || active.disabled
      if (outside || active === (event.shiftKey ? first : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }

    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Kembalikan fokus ke tombol pemicu saat modal ditutup. Dicatat saat render
  // pertama karena autoFocus sudah memindahkan fokus sebelum effect berjalan.
  // Setelah reservasi, kartu kamar (dan tombolnya) hilang: fokus ke bagian daftar kamar.
  const [opener] = useState(() => document.activeElement)
  useEffect(() => () => {
    if (opener?.isConnected) opener.focus()
    else document.getElementById('kamar')?.focus()
  }, [opener])

  const syncPaymentStatus = async (bookingCode) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await api.post(`/reservations/${bookingCode}/sync`)
        const status = response.data?.data?.status
        if (status === 'paid') {
          setPaid(true)
          say('success', 'DP berhasil dibayar. Kirim konfirmasi ke WhatsApp kost di bawah agar pemilik segera memproses reservasimu.')
          return
        }
        if (status === 'expired' || status === 'cancelled') {
          say('error', 'Pembayaranmu masuk setelah reservasi berakhir. Jangan bayar lagi. Hubungi pemilik lewat WhatsApp untuk tindak lanjut DP.')
          return
        }
      } catch {
        // Coba lagi; status mungkin belum terbaca tepat setelah Snap sukses.
      }
      if (attempt < 2) await sleep(1500)
    }

    say('info', 'Pembayaran diterima dan sedang dikonfirmasi. Jangan bayar lagi. Pemilik menghubungimu lewat WhatsApp setelah DP terkonfirmasi.')
  }

  const openSnap = async (data) => {
    await loadSnapScript(data.snap_js_url, data.client_key)
    setSnapOpen(true)
    window.snap.pay(data.token, {
      onSuccess: async () => {
        setSnapOpen(false)
        setSettled(true)
        setVerifying(true)
        say('info', 'Pembayaran diterima. Memverifikasi status reservasi…')
        await syncPaymentStatus(data.booking_code)
        setVerifying(false)
      },
      onPending: () => {
        setSnapOpen(false)
        say('info', `Pembayaran belum selesai. Ikuti petunjuk pembayaran yang kamu terima sebelum ${holdUntil(data)}. Setelah DP masuk, pemilik menghubungimu lewat WhatsApp.`)
      },
      onError: () => {
        setSnapOpen(false)
        say('error', `Pembayaran belum berhasil. Kamar masih ditahan untukmu sampai ${holdUntil(data)}. Tekan Lanjutkan pembayaran untuk mencoba lagi.`)
      },
      onClose: () => {
        setSnapOpen(false)
        say('info', `Pembayaran belum selesai. Kamar ditahan untukmu sampai ${holdUntil(data)}. Tekan Lanjutkan pembayaran untuk membayar DP.`)
      },
    })
  }

  const reserve = async (event) => {
    event.preventDefault()

    if (!booking && !PHONE_PATTERN.test(form.guest_phone.trim())) {
      setPhoneError('Nomor HP harus diawali 08 dan terdiri dari 10 sampai 15 digit.')
      return
    }

    if (!booking && phoneConfirm.trim() !== form.guest_phone.trim()) {
      setPhoneError('Nomor HP dan ulangannya belum sama. Periksa kembali agar tidak salah ketik.')
      return
    }

    setPhoneError('')
    setBusy(true)
    say('info', '')

    try {
      // Reservasi hanya dibuat sekali; tekan berikutnya membuka lagi pembayaran yang sama.
      let data = booking
      if (!data) {
        try {
          const response = await api.post('/reservations', {
            room_id: room.id,
            ...form,
            guest_phone: form.guest_phone.trim(),
            period_months: periodMonths,
          })
          data = response.data?.data
        } catch (error) {
          say('error', error?.response?.data?.message || 'Reservasi belum dapat dibuat. Periksa koneksi internet, lalu coba lagi.')
          return
        }
        setBooking(data)
        onReserved(room.id)
      }

      try {
        await openSnap(data)
      } catch {
        setSnapOpen(false)
        say('error', `Halaman pembayaran gagal dimuat. Kamar sudah ditahan untukmu sampai ${holdUntil(data)}. Periksa koneksi, lalu tekan Lanjutkan pembayaran.`)
      }
    } finally {
      setBusy(false)
    }
  }

  const fieldBorder = 'border-[#7A867E]'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#112A1C]/50 p-4" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !snapOpen) dismiss()
    }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="reservation-title" className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-700">Reservasi kamar</p>
            <h2 id="reservation-title" className="mt-1 font-sans text-2xl font-bold text-brand-900">Kamar {room.number}</h2>
            <p className="mt-1 text-sm text-gray-600">{room.room_type?.name} · sewa {periodMonths} bulan</p>
          </div>
          <button type="button" onClick={dismiss} disabled={busy || verifying} aria-label="Tutup" className="grid size-11 shrink-0 place-items-center rounded-full text-xl text-gray-500 hover:bg-gray-100 disabled:opacity-50">×</button>
        </div>

        <div className="mt-5 rounded-xl bg-[#F6F1E7] p-4 text-sm text-gray-700">
          <p>Bayar DP <strong>{DP_LABEL}</strong> untuk menahan kamar. DP akan mengurangi tagihan sewa pertama; bila lebih, sisanya menjadi kredit sewa berikutnya.</p>
          <p className="mt-2 text-xs">
            {booking
              ? `Selesaikan pembayaran sebelum ${holdUntil(booking)}.`
              : 'Kamar ditahan sebentar setelah kamu memesan; batas waktunya tampil di sini.'}{' '}
            Jika tidak dibayar, kamar otomatis tersedia kembali.
          </p>
          <p className="mt-2 text-xs font-semibold text-[#B42318]">DP hangus jika reservasi dibatalkan.</p>
          <p className="mt-2 text-xs">
            Belum yakin?{' '}
            <a href={waLink(`Halo, saya ingin bertanya tentang kamar ${room?.number ?? ''} sebelum membayar DP.`)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-[#1B6B3A] underline underline-offset-4">
              Tanya pemilik lewat WhatsApp dulu
            </a>
          </p>
        </div>

        {message && (
          <p
            role={messageTone === 'error' ? 'alert' : 'status'}
            className={`mt-4 rounded-lg p-3 text-sm ${
              messageTone === 'error'
                ? 'bg-[#FDF1F0] text-[#B42318]'
                : messageTone === 'success'
                  ? 'bg-green-50 text-green-800'
                  : 'bg-[#F6F1E7] text-gray-700'
            }`}
          >
            {message}
          </p>
        )}

        {/* Setelah DP dibayar, calon penyewa langsung diarahkan ke WA kost untuk konfirmasi lanjutan. */}
        {settled && !verifying && (
          <div className="mt-4 rounded-xl border border-[#1B6B3A]/30 bg-[#EEF4EF] p-4 text-sm text-gray-700">
            <p className="font-semibold text-brand-900">Konfirmasi ke WhatsApp kost</p>
            <p className="mt-1">
              Kirim pesan ke <strong className="tabular-nums">{CONTACT.whatsappLabel || 'WhatsApp kost'}</strong> untuk konfirmasi DP dan jadwal masuk.
              {booking?.booking_code && <> Sebutkan kode booking <strong className="font-mono">{booking.booking_code}</strong>.</>}
            </p>
            <a
              href={waLink(
                `Halo, saya sudah membayar DP ${DP_LABEL} untuk kamar ${room?.number ?? ''}.\n` +
                  `Kode booking: ${booking?.booking_code ?? '-'}\n` +
                  `Nama: ${form.guest_name}\nNo. HP: ${form.guest_phone}\n` +
                  `Rencana masuk: ${form.start_date}, sewa ${periodMonths} bulan.\n` +
                  'Mohon konfirmasinya.',
              )}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-[#1B6B3A] px-5 text-sm font-semibold text-white hover:bg-brand-800"
            >
              Konfirmasi lewat WhatsApp
            </a>
          </div>
        )}

        <form className="mt-5 space-y-4" onSubmit={reserve}>
          <label className="block text-sm font-medium text-gray-700">
            Nama lengkap
            <input required autoFocus autoComplete="name" readOnly={locked} maxLength={100} value={form.guest_name} onChange={(event) => setForm({ ...form, guest_name: event.target.value })} className={`${INPUT_CLASS} ${fieldBorder}`} />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Nomor HP (aktif di WhatsApp)
            <input
              required
              maxLength={20}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              readOnly={locked}
              placeholder="0812xxxxxxx"
              value={form.guest_phone}
              onChange={(event) => {
                setForm({ ...form, guest_phone: event.target.value })
                if (phoneError) setPhoneError('')
              }}
              aria-invalid={Boolean(phoneError)}
              aria-describedby={phoneError ? 'reservation-phone-error' : undefined}
              className={`${INPUT_CLASS} ${phoneError ? 'border-[#B42318]' : fieldBorder}`}
            />
            {phoneError && <span id="reservation-phone-error" role="alert" className="mt-1 block text-xs font-semibold text-[#B42318]">{phoneError}</span>}
          </label>
          {!booking && (
            <label className="block text-sm font-medium text-gray-700">
              Ulangi nomor HP
              <input
                required
                maxLength={20}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="Ketik ulang nomor yang sama"
                value={phoneConfirm}
                onChange={(event) => {
                  setPhoneConfirm(event.target.value)
                  if (phoneError) setPhoneError('')
                }}
                onPaste={(event) => event.preventDefault()}
                className={`${INPUT_CLASS} ${fieldBorder}`}
              />
              <span className="mt-1 block text-xs text-gray-500">Nomor ini dipakai untuk akun login Anda. Salah ketik membuat DP tidak bisa diproses.</span>
            </label>
          )}
          <label className="block text-sm font-medium text-gray-700">
            Rencana tanggal masuk
            <input required type="date" readOnly={locked} min={today} value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} className={`${INPUT_CLASS} ${fieldBorder}`} />
          </label>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button type="button" disabled={busy || verifying} onClick={dismiss} className="rounded-full border border-[#CFC9BC] px-5 py-3 text-sm font-semibold text-[#112A1C] hover:bg-gray-50 disabled:opacity-60">
              {booking ? 'Tutup' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={busy || verifying || settled || snapOpen}
              className="rounded-full bg-brand-700 px-5 py-3 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
            >
              {paid
                ? 'DP sudah dibayar'
                : verifying
                  ? 'Memverifikasi…'
                  : settled
                    ? 'Menunggu konfirmasi'
                    : busy
                      ? 'Menyiapkan pembayaran…'
                      : booking
                        ? 'Lanjutkan pembayaran'
                        : `Bayar DP ${DP_LABEL}`}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
