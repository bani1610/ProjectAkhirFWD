import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../lib/api'
import TenantBillsPage from './TenantBillsPage'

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
        return Promise.resolve({ data: { data: { bank: null } } })
      }

      return Promise.resolve({ data: { data: [invoice] } })
    })
    post = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true } })
  })

  afterEach(() => {
    delete window.snap
  })

  it('uploads proof for the selected invoice and changes its status to pending verification', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { container } = render(
      <MemoryRouter>
        <TenantBillsPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('INV-2027-0042')).toBeVisible()
    // Setelah unggah, backend mengembalikan tagihan berstatus menunggu verifikasi.
    get.mockImplementation((url) => {
      if (url === '/tenant/dashboard') {
        return Promise.resolve({ data: { data: { bank: null } } })
      }

      return Promise.resolve({
        data: { data: [{ ...invoice, status: 'pending_verification' }] },
      })
    })
    await user.click(screen.getByRole('button', { name: /Unggah bukti transfer/ }))

    const file = new File(['transfer proof'], 'transfer.jpg', { type: 'image/jpeg' })
    const proofInput = container.querySelector('input[type="file"]')
    await user.upload(proofInput, file)
    expect(proofInput.files).toHaveLength(1)
    expect(proofInput.files[0]).toBe(file)
    fireEvent.change(proofInput, { target: { files: [file] } })
    fireEvent.submit(container.querySelector('form'))

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith(
        '/tenant/invoices/42/payments',
        expect.any(FormData),
        expect.objectContaining({
          headers: { 'Content-Type': 'multipart/form-data' },
        }),
      )
    })
    const formData = post.mock.calls[0][1]
    expect(formData.get('amount')).toBe('1500000')
    expect(formData.get('proof')).toBe(file)
    expect(await screen.findByText('Menunggu verifikasi')).toBeVisible()
    expect(
      screen.getByText(/Bukti transfer terkirim dan menunggu verifikasi pemilik/),
    ).toBeVisible()
    // Tombol pemicu sudah hilang, jadi fokus pindah ke pesan hasil.
    expect(screen.getByText(/Bukti transfer terkirim dan menunggu verifikasi pemilik/)).toHaveFocus()
    expect(get).toHaveBeenCalledWith('/tenant/invoices')
  })

  it('rejects a proof file larger than 5 MB before sending it', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { container } = render(
      <MemoryRouter>
        <TenantBillsPage />
      </MemoryRouter>,
    )

    await screen.findByText('INV-2027-0042')
    await user.click(screen.getByRole('button', { name: /Unggah bukti transfer/ }))

    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'besar.jpg', {
      type: 'image/jpeg',
    })
    const proofInput = container.querySelector('input[type="file"]')
    fireEvent.change(proofInput, { target: { files: [oversized] } })

    expect(screen.getByText(/Ukuran file bukti maksimal 5 MB/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Kirim bukti transfer' })).toBeDisabled()

    fireEvent.submit(container.querySelector('form'))
    expect(post).not.toHaveBeenCalled()
  })

  it('moves focus into the upload dialog and returns it to the opener on Escape', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <TenantBillsPage />
      </MemoryRouter>,
    )

    await screen.findByText('INV-2027-0042')
    const opener = screen.getByRole('button', { name: /Unggah bukti transfer/ })
    await user.click(opener)

    const dialog = screen.getByRole('dialog', { name: 'Unggah bukti transfer' })
    expect(dialog).toHaveFocus()
    // Default tanggal transfer memakai tanggal lokal, bukan UTC.
    const now = new Date()
    const local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    expect(screen.getByLabelText('Tanggal transfer')).toHaveValue(local)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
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
})
