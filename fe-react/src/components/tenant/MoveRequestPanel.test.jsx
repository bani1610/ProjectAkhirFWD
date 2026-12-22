import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import MoveRequestPanel from './MoveRequestPanel'

const room = { id: 7, number: '202', floor: 2, type_name: 'AC', prices: [{ period_months: 1, price: 1500000 }] }

describe('MoveRequestPanel', () => {
  afterEach(() => vi.restoreAllMocks())

  it('sends a move request with the chosen room, date, and reason', async () => {
    const get = vi.spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { data: { requests: [], vacant_rooms: [room] } } })
      .mockResolvedValueOnce({
        data: { data: { requests: [{ id: 1, status: 'pending', move_date: '2026-12-30', target_room: { number: '202' } }], vacant_rooms: [room] } },
      })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    render(<MoveRequestPanel />)

    await userEvent.click(await screen.findByRole('button', { name: 'Ajukan pindah kamar' }))
    expect(screen.getByRole('option', { name: /Kamar 202, lantai 2, AC \(Rp1\.500\.000\/bulan\)/ })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Alasan pindah'), 'Butuh kamar lebih tenang')
    await userEvent.click(screen.getByRole('button', { name: 'Kirim pengajuan' }))

    expect(post).toHaveBeenCalledWith('/tenant/room-move-requests', expect.objectContaining({
      target_room_id: 7,
      reason: 'Butuh kamar lebih tenang',
    }))
    expect(await screen.findByText(/sedang menunggu keputusan pemilik/)).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('lets the tenant cancel a pending request and shows the last rejection reason', async () => {
    vi.spyOn(api, 'get')
      .mockResolvedValueOnce({
        data: { data: { requests: [{ id: 3, status: 'pending', move_date: '2026-12-30', target_room: { number: '202' } }], vacant_rooms: [room] } },
      })
      .mockResolvedValueOnce({
        data: { data: { requests: [{ id: 3, status: 'rejected', reject_reason: 'Kamar direnovasi', target_room: { number: '202' } }], vacant_rooms: [room] } },
      })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    render(<MoveRequestPanel />)

    await userEvent.click(await screen.findByRole('button', { name: 'Batalkan pengajuan' }))

    expect(post).toHaveBeenCalledWith('/tenant/room-move-requests/3/cancel')
    expect(await screen.findByText(/Alasan pemilik: Kamar direnovasi/)).toBeInTheDocument()
  })
})
