import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import OwnerBillsPage from './OwnerBillsPage'

const pendingInvoice = {
  id: 42,
  number: 'INV-2027-0042',
  amount: 1500000,
  status: 'pending_verification',
  period_months: 1,
  period_start: '2027-03-01',
  period_end: '2027-03-31',
  due_date: '2027-03-05',
  occupancy: {
    user: { name: 'Budi Santoso' },
    room: { number: '101', room_type: { name: 'AC' } },
  },
  payments: [{ id: 501, status: 'pending', paid_at: '2027-03-04' }],
}

const paidInvoice = {
  ...pendingInvoice,
  status: 'paid',
  payments: [{ id: 501, status: 'approved', paid_at: '2027-03-04' }],
}

describe('owner payment verification flow', () => {
  let get
  let post
  let notify

  beforeEach(() => {
    get = vi.spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { data: { data: [pendingInvoice] } } })
      .mockResolvedValueOnce({ data: { data: { data: [paidInvoice] } } })
    post = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true } })
    notify = vi.fn()
  })

  it('accepts a tenant transfer and refreshes the invoice as paid', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/owner/tagihan']}>
        <Routes>
          <Route path="/owner" element={<Outlet context={{ notify }} />}>
            <Route path="tagihan" element={<OwnerBillsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('INV-2027-0042')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Periksa Bukti' }))
    expect(screen.getByRole('dialog', { name: 'Verifikasi bukti transfer' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Simpan Verifikasi' }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/owner/payments/501/verify', {
        decision: 'accept',
        reason: null,
      })
    })
    const invoiceRow = screen.getByRole('row', { name: /INV-2027-0042/ })
    expect(await within(invoiceRow).findByText('Lunas')).toBeVisible()
    expect(notify).toHaveBeenCalledWith(
      'Bukti transfer disetujui! Tagihan menjadi Lunas dan kuitansi PDF otomatis terbit.',
    )
    expect(get).toHaveBeenCalledTimes(2)
  })
})
