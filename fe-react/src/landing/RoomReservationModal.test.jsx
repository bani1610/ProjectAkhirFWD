import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import RoomReservationModal from './RoomReservationModal'

vi.mock('../lib/api', () => ({ api: { post: vi.fn() } }))

describe('RoomReservationModal', () => {
  beforeEach(() => {
    api.post.mockImplementation((url) => {
      if (url === '/reservations/booking-code/sync') {
        return Promise.resolve({ data: { data: { status: 'paid', paid: true, found: true } } })
      }

      return Promise.resolve({
        data: {
          data: {
            booking_code: 'booking-code',
            client_key: 'client-key',
            snap_js_url: 'https://app.sandbox.midtrans.com/snap/snap.js',
            token: 'snap-token',
          },
        },
      })
    })
    window.snap = {
      pay: vi.fn((_token, callbacks) => callbacks.onSuccess()),
    }
  })

  it('creates a booking, locks the room, and opens Snap for the fixed DP', async () => {
    const user = userEvent.setup()
    const onReserved = vi.fn()
    render(
      <RoomReservationModal
        room={{ id: 8, number: '201', room_type: { name: 'AC' } }}
        periodMonths={6}
        onClose={vi.fn()}
        onReserved={onReserved}
      />,
    )

    await user.type(screen.getByLabelText('Nama lengkap'), 'Ayu')
    await user.type(screen.getByLabelText('Nomor HP (aktif di WhatsApp)'), '081234567890')
    fireEvent.change(screen.getByLabelText('Rencana tanggal masuk'), {
      target: { value: '2027-01-15' },
    })
    await user.click(screen.getByRole('button', { name: /Bayar DP/ }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/reservations', {
        room_id: 8,
        guest_name: 'Ayu',
        guest_phone: '081234567890',
        start_date: '2027-01-15',
        period_months: 6,
      })
      expect(window.snap.pay).toHaveBeenCalledWith('snap-token', expect.any(Object))
    })
    expect(onReserved).toHaveBeenCalledWith(8)
    expect(api.post).toHaveBeenCalledWith('/reservations/booking-code/sync')
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('DP berhasil dibayar.')
    })
    // Setelah DP, calon penyewa diberi nomor WA kost dengan pesan konfirmasi berisi kode booking.
    const wa = screen.getByRole('link', { name: 'Konfirmasi lewat WhatsApp' })
    expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\d+\?text=/)
    expect(decodeURIComponent(wa.getAttribute('href'))).toContain('Kode booking: booking-code')
    expect(screen.getByText('booking-code')).toBeInTheDocument()
    // AUDIT-003: data tidak bisa diubah setelah DP dibayar.
    expect(screen.getByLabelText('Nama lengkap')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Nomor HP (aktif di WhatsApp)')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Rencana tanggal masuk')).toHaveAttribute('readonly')
  })

  it('keeps the Snap token so an unfinished payment can be resumed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    window.snap.pay = vi.fn((_token, callbacks) => callbacks.onClose())
    render(
      <RoomReservationModal room={{ id: 8, number: '201' }} periodMonths={1} onClose={onClose} onReserved={vi.fn()} />,
    )

    await user.type(screen.getByLabelText('Nama lengkap'), 'Ayu')
    await user.type(screen.getByLabelText('Nomor HP (aktif di WhatsApp)'), '081234567890')
    await user.click(screen.getByRole('button', { name: /Bayar DP/ }))

    const resume = await screen.findByRole('button', { name: 'Lanjutkan pembayaran' })
    expect(screen.getByRole('status')).toHaveTextContent('Tekan Lanjutkan pembayaran')
    expect(screen.getByLabelText('Nama lengkap')).toHaveAttribute('readonly')
    api.post.mockClear()
    await user.click(resume)

    await waitFor(() => expect(window.snap.pay).toHaveBeenCalledTimes(2))
    expect(window.snap.pay).toHaveBeenLastCalledWith('snap-token', expect.any(Object))
    expect(api.post).not.toHaveBeenCalled()

    // Menutup saat kamar ditahan tetapi belum dibayar harus bertanya dulu.
    await user.click(screen.getAllByRole('button', { name: 'Tutup' })[1])
    expect(confirm).toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('asks before discarding a typed draft on Escape', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(
      <RoomReservationModal room={{ id: 8, number: '201' }} periodMonths={1} onClose={onClose} onReserved={vi.fn()} />,
    )

    await user.type(screen.getByLabelText('Nama lengkap'), 'Ayu')
    await user.keyboard('{Escape}')
    expect(confirm).toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    confirm.mockReturnValue(true)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
    confirm.mockRestore()
  })
})
