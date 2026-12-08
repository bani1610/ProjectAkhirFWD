import { useState } from 'react'
import { api } from '../lib/api'

const formatRp = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(value || 0)

function loadSnapScript(url, clientKey) {
  if (window.snap) return Promise.resolve()

  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `${url}?clientKey=${encodeURIComponent(clientKey)}`
    script.dataset.midtransSnap = 'true'
    script.setAttribute('data-client-key', clientKey)
    script.onload = resolve
    script.onerror = () => reject(new Error('Gagal memuat halaman pembayaran.'))
    document.head.appendChild(script)
  })
}

export default function RoomReservationModal({ room, periodMonths, onClose, onReserved }) {
  const [form, setForm] = useState({
    guest_name: '',
    guest_phone: '',
    start_date: new Date().toISOString().slice(0, 10),
  })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const reserve = async (event) => {
    event.preventDefault()
    setBusy(true)
    setMessage('')

    try {
      const response = await api.post('/reservations', {
        room_id: room.id,
        ...form,
        period_months: periodMonths,
      })
      const data = response.data?.data
      onReserved(room.id)
      await loadSnapScript(data.snap_js_url, data.client_key)
      window.snap.pay(data.token, {
        onSuccess: () => setMessage('DP berhasil dibayar. Pemilik akan meninjau reservasi dan menghubungi Anda.'),
        onPending: () => setMessage('Pembayaran masih diproses. Kamar ditahan sementara selama 24 jam.'),
        onError: () => setMessage('Pembayaran belum berhasil. Kamar ditahan sementara selama 24 jam.'),
        onClose: () => setMessage('Jendela pembayaran ditutup. Reservasi menunggu pembayaran selama 24 jam.'),
      })
    } catch (error) {
      setMessage(error?.response?.data?.message || error.message || 'Reservasi gagal dibuat. Silakan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose()
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="reservation-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-700">Reservasi kamar</p>
            <h2 id="reservation-title" className="mt-1 text-2xl font-bold text-brand-900">Kamar {room.number}</h2>
            <p className="mt-1 text-sm text-gray-600">{room.room_type?.name} · sewa {periodMonths} bulan</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Tutup" className="rounded-full px-3 py-1 text-xl text-gray-500 hover:bg-gray-100 disabled:opacity-50">×</button>
        </div>

        <div className="mt-5 rounded-xl bg-[#F6F1E7] p-4 text-sm text-gray-700">
          <p>Bayar DP <strong>{formatRp(500000)}</strong> untuk menahan kamar. DP akan mengurangi tagihan sewa pertama; bila lebih, sisanya menjadi kredit sewa berikutnya.</p>
          <p className="mt-2 text-xs">Selesaikan pembayaran dalam 24 jam. Jika tidak dibayar, kamar otomatis tersedia kembali.</p>
        </div>

        {message && <p role="status" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}

        <form className="mt-5 space-y-4" onSubmit={reserve}>
          <label className="block text-sm font-medium text-gray-700">
            Nama lengkap
            <input required maxLength={100} value={form.guest_name} onChange={(event) => setForm({ ...form, guest_name: event.target.value })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Nomor WhatsApp
            <input required maxLength={20} type="tel" value={form.guest_phone} onChange={(event) => setForm({ ...form, guest_phone: event.target.value })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Rencana tanggal masuk
            <input required type="date" min={new Date().toISOString().slice(0, 10)} value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" disabled={busy} onClick={onClose} className="rounded-full border border-gray-300 px-5 py-2 text-sm font-semibold text-gray-700">Batal</button>
            <button type="submit" disabled={busy} className="rounded-full bg-brand-700 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
              {busy ? 'Menyiapkan pembayaran…' : `Bayar DP ${formatRp(500000)}`}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
