import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import MoveRequestsSection from './MoveRequestsSection'

const request = {
  id: 5,
  status: 'pending',
  move_date: '2026-12-30',
  reason: 'Butuh kamar lebih tenang',
  has_unpaid_invoices: true,
  user: { name: 'Rina' },
  occupancy: { room: { number: '101' } },
  target_room: { number: '202', status: 'vacant' },
}

describe('MoveRequestsSection', () => {
  afterEach(() => vi.restoreAllMocks())

  it('renders nothing when no request is pending', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [] } })
    const { container } = render(<MoveRequestsSection notify={vi.fn()} />)
    await vi.waitFor(() => expect(get).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('approves after confirmation and refreshes the tenant list', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({ data: { data: [request] } }).mockResolvedValue({ data: { data: [] } })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    const onChanged = vi.fn()
    render(<MoveRequestsSection notify={vi.fn()} onChanged={onChanged} />)

    expect(await screen.findByText('Masih ada tagihan yang belum lunas.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Setujui' }))
    await userEvent.click(screen.getByRole('button', { name: 'Setujui dan pindahkan' }))

    expect(post).toHaveBeenCalledWith('/owner/room-move-requests/5/approve')
    expect(onChanged).toHaveBeenCalled()
  })

  it('shows decided requests in a collapsed history', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        data: [{
          ...request,
          id: 6,
          status: 'rejected',
          reject_reason: 'Kamar direnovasi',
          decided_at: '2026-12-20T03:00:00Z',
          decider: { name: 'Pak Budi' },
        }],
      },
    })
    render(<MoveRequestsSection notify={vi.fn()} />)

    expect(await screen.findByText('Tidak ada pengajuan yang menunggu keputusan.')).toBeInTheDocument()
    expect(screen.getByText('Riwayat pengajuan (1)')).toBeInTheDocument()
    expect(screen.getByText(/Ditolak .* oleh Pak Budi/)).toBeInTheDocument()
    expect(screen.getByText('Alasan penolakan: Kamar direnovasi')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Setujui' })).not.toBeInTheDocument()
  })

  it('requires a reason before rejecting', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({ data: { data: [request] } }).mockResolvedValue({ data: { data: [] } })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    render(<MoveRequestsSection notify={vi.fn()} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Tolak' }))
    const submit = screen.getByRole('button', { name: 'Tolak pengajuan' })
    expect(submit).toBeDisabled()

    await userEvent.type(screen.getByLabelText('Alasan penolakan'), 'Kamar 202 direnovasi')
    await userEvent.click(submit)

    expect(post).toHaveBeenCalledWith('/owner/room-move-requests/5/reject', { reason: 'Kamar 202 direnovasi' })
  })
})
