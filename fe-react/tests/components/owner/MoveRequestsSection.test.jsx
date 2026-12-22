import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import MoveRequestsSection from '../../../src/components/owner/MoveRequestsSection'

const request = {
  id: 5,
  status: 'pending',
  move_date: '2026-12-30',
  reason: 'Butuh kamar lebih tenang',
  created_at: '2026-12-20T03:00:00Z',
  has_unpaid_invoices: true,
  unpaid_amount: 1600000,
  period_months: 1,
  current_price: 1000000,
  target_price: 1500000,
  user: { name: 'Rina' },
  occupancy: { rent_credit_balance: 200000, room: { number: '101', floor: 1, room_type: { name: 'Non-AC' } } },
  target_room: { number: '202', floor: 2, status: 'vacant', room_type: { name: 'AC' } },
}

describe('MoveRequestsSection', () => {
  afterEach(() => vi.restoreAllMocks())

  it('renders nothing when no request is pending', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [] } })
    const { container } = render(<MoveRequestsSection notify={vi.fn()} />, { wrapper: MemoryRouter })
    await vi.waitFor(() => expect(get).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('approves after confirmation and refreshes the tenant list', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({ data: { data: [request] } }).mockResolvedValue({ data: { data: [] } })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    const onChanged = vi.fn()
    render(<MoveRequestsSection notify={vi.fn()} onChanged={onChanged} />, { wrapper: MemoryRouter })

    expect(await screen.findByText('Sisa tagihan Rp1.600.000')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lihat tagihan' })).toHaveAttribute('href', '/owner/tagihan')
    expect(screen.getByText('Saldo sewa Rp200.000 ikut pindah ke kamar baru.')).toBeInTheDocument()
    expect(screen.getByText('Rp1.000.000 / 1 bulan')).toBeInTheDocument()
    expect(screen.getByText('+Rp500.000')).toBeInTheDocument()

    expect(screen.getByText('Menunggu keputusan Anda')).toBeInTheDocument()
    expect(screen.getByText('Kamar 202 masih kosong.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Setujui pindah' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Rina tercatat di kamar 202 mulai 30 Des 2026.')
    expect(dialog).toHaveTextContent('Kamar 101 menjadi kosong')
    expect(dialog).toHaveTextContent('Tagihan berikutnya Rp1.500.000 per 1 bulan (sebelumnya Rp1.000.000).')
    expect(dialog).toHaveTextContent('Sisa tagihan Rp1.600.000 tetap tercatat')
    await userEvent.click(screen.getByRole('button', { name: 'Setujui dan pindahkan' }))

    expect(post).toHaveBeenCalledWith('/owner/room-move-requests/5/approve')
    expect(onChanged).toHaveBeenCalled()
  })

  it('only asks the API for pending requests', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [] } })
    render(<MoveRequestsSection notify={vi.fn()} />, { wrapper: MemoryRouter })
    await vi.waitFor(() => expect(get).toHaveBeenCalledWith('/owner/room-move-requests', { params: { status: 'pending' } }))
  })

  it('requires a reason before rejecting', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({ data: { data: [request] } }).mockResolvedValue({ data: { data: [] } })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    const onChanged = vi.fn()
    render(<MoveRequestsSection notify={vi.fn()} onChanged={onChanged} />, { wrapper: MemoryRouter })

    await userEvent.click(await screen.findByRole('button', { name: 'Tolak' }))
    const submit = screen.getByRole('button', { name: 'Tolak pengajuan' })
    expect(submit).toBeDisabled()

    await userEvent.type(screen.getByLabelText('Alasan penolakan'), 'Kamar 202 direnovasi')
    await userEvent.click(submit)

    expect(post).toHaveBeenCalledWith('/owner/room-move-requests/5/reject', { reason: 'Kamar 202 direnovasi' })
    expect(onChanged).toHaveBeenCalled()
  })

  it('fills the reason from a quick option', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce({ data: { data: [request] } }).mockResolvedValue({ data: { data: [] } })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    render(<MoveRequestsSection notify={vi.fn()} onChanged={vi.fn()} />, { wrapper: MemoryRouter })

    await userEvent.click(await screen.findByRole('button', { name: 'Tolak' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mohon lunasi tagihan yang tertunggak terlebih dahulu.' }))
    expect(screen.getByLabelText('Alasan penolakan')).toHaveValue('Mohon lunasi tagihan yang tertunggak terlebih dahulu.')
    await userEvent.click(screen.getByRole('button', { name: 'Tolak pengajuan' }))

    expect(post).toHaveBeenCalledWith('/owner/room-move-requests/5/reject', {
      reason: 'Mohon lunasi tagihan yang tertunggak terlebih dahulu.',
    })
  })

  it('blocks approval when the target room is no longer vacant', async () => {
    const taken = { ...request, unpaid_amount: 0, target_room: { ...request.target_room, status: 'occupied' } }
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [taken] } })
    render(<MoveRequestsSection notify={vi.fn()} />, { wrapper: MemoryRouter })

    expect(await screen.findByText('Kamar 202 sudah terisi.')).toBeInTheDocument()
    expect(screen.getByText('Tidak ada tagihan yang belum lunas.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Setujui pindah' })).toBeDisabled()
  })
})
