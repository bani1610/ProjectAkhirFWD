import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { CONTACT, rupiah, waLink } from './content'

const DP_LABEL = rupiah(500000)
const PHONE_PATTERN = /^08[0-9]{8,13}$/
// text-base (16px) mencegah iOS zoom saat fokus; read-only dipakai setelah data terkirim.
const INPUT_CLASS = 'mt-1 w-full rounded-md border bg-white px-3 py-2 text-base text-brand-900 placeholder:text-gray-400 focus-visible:border-brand-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-700 read-only:bg-[#F3F1EA] read-only:text-gray-600'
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
  const [form, setForm] = useState({ guest_name: '', guest_phone: '', guest_email: '', start_date: today })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState('info')
  const [phoneError, setPhoneError] = useState('')
  // Reservasi yang sudah dibuat (token Snap disimpan agar pembayaran bisa dilanjutkan).
  const [booking, setBooking] = useState(null)
  // Isian saat reservasi dibuat; bila berubah sebelum bayar, reservasi lama dilepas dan dibuat ulang.
  const [bookedForm, setBookedForm] = useState(null)
  // Snap sudah melaporkan pembayaran sukses: tidak boleh membayar lagi, apa pun hasil sinkronisasi.
  const [settled, setSettled] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [snapOpen, setSnapOpen] = useState(false)
  const dialogRef = useRef(null)
  // Data tidak boleh berubah selagi/sesudah dikirim ke pembayaran.
  const locked = busy || verifying || settled
  const unpaidHold = Boolean(booking) && !settled
  const dirty = !booking && Boolean(form.guest_name || form.guest_phone || form.guest_email)

  const say = (tone, text) => {
    setMessageTone(tone)
    setMessage(text)
  }

  // Melepas kamar yang ditahan; true bila kamar sudah kosong lagi.
  // Server menolak (409) bila Midtrans sudah punya transaksi, jadi pembayaran yang berjalan tidak ikut batal.
  const releaseHold = async (data) => {
    try {
      await api.post(`/reservations/${data.booking_code}/release`)
    } catch {
      return false
    }
    setBooking(null)
    setBookedForm(null)
    onReserved(room.id, 'vacant')
    return true
  }

  // Menutup tidak boleh membuang isian tanpa bertanya; kamar yang belum dibayar dilepas lagi.
  const dismiss = async () => {
    if (busy || verifying) return
    if (unpaidHold) {
      setBusy(true)
      const released = await releaseHold(booking)
      setBusy(false)
      if (!released && !window.confirm(`Pembayaran sudah dimulai, jadi kamar tetap ditahan sampai ${holdUntil(booking)}. Tutup jendela ini?`)) return
    } else if (dirty && !window.confirm('Tutup formulir reservasi? Data yang sudah diisi akan hilang.')) return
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

  // Pemicu dicatat saat render pertama karena autoFocus memindahkan fokus sebelum effect jalan.
  // Setelah reservasi tombolnya hilang, jadi fokus kembali ke daftar kamar.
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
      onError: async () => {
        setSnapOpen(false)
        if (await releaseHold(data)) say('error', 'Pembayaran belum berhasil dan kamar dilepas lagi. Tekan Bayar DP untuk mencoba lagi.')
        else say('error', `Pembayaran belum berhasil. Kamar masih ditahan untukmu sampai ${holdUntil(data)}. Tekan Lanjutkan pembayaran untuk mencoba lagi.`)
      },
      onClose: async () => {
        setSnapOpen(false)
        if (await releaseHold(data)) say('info', 'Pembayaran dibatalkan dan kamar dilepas lagi. Tekan Bayar DP bila ingin melanjutkan.')
        else say('info', `Pembayaran belum selesai. Kamar ditahan untukmu sampai ${holdUntil(data)}. Tekan Lanjutkan pembayaran untuk membayar DP.`)
      },
    })
  }

  // Cek langsung ke server agar nomor yang sudah terdaftar ketahuan sebelum DP dibayar.
  const checkPhone = async () => {
    const phone = form.guest_phone.trim()
    if (settled || !PHONE_PATTERN.test(phone)) return
    try {
      const response = await api.get('/reservations/check-phone', { params: { phone, name: form.guest_name.trim() } })
      if (response.data?.data?.available === false) setPhoneError(response.data.message)
    } catch {
      // Gagal cek tidak memblokir; server tetap memeriksa saat reservasi dikirim.
    }
  }

  const reserve = async (event) => {
    event.preventDefault()

    if (!settled && !PHONE_PATTERN.test(form.guest_phone.trim())) {
      setPhoneError('Nomor HP harus diawali 08 dan terdiri dari 10 sampai 15 digit.')
      return
    }

    setPhoneError('')
    setBusy(true)
    say('info', '')

    try {
      // Reservasi hanya dibuat sekali; tekan berikutnya membuka lagi pembayaran yang sama.
      let data = booking
      const edited = data && ['guest_name', 'guest_phone', 'guest_email', 'start_date'].some((key) => form[key].trim() !== bookedForm[key])
      if (edited) {
        try {
          await api.post(`/reservations/${data.booking_code}/release`)
        } catch (error) {
          say('error', error?.response?.data?.message || 'Data belum bisa diubah. Periksa koneksi internet, lalu coba lagi.')
          return
        }
        data = null
        setBooking(null)
      }
      if (!data) {
        try {
          const response = await api.post('/reservations', {
            room_id: room.id,
            ...form,
            guest_phone: form.guest_phone.trim(),
            guest_email: form.guest_email.trim(),
            period_months: periodMonths,
          })
          data = response.data?.data
        } catch (error) {
          say('error', error?.response?.data?.message || 'Reservasi belum dapat dibuat. Periksa koneksi internet, lalu coba lagi.')
          return
        }
        setBooking(data)
        setBookedForm({ guest_name: form.guest_name.trim(), guest_phone: form.guest_phone.trim(), guest_email: form.guest_email.trim(), start_date: form.start_date })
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

  const fieldBorder = 'border-[#CFC9BC]'

  const fieldLabel = 'block text-sm font-semibold text-brand-900'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !snapOpen) dismiss()
    }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="reservation-title" className="max-h-full w-full max-w-md overflow-y-auto rounded-lg border border-brand-900/15 bg-white p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="reservation-title" className="font-sans text-xl font-bold text-brand-900">Reservasi kamar {room.number}</h2>
            <p className="mt-0.5 text-sm text-gray-600">{room.room_type?.name} · sewa {periodMonths} bulan</p>
          </div>
          <button type="button" onClick={dismiss} disabled={busy || verifying} aria-label="Tutup" className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-md text-xl text-gray-500 hover:bg-gray-100 disabled:opacity-50">×</button>
        </div>

        <dl className="mt-3 divide-y divide-[#E4E0D5] rounded-md border border-[#E4E0D5] text-sm">
          <div className="flex items-baseline justify-between gap-3 px-3 py-2">
            <dt className="text-gray-600">DP penahan kamar</dt>
            <dd className="font-bold tabular-nums text-brand-900">{DP_LABEL}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 px-3 py-2">
            <dt className="text-gray-600">Kamar ditahan</dt>
            <dd className="text-right font-semibold text-brand-900">{booking ? holdUntil(booking) : 'sampai batas waktu bayar'}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs leading-relaxed text-gray-600">
          DP mengurangi tagihan sewa pertama. Setelah dibayar, pemilik menghubungi lewat WhatsApp dan membuatkan akun masukmu. DP tidak dikembalikan jika dibatalkan.{' '}
          <a href={waLink(`Halo, saya ingin bertanya tentang kamar ${room?.number ?? ''} sebelum membayar DP.`)} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline underline-offset-2">Tanya pemilik dulu</a>
        </p>

      {message && (
          <p
            role={messageTone === 'error' ? 'alert' : 'status'}
            className={`mt-3 rounded-md p-2.5 text-sm ${
              messageTone === 'error'
                ? 'bg-[#FDF1F0] text-[#B42318]'
                : messageTone === 'success'
                  ? 'bg-green-50 text-green-800'
                  : 'bg-[#F3F1EA] text-gray-700'
            }`}
          >
            {message}
          </p>
        )}

        {/* Setelah DP dibayar, form diganti konfirmasi ke WA kost. */}
        {settled && !verifying && (
          <div className="mt-3 rounded-md border border-brand-700/30 bg-brand-50 p-3 text-sm text-gray-700">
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
              className="mt-2 inline-flex min-h-11 items-center justify-center rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
            >
              Kirim konfirmasi lewat WhatsApp
            </a>
          </div>
        )}

        <form className="mt-3 space-y-3" onSubmit={reserve}>
          {!settled && (
            <>
              <label className={fieldLabel}>
                Nama lengkap
                <input required autoFocus autoComplete="name" readOnly={locked} maxLength={100} value={form.guest_name} onChange={(event) => setForm({ ...form, guest_name: event.target.value })} className={`${INPUT_CLASS} ${fieldBorder}`} />
              </label>
              <label className={fieldLabel}>
                Email
                <input required type="email" autoComplete="email" readOnly={locked} maxLength={150} placeholder="nama@email.com" value={form.guest_email} onChange={(event) => setForm({ ...form, guest_email: event.target.value })} className={`${INPUT_CLASS} ${fieldBorder}`} />
                <span className="mt-1 block text-xs font-normal text-gray-600">Bukti pembayaran DP dari Midtrans dikirim ke email ini.</span>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={fieldLabel}>
                  Nomor HP (WhatsApp)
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
                    onBlur={checkPhone}
                    aria-invalid={Boolean(phoneError)}
                    aria-describedby="reservation-phone-note"
                    className={`${INPUT_CLASS} ${phoneError ? 'border-[#B42318]' : fieldBorder}`}
                  />
                </label>
                <label className={fieldLabel}>
                  Tanggal masuk
                  <input required type="date" readOnly={locked} min={today} value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} className={`${INPUT_CLASS} ${fieldBorder}`} />
                </label>
              </div>
              <p id="reservation-phone-note" role={phoneError ? 'alert' : undefined} className={`text-xs ${phoneError ? 'font-semibold text-[#B42318]' : 'text-gray-600'}`}>
                {phoneError || 'Nomor ini jadi login akunmu. Salah nomor, akun tidak bisa dibuat.'}
              </p>
            </>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" disabled={busy || verifying} onClick={dismiss} className="min-h-11 rounded-md border border-[#CFC9BC] px-4 text-sm font-semibold text-brand-900 hover:bg-gray-50 disabled:opacity-60">
              {booking ? 'Tutup' : 'Batal'}
            </button>
            {!settled && (
              <button
                type="submit"
                disabled={busy || verifying || snapOpen}
                className="min-h-11 rounded-md bg-brand-700 px-5 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-60"
              >
                {busy ? 'Menyiapkan pembayaran…' : booking ? 'Lanjutkan pembayaran' : `Bayar DP ${DP_LABEL}`}
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  )
}
