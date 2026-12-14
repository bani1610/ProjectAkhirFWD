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
    await user.type(screen.getByLabelText('Nomor WhatsApp'), '081234567890')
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
  })
})
