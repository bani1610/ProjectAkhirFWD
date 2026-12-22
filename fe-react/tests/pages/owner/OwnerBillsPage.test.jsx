import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import OwnerBillsPage from '../../../src/pages/owner/OwnerBillsPage'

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
    await user.click(screen.getByRole('button', { name: 'Periksa bukti' }))
    expect(screen.getByRole('dialog', { name: 'Verifikasi bukti transfer' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Terima pembayaran' }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/owner/payments/501/verify', {
        decision: 'accept',
        reason: null,
      })
    })
    const invoiceRow = screen.getByRole('row', { name: /INV-2027-0042/ })
    expect(await within(invoiceRow).findByText('Lunas')).toBeVisible()
    expect(notify).toHaveBeenCalledWith(
      'Pembayaran diterima. Tagihan lunas dan kuitansi PDF sudah terbit.',
    )
    expect(get).toHaveBeenCalledTimes(2)
  })
})

describe('owner bills dialogs keep decisions and selections valid', () => {
  const unpaid = (id, number, amount) => ({
    ...pendingInvoice,
    id,
    number,
    amount,
    status: 'unpaid',
    payments: [],
  })

  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/owner/tagihan']}>
        <Routes>
          <Route path="/owner" element={<Outlet context={{ notify: vi.fn() }} />}>
            <Route path="tagihan" element={<OwnerBillsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('never sends a typed rejection reason with an acceptance', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { data: [pendingInvoice] } } })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true } })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Periksa bukti' }))
    expect(screen.queryByLabelText('Alasan penolakan')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Keputusan verifikasi'), 'rejected')
    await user.type(screen.getByLabelText('Alasan penolakan'), 'Nominal kurang')
    await user.selectOptions(screen.getByLabelText('Keputusan verifikasi'), 'approved')
    expect(screen.queryByLabelText('Alasan penolakan')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Terima pembayaran' }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/owner/payments/501/verify', { decision: 'accept', reason: null })
    })
  })

  it('shows a spinner while a receipt downloads', async () => {
    let failDownload
    vi.spyOn(api, 'get').mockImplementation((url) =>
      url.endsWith('/receipt')
        ? new Promise((_resolve, reject) => { failDownload = reject })
        : Promise.resolve({ data: { data: { data: [paidInvoice] } } }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Unduh kuitansi INV-2027-0042' }))
    const busy = screen.getByRole('button', { name: 'Mengunduh kuitansi INV-2027-0042' })
    expect(busy.querySelector('.animate-spin')).toBeInTheDocument()

    failDownload(new Error('Network Error'))
    expect(await screen.findByRole('button', { name: 'Unduh kuitansi INV-2027-0042' })).toHaveAttribute('aria-busy', 'false')
  })

  it('records a second cash payment against an invoice that is still unpaid', async () => {
    const first = unpaid(1, 'INV-A', 700000)
    const second = unpaid(2, 'INV-B', 900000)
    vi.spyOn(api, 'get')
      .mockResolvedValueOnce({ data: { data: { data: [first, second] } } })
      .mockResolvedValue({ data: { data: { data: [{ ...first, status: 'paid' }, second] } } })
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true } })
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('INV-A')
    await user.click(screen.getAllByRole('button', { name: 'Catat pembayaran tunai' })[0])
    await user.click(screen.getByRole('button', { name: 'Catat sebagai lunas' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect(post.mock.calls[0][0]).toBe('/owner/invoices/1/cash-payment')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await user.click(screen.getAllByRole('button', { name: 'Catat pembayaran tunai' })[0])
    await user.click(screen.getByRole('button', { name: 'Catat sebagai lunas' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    expect(post.mock.calls[1][0]).toBe('/owner/invoices/2/cash-payment')
    expect(post.mock.calls[1][1]).toMatchObject({ amount: 900000 })
  })
})
