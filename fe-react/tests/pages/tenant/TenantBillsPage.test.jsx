import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import TenantBillsPage from '../../../src/pages/tenant/TenantBillsPage'

const invoice = {
  id: 42,
  number: 'INV-2027-0042',
  amount: 1500000,
  status: 'unpaid',
  period_months: 1,
  period_start: '2027-03-01',
  period_end: '2027-03-31',
  due_date: '2027-03-05',
  payments: [],
}

describe('tenant payment flow', () => {
  let get
  let post

  beforeEach(() => {
    localStorage.setItem('auth_token', 'tenant-token')
    get = vi.spyOn(api, 'get').mockImplementation((url) => {
      if (url === '/tenant/dashboard') {
        return Promise.resolve({ data: { data: {} } })
      }

      return Promise.resolve({ data: { data: [invoice] } })
    })
    post = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true } })
  })

  afterEach(() => {
    delete window.snap
  })

  it('offers online payment only, without a transfer proof upload', async () => {
    render(
      <MemoryRouter>
        <TenantBillsPage />
      </MemoryRouter>,
    )

    await screen.findByText('INV-2027-0042')
    expect(screen.getByRole('button', { name: /Bayar online/ })).toBeVisible()
    expect(screen.queryByRole('button', { name: /Unggah bukti transfer/ })).not.toBeInTheDocument()
    expect(get).not.toHaveBeenCalledWith('/tenant/dashboard')
  })

  it('opens Snap and syncs the gateway status after a successful payment', async () => {
    const user = userEvent.setup({ applyAccept: false })
    post.mockImplementation((url) => {
      if (url === '/tenant/invoices/42/snap-token') {
        return Promise.resolve({
          data: {
            data: {
              payment_id: 77,
              token: 'snap-token',
              client_key: 'client-key',
              snap_js_url: 'https://app.sandbox.midtrans.com/snap/snap.js',
            },
          },
        })
      }

      if (url === '/tenant/payments/77/sync') {
        return Promise.resolve({ data: { data: { payment: { status: 'approved' }, paid: true } } })
      }

      return Promise.resolve({ data: { success: true } })
    })
    window.snap = {
      pay: vi.fn((_token, callbacks) => callbacks.onSuccess()),
    }

    render(
      <MemoryRouter>
        <TenantBillsPage />
      </MemoryRouter>,
    )

    await screen.findByText('INV-2027-0042')
    await user.click(screen.getByRole('button', { name: /Bayar online/ }))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/tenant/invoices/42/snap-token')
      expect(window.snap.pay).toHaveBeenCalledWith('snap-token', expect.any(Object))
      expect(post).toHaveBeenCalledWith('/tenant/payments/77/sync')
    })

    expect(await screen.findByText('Pembayaran online berhasil. Tagihan sudah lunas.')).toBeVisible()
  })

  it('shows a spinner on the clicked receipt button only, until the download settles', async () => {
    const user = userEvent.setup()
    const paid = (id, number) => ({ ...invoice, id, number, status: 'paid', payments: [{ id: id * 10, status: 'approved' }] })
    let failDownload
    get.mockImplementation((url) =>
      url.endsWith('/receipt')
        ? new Promise((_resolve, reject) => { failDownload = reject })
        : Promise.resolve({ data: { data: [paid(1, 'INV-A'), paid(2, 'INV-B')] } }),
    )
    render(
      <MemoryRouter>
        <TenantBillsPage />
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: 'Unduh kuitansi PDF INV-A' }))
    const busy = screen.getByRole('button', { name: 'Mengunduh kuitansi INV-A' })
    expect(busy).toHaveAttribute('aria-busy', 'true')
    expect(busy.querySelector('.animate-spin')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unduh kuitansi PDF INV-B' })).toHaveAttribute('aria-busy', 'false')

    await user.click(busy)
    expect(get.mock.calls.filter(([url]) => url.endsWith('/receipt'))).toHaveLength(1)

    failDownload(new Error('Network Error'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Kuitansi INV-A belum dapat diunduh.')
    expect(screen.getByRole('button', { name: 'Unduh kuitansi PDF INV-A' })).toHaveAttribute('aria-busy', 'false')
  })
})
