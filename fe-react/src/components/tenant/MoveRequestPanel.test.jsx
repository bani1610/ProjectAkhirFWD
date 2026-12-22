import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import MoveRequestPanel from './MoveRequestPanel'

const current = { room_number: '101', type_name: 'Non-AC', period_months: 1, price: 1000000 }
const roomAC = { id: 7, number: '202', floor: 2, type_name: 'AC', facilities: ['Kasur', 'Lemari', 'AC', 'Meja'], price: 1500000, price_difference: 500000 }
const roomTanpaHarga = { id: 8, number: '203', floor: 2, type_name: 'VIP', facilities: [], price: null, price_difference: null }
const payload = (requests, rooms = [roomAC, roomTanpaHarga]) => ({ data: { data: { requests, current, vacant_rooms: rooms } } })

describe('MoveRequestPanel', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('compares rooms on the tenant package and sends the chosen room', async () => {
    vi.spyOn(api, 'get')
      .mockResolvedValueOnce(payload([]))
      .mockResolvedValueOnce(payload([{ id: 1, status: 'pending', move_date: '2026-12-30', target_room: { number: '202' } }]))
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    render(<MoveRequestPanel />)

    await userEvent.click(await screen.findByRole('button', { name: 'Ajukan pindah kamar' }))
    expect(screen.getByText(/Kamar sekarang:/)).toHaveTextContent('Kamar 101, Non-AC · Rp1.000.000 per paket 1 bulan')
    expect(screen.getByText('+Rp500.000')).toBeInTheDocument()
    expect(screen.getByText('Kasur, Lemari, AC, +1 lainnya')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Kamar 203/ })).toBeDisabled()
    expect(screen.getByText('Belum ada harga paket 1 bulan untuk kamar ini')).toBeInTheDocument()

    const submit = screen.getByRole('button', { name: 'Kirim pengajuan' })
    await userEvent.type(screen.getByLabelText('Alasan pindah'), 'Butuh kamar lebih tenang')
    expect(submit).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: /Kamar 202/ }))
    await userEvent.click(submit)

    expect(post).toHaveBeenCalledWith('/tenant/room-move-requests', expect.objectContaining({
      target_room_id: 7,
      reason: 'Butuh kamar lebih tenang',
    }))
    expect(await screen.findByText(/sedang menunggu keputusan pemilik/)).toBeInTheDocument()
  })

  it('shows a rejection banner with the reason until the tenant dismisses it', async () => {
    const rejected = { id: 3, status: 'rejected', reject_reason: 'Kamar direnovasi', target_room: { number: '202' } }
    vi.spyOn(api, 'get').mockResolvedValue(payload([rejected]))
    const { unmount } = render(<MoveRequestPanel />)

    expect(await screen.findByText('Pengajuan pindah ke kamar 202 ditolak')).toBeInTheDocument()
    expect(screen.getByText('Alasan pemilik: Kamar direnovasi')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tutup pemberitahuan pengajuan pindah' }))
    expect(screen.queryByText('Pengajuan pindah ke kamar 202 ditolak')).not.toBeInTheDocument()

    unmount()
    render(<MoveRequestPanel />)
    expect(await screen.findByRole('button', { name: 'Ajukan pindah kamar' })).toBeInTheDocument()
    expect(screen.queryByText('Pengajuan pindah ke kamar 202 ditolak')).not.toBeInTheDocument()
  })

  it('confirms an approved move', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(payload([{ id: 4, status: 'approved', move_date: '2026-12-01', target_room: { number: '101' } }]))
    render(<MoveRequestPanel />)

    expect(await screen.findByText('Pengajuan pindah ke kamar 101 disetujui')).toBeInTheDocument()
    expect(screen.getByText(/Tarif kamar baru berlaku mulai tagihan berikutnya/)).toBeInTheDocument()
  })

  it('hides an older outcome behind a newer pending request, which the tenant can cancel', async () => {
    vi.spyOn(api, 'get')
      .mockResolvedValueOnce(payload([
        { id: 5, status: 'pending', move_date: '2026-12-30', target_room: { number: '203' } },
        { id: 4, status: 'approved', move_date: '2026-12-01', target_room: { number: '101' } },
      ]))
      .mockResolvedValue(payload([
        { id: 5, status: 'cancelled', move_date: '2026-12-30', target_room: { number: '203' } },
        { id: 4, status: 'approved', move_date: '2026-12-01', target_room: { number: '101' } },
      ]))
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    render(<MoveRequestPanel />)

    await userEvent.click(await screen.findByRole('button', { name: 'Batalkan pengajuan' }))
    expect(screen.queryByText('Pengajuan pindah ke kamar 101 disetujui')).not.toBeInTheDocument()
    expect(post).toHaveBeenCalledWith('/tenant/room-move-requests/5/cancel')
    expect(await screen.findByRole('button', { name: 'Ajukan pindah kamar' })).toBeInTheDocument()
    expect(screen.queryByText('Pengajuan pindah ke kamar 101 disetujui')).not.toBeInTheDocument()
  })
})
