import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../src/lib/api'
import RoomReservationModal from '../../src/landing/RoomReservationModal'

const ROOM = { id: 7, number: '101' }
const BOOKING = {
  booking_code: 'BK-1',
  dp_amount: 500000,
  expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
  token: 'tok',
  client_key: 'key',
  snap_js_url: 'http://snap.test/snap.js',
}
const RELEASE_URL = '/reservations/BK-1/release'

describe('RoomReservationModal: kamar dilepas bila DP tidak dibayar', () => {
  let post
  let snapCallbacks
  let onReserved
  let onClose

  // releaseOk=false meniru server yang menolak (409) karena Midtrans sudah punya transaksi.
  const mockServer = ({ releaseOk }) => {
    post.mockImplementation(async (url) => {
      if (url === '/reservations') return { data: { data: BOOKING } }
      if (url === RELEASE_URL) {
        if (releaseOk) return { data: { data: null } }
        throw { response: { status: 409, data: { message: 'Reservasi ini tidak bisa diubah.' } } }
      }
      throw new Error(`request tak terduga: ${url}`)
    })
  }

  const openSnapFor = async () => {
    const user = userEvent.setup()
    render(<RoomReservationModal room={ROOM} periodMonths={1} onClose={onClose} onReserved={onReserved} />)
    await user.type(screen.getByLabelText('Nama lengkap'), 'Tamu Uji')
    await user.type(screen.getByLabelText('Nomor HP (WhatsApp)'), '081233344455')
    await user.type(screen.getByLabelText(/^Email/), 'tamu@example.test')
    await user.click(screen.getByRole('button', { name: /Bayar DP/ }))
    await waitFor(() => expect(snapCallbacks).toBeTruthy())
    expect(onReserved).toHaveBeenCalledWith(ROOM.id)
    expect(api.post).toHaveBeenCalledWith('/reservations', expect.objectContaining({ guest_email: 'tamu@example.test' }))
    return user
  }

  beforeEach(() => {
    snapCallbacks = null
    onReserved = vi.fn()
    onClose = vi.fn()
    post = vi.spyOn(api, 'post')
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { available: true } } })
    window.snap = { pay: (_token, callbacks) => { snapCallbacks = callbacks } }
  })

  afterEach(() => {
    delete window.snap
  })

  it('melepas kamar saat jendela Snap ditutup tanpa bayar', async () => {
    mockServer({ releaseOk: true })
    await openSnapFor()

    await act(async () => { await snapCallbacks.onClose() })

    expect(post).toHaveBeenCalledWith(RELEASE_URL)
    expect(onReserved).toHaveBeenLastCalledWith(ROOM.id, 'vacant')
    expect(screen.getByRole('button', { name: /Bayar DP/ })).toBeEnabled()
    expect(screen.getByText(/kamar dilepas lagi/)).toBeVisible()
  })

  it('melepas kamar saat Snap melaporkan pembayaran gagal', async () => {
    mockServer({ releaseOk: true })
    await openSnapFor()

    await act(async () => { await snapCallbacks.onError() })

    expect(onReserved).toHaveBeenLastCalledWith(ROOM.id, 'vacant')
    expect(screen.getByRole('button', { name: /Bayar DP/ })).toBeEnabled()
  })

  it('tetap menahan kamar bila server menolak pelepasan (Midtrans sudah punya transaksi)', async () => {
    mockServer({ releaseOk: false })
    await openSnapFor()

    await act(async () => { await snapCallbacks.onClose() })

    expect(onReserved).not.toHaveBeenCalledWith(ROOM.id, 'vacant')
    expect(screen.getByRole('button', { name: /Lanjutkan pembayaran/ })).toBeEnabled()
  })

  it('melepas kamar saat modal ditutup sebelum DP dibayar, tanpa konfirmasi', async () => {
    mockServer({ releaseOk: true })
    const confirm = vi.spyOn(window, 'confirm')
    const user = await openSnapFor()
    await act(async () => { snapCallbacks.onPending() })

    await user.click(screen.getAllByRole('button', { name: 'Tutup' })[0])

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledWith(RELEASE_URL)
    expect(onReserved).toHaveBeenLastCalledWith(ROOM.id, 'vacant')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('bertanya dulu saat menutup modal bila pembayaran sudah dimulai (pelepasan ditolak)', async () => {
    mockServer({ releaseOk: false })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const user = await openSnapFor()
    await act(async () => { snapCallbacks.onPending() })

    await user.click(screen.getAllByRole('button', { name: 'Tutup' })[0])
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(confirm.mock.calls[0][0]).toMatch(/tetap ditahan/)
    expect(onClose).not.toHaveBeenCalled()

    await user.click(screen.getAllByRole('button', { name: 'Tutup' })[0])
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onReserved).not.toHaveBeenCalledWith(ROOM.id, 'vacant')
  })
})
