import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import TenantDetailModal from '../../../src/components/owner/TenantDetailModal'

const tenant = { id: 9, name: 'Rina', phone: '081200000102', is_active: true, active_occupancy: null }
const moves = [
  {
    id: 6, status: 'rejected', move_date: '2026-12-22', created_at: '2026-12-20T03:00:00Z', decided_at: '2026-12-21T03:00:00Z',
    reason: 'Butuh kamar lebih tenang', reject_reason: 'Kamar direnovasi',
    decider: { name: 'Pak Budi' }, occupancy: { room: { number: '101' } }, target_room: { number: '202' },
  },
]

const mockApi = (moveRequests) =>
  vi.spyOn(api, 'get').mockImplementation((url) =>
    Promise.resolve({
      data: { data: url === '/owner/room-move-requests' ? moveRequests : url.endsWith('/history') ? [] : tenant },
    })
  )

describe('TenantDetailModal: pengajuan pindah', () => {
  afterEach(() => vi.restoreAllMocks())

  it('lists the tenant move requests with the decision and reasons', async () => {
    const get = mockApi(moves)
    render(<TenantDetailModal tenantId={9} notify={vi.fn()} onClose={vi.fn()} />)

    await userEvent.click(await screen.findByRole('button', { name: /Pengajuan pindah/ }))
    expect(get).toHaveBeenCalledWith('/owner/room-move-requests', { params: { user_id: 9 } })
    expect(screen.getByText('Ditolak')).toBeInTheDocument()
    expect(screen.getByText(/oleh Pak Budi/)).toBeInTheDocument()
    expect(screen.getByText('Alasan penolakan: Kamar direnovasi')).toBeInTheDocument()
  })

  it('hides the tab for tenants who never asked to move', async () => {
    mockApi([])
    render(<TenantDetailModal tenantId={9} notify={vi.fn()} onClose={vi.fn()} />)

    await screen.findByRole('button', { name: /Riwayat hunian/ })
    expect(screen.queryByRole('button', { name: /Pengajuan pindah/ })).not.toBeInTheDocument()
  })
})
