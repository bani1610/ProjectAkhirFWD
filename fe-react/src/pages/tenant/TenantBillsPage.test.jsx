import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

  it('uploads proof for the selected invoice and changes its status to pending verification', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const { container } = render(
      <MemoryRouter>
        <TenantBillsPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('INV-2027-0042')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Upload Bukti Transfer' }))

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
    expect(await screen.findByText('Menunggu Verifikasi')).toBeVisible()
    expect(
      screen.getByText('Bukti transfer berhasil diunggah. Status berubah menjadi Menunggu Verifikasi.'),
    ).toBeVisible()
    expect(get).toHaveBeenCalledWith('/tenant/invoices')
  })
})
