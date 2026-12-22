import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import TenantRoomPage from '../../../src/pages/tenant/TenantRoomPage'

describe('tenant room page', () => {
  beforeEach(() => {
    localStorage.setItem('auth_token', 'tenant-token')
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        data: {
          occupancy: {
            room: { number: '201', floor: 2, type_name: 'AC' },
            start_date: '2026-01-01',
            active_until: '2026-11-14',
          },
          room_facilities: [
            {
              id: 1,
              name: 'Kasur',
              condition_status: 'good',
              note: null,
              photo_url: '/api/v1/files/room-facility-photo/1',
              recorded_at: '2026-01-01T00:00:00.000000Z',
            },
            {
              id: 2,
              name: 'Lemari',
              condition_status: 'damaged',
              note: 'Pintu lepas',
              photo_url: null,
              recorded_at: '2026-01-01T00:00:00.000000Z',
            },
          ],
          shared_facilities: [{ id: 9, name: 'Dapur' }],
          kost_rules: 'Jam malam 22.00\nTamu wajib lapor',
        },
      },
    })
  })

  it('shows the room, its inventory with conditions, shared facilities, and the kost rules', async () => {
    render(
      <MemoryRouter>
        <TenantRoomPage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'Kamar 201' })).toBeInTheDocument()
    expect(screen.getByText('Tipe AC, lantai 2')).toBeInTheDocument()

    expect(screen.getByText('Kasur')).toBeInTheDocument()
    expect(screen.getByText('Baik')).toBeInTheDocument()
    expect(screen.getByText('Lemari')).toBeInTheDocument()
    expect(screen.getByText('Rusak')).toBeInTheDocument()
    expect(screen.getByText('Pintu lepas')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: /Lihat foto awal/ })).toBeInTheDocument()
    expect(screen.getByText('Belum ada foto')).toBeInTheDocument()

    expect(screen.getByText('Dapur')).toBeInTheDocument()
    expect(screen.getByText(/Jam malam 22\.00/)).toBeInTheDocument()
  })
})

const roomPage = {
  occupancy: { room: { number: '101', floor: 1, type_name: 'Non-AC' }, start_date: '2026-11-01' },
  room_facilities: [],
  shared_facilities: [],
  kost_rules: '',
}
const current = { room_number: '101', type_name: 'Non-AC', period_months: 1, price: 1000000 }
const roomAC = { id: 7, number: '202', floor: 2, type_name: 'AC', facilities: ['Kasur', 'Lemari', 'AC', 'Meja'], price: 1500000, price_difference: 500000 }
const roomTanpaHarga = { id: 8, number: '203', floor: 2, type_name: 'VIP', facilities: [], price: null, price_difference: null }
const pending = (extra = {}) => ({
  id: 5, status: 'pending', move_date: '2099-12-30', created_at: '2026-12-20T03:00:00Z', reason: 'Butuh kamar lebih tenang',
  target_room: { number: '202', floor: 2 }, ...extra,
})

// Respons berurutan untuk /tenant/room-move-requests; /tenant/room selalu sama.
const mockApi = (...moves) => {
  const queue = moves.map((requests) => ({
    data: { data: { requests, current, vacant_rooms: Array.isArray(requests.rooms) ? requests.rooms : [roomAC, roomTanpaHarga] } },
  }))
  return vi.spyOn(api, 'get').mockImplementation((url) =>
    Promise.resolve(url === '/tenant/room' ? { data: { data: roomPage } } : queue.length > 1 ? queue.shift() : queue[0])
  )
}
const renderPage = () => render(<MemoryRouter><TenantRoomPage /></MemoryRouter>)

describe('pengajuan pindah kamar di halaman Kamar', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('auth_token', 'tenant-token')
  })
  afterEach(() => vi.restoreAllMocks())

  it('starts from the room header and shows the request summary after sending', async () => {
    mockApi([], [pending({ move_date: '2099-12-30' })])
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    renderPage()

    await screen.findByRole('heading', { name: 'Kamar 101' })
    expect(screen.queryByRole('heading', { name: 'Pindah kamar' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Ajukan pindah kamar' }))

    expect(screen.getByRole('heading', { name: 'Pindah kamar' })).toHaveFocus()
    expect(screen.getByText(/Kamar sekarang:/)).toHaveTextContent('Kamar 101, Non-AC · Rp1.000.000 per paket 1 bulan')
    expect(screen.getByText('+Rp500.000')).toBeInTheDocument()
    expect(screen.getByText('Kasur, Lemari, AC, +1 lainnya')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Kamar 203/ })).toBeDisabled()

    const submit = screen.getByRole('button', { name: 'Kirim pengajuan' })
    await userEvent.type(screen.getByLabelText('Alasan pindah'), 'Butuh kamar lebih tenang')
    expect(submit).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: /Kamar 202/ }))
    await userEvent.click(submit)

    expect(post).toHaveBeenCalledWith('/tenant/room-move-requests', expect.objectContaining({ target_room_id: 7 }))
    expect(await screen.findByText('Pengajuan terkirim ke pemilik kost.')).toBeInTheDocument()
    expect(screen.getByText('Menunggu keputusan pemilik')).toBeInTheDocument()
    expect(screen.getByText('Kamar 202, lantai 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajukan pindah kamar' })).not.toBeInTheDocument()
  })

  it('asks for confirmation before cancelling a pending request', async () => {
    mockApi([pending()], [])
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Batalkan pengajuan' }))
    expect(screen.getByText('Batalkan pengajuan ini?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tidak' }))
    expect(post).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Batalkan pengajuan' }))
    await userEvent.click(screen.getByRole('button', { name: 'Ya, batalkan' }))
    expect(post).toHaveBeenCalledWith('/tenant/room-move-requests/5/cancel')
    expect(await screen.findByRole('button', { name: 'Ajukan pindah kamar' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pindah kamar' })).not.toBeInTheDocument()
  })

  it('warns when the chosen move date has passed while waiting', async () => {
    mockApi([pending({ move_date: '2020-01-01' })])
    renderPage()

    expect(await screen.findByText(/Tanggal pindah yang Anda pilih sudah lewat/)).toBeInTheDocument()
  })

  it('shows a rejection banner until the tenant dismisses it', async () => {
    const rejected = { id: 3, status: 'rejected', reject_reason: 'Kamar direnovasi', target_room: { number: '202' } }
    mockApi([rejected])
    const { unmount } = renderPage()

    expect(await screen.findByText('Pengajuan pindah ke kamar 202 ditolak')).toBeInTheDocument()
    expect(screen.getByText('Alasan pemilik: Kamar direnovasi')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tutup pemberitahuan pengajuan pindah' }))
    expect(screen.queryByRole('heading', { name: 'Pindah kamar' })).not.toBeInTheDocument()

    unmount()
    renderPage()
    expect(await screen.findByRole('button', { name: 'Ajukan pindah kamar' })).toBeInTheDocument()
    expect(screen.queryByText('Pengajuan pindah ke kamar 202 ditolak')).not.toBeInTheDocument()
  })

  it('confirms an approved move', async () => {
    mockApi([{ id: 4, status: 'approved', move_date: '2026-12-01', target_room: { number: '101' } }])
    renderPage()

    expect(await screen.findByText('Pengajuan pindah ke kamar 101 disetujui')).toBeInTheDocument()
  })

  it('hides the request button when no vacant room can be chosen', async () => {
    const requests = []
    requests.rooms = [roomTanpaHarga]
    mockApi(requests)
    renderPage()

    await screen.findByRole('heading', { name: 'Kamar 101' })
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByRole('button', { name: 'Ajukan pindah kamar' })).not.toBeInTheDocument()
  })
})
