import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import TenantDashboardPage from '../../../src/pages/tenant/TenantDashboardPage'

describe('tenant dashboard', () => {
  beforeEach(() => {
    localStorage.setItem('auth_token', 'tenant-token')
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        data: {
          user: { name: 'Budi' },
          occupancy: {
            room: { number: '2', floor: 1, type_name: 'AC' },
            active_until: '2026-11-09T17:00:00.000000Z',
            next_period_months: 6,
            rent_credit_balance: 0,
          },
          active_invoice: {
            number: 'INV-2026-0042',
            period_start: '2026-11-09T17:00:00.000000Z',
            period_end: '2027-05-08T17:00:00.000000Z',
            period_months: 6,
            amount: 6_000_000,
            outstanding_amount: 5_500_000,
            due_date: '2026-11-09T17:00:00.000000Z',
            status: 'unpaid',
          },
          prices: [],
          open_complaints_count: 0,
        },
      },
    })
  })

  it('shows readable local dates and avoids the obsolete deposit label', async () => {
    render(
      <MemoryRouter>
        <TenantDashboardPage />
      </MemoryRouter>,
    )

    expect(await screen.findAllByText('9 November 2026')).toHaveLength(2)
    expect(screen.queryByText(/2026-11-09T/)).not.toBeInTheDocument()
    expect(screen.queryByText(/deposit/i)).not.toBeInTheDocument()
  })

  it('shows period options from the room type prices and counts the tenant complaints', async () => {
    const dashboard = (await api.get('/tenant/dashboard')).data
    api.get.mockImplementation((url) => {
      if (url === '/room-types') {
        return Promise.resolve({
          data: {
            data: [
              { id: 1, name: 'AC', prices: [
                { period_months: 1, price: 1_500_000 },
                { period_months: 6, price: 8_400_000 },
                { period_months: 12, price: 16_200_000 },
              ] },
              { id: 2, name: 'Non AC', prices: [{ period_months: 1, price: 1_000_000 }] },
            ],
          },
        })
      }
      if (url === '/tenant/complaints') {
        return Promise.resolve({
          data: {
            data: {
              complaints: [
                { id: 1, status: 'submitted' },
                { id: 2, status: 'in_progress' },
                { id: 3, status: 'confirmed' },
              ],
            },
          },
        })
      }
      return Promise.resolve({ data: { data: { ...dashboard.data, prices: undefined, open_complaints_count: undefined } } })
    })

    render(
      <MemoryRouter>
        <TenantDashboardPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('12 bulan')).toBeInTheDocument()
    expect(screen.getByText('2 keluhan')).toBeInTheDocument()
    expect(screen.getByText(/Total 3 keluhan/)).toBeInTheDocument()
  })

  it('marks the saved period and only enables saving after a different choice', async () => {
    const dashboard = (await api.get('/tenant/dashboard')).data
    api.get.mockResolvedValue({
      data: { data: { ...dashboard.data, prices: [
        { period_months: 1, price: 1_000_000 },
        { period_months: 6, price: 5_700_000 },
        { period_months: 12, price: 11_000_000 },
      ] } },
    })
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { data: { next_period_months: 12 } } })

    render(
      <MemoryRouter>
        <TenantDashboardPage />
      </MemoryRouter>,
    )

    const save = await screen.findByRole('button', { name: 'Simpan lama sewa' })
    expect(screen.getByRole('button', { name: /6 bulan.*Tersimpan/ })).toBeInTheDocument()
    expect(save).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /12 bulan/ }))
    expect(save).toBeEnabled()
    fireEvent.click(save)

    expect(patch).toHaveBeenCalledWith('/tenant/occupancy/next-period', { next_period_months: 12 })
    expect(await screen.findByRole('button', { name: /12 bulan.*Tersimpan/ })).toBeInTheDocument()
    expect(screen.getByText(/Pemilik kost sudah diberi tahu/)).toBeInTheDocument()
  })
})
