import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import TenantRoomPage from './TenantRoomPage'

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

    expect(screen.getByRole('button', { name: 'Lihat Foto Awal' })).toBeInTheDocument()
    expect(screen.getByText('Belum ada foto')).toBeInTheDocument()

    expect(screen.getByText('Dapur')).toBeInTheDocument()
    expect(screen.getByText(/Jam malam 22\.00/)).toBeInTheDocument()
  })
})
