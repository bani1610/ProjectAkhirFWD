import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import TenantDashboardPage from './TenantDashboardPage'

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
})
