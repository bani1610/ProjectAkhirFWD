import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import Login from '../../../src/pages/auth/Login'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/owner/dashboard" element={<h1>Owner dashboard</h1>} />
        <Route path="/penghuni/dashboard" element={<h1>Dashboard penyewa</h1>} />
        <Route path="/change-password" element={<h1>Ganti kata sandi</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('login flow', () => {
  let post

  beforeEach(() => {
    post = vi.spyOn(api, 'post')
  })

  it('stores the owner session and opens the owner dashboard', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({
      data: {
        data: {
          token: 'owner-token',
          user: { id: 1, role: 'owner', must_change_password: false },
        },
      },
    })
    renderLogin()

    await user.type(screen.getByLabelText('Nomor HP'), '081200000001')
    await user.type(screen.getByLabelText('Kata sandi'), 'password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByRole('heading', { name: 'Owner dashboard' })).toBeVisible()
    expect(post).toHaveBeenCalledWith('/auth/login', {
      phone: '081200000001',
      password: 'password',
    })
    expect(localStorage.getItem('auth_token')).toBe('owner-token')
  })

  it('routes tenant accounts to the tenant dashboard', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({
      data: {
        data: {
          token: 'tenant-token',
          user: { id: 2, role: 'tenant', must_change_password: false },
        },
      },
    })
    renderLogin()

    await user.type(screen.getByLabelText('Nomor HP'), '081311110001')
    await user.type(screen.getByLabelText('Kata sandi'), 'password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByRole('heading', { name: 'Dashboard penyewa' })).toBeVisible()
    expect(localStorage.getItem('auth_token')).toBe('tenant-token')
  })

  it('requires a first-time tenant to change password before entering the dashboard', async () => {
    const user = userEvent.setup()
    post.mockResolvedValue({
      data: {
        data: {
          token: 'new-tenant-token',
          user: { id: 2, role: 'tenant', must_change_password: true },
        },
      },
    })
    renderLogin()

    await user.type(screen.getByLabelText('Nomor HP'), '081311110001')
    await user.type(screen.getByLabelText('Kata sandi'), 'temporary-password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByRole('heading', { name: 'Ganti kata sandi' })).toBeVisible()
  })

  it('shows the API error and re-enables submit after failed login', async () => {
    const user = userEvent.setup()
    post.mockRejectedValue({
      response: {
        status: 401,
        data: { code: 'INVALID_CREDENTIALS', message: 'Nomor telepon atau password salah.' },
      },
    })
    renderLogin()

    await user.type(screen.getByLabelText('Nomor HP'), '081200000001')
    await user.type(screen.getByLabelText('Kata sandi'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByText(/Nomor HP atau kata sandi salah\./)).toBeVisible()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled()
    })
  })

  it('keeps the lockout message and disables submit until the lock ends', async () => {
    const user = userEvent.setup()
    const pad = (n) => String(n).padStart(2, '0')
    const until = new Date(Date.now() + 15 * 60 * 1000)
    // Format backend: toDateTimeString() tanpa zona waktu.
    const lockedUntil = `${until.getFullYear()}-${pad(until.getMonth() + 1)}-${pad(until.getDate())} ${pad(until.getHours())}:${pad(until.getMinutes())}:${pad(until.getSeconds())}`
    post.mockRejectedValue({
      response: { status: 423, data: { code: 'ACCOUNT_LOCKED', meta: { locked_until: lockedUntil } } },
    })
    renderLogin()

    await user.type(screen.getByLabelText('Nomor HP'), '081200000001')
    await user.type(screen.getByLabelText('Kata sandi'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Akun dikunci sementara.*Coba lagi setelah pukul \d{2}\.\d{2}\. Lupa kata sandi\?/)
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled()
  })

  it('does not blame the credentials when the server cannot be reached', async () => {
    const user = userEvent.setup()
    post.mockRejectedValue(new Error('Network Error'))
    renderLogin()

    await user.type(screen.getByLabelText('Nomor HP'), '081200000001')
    await user.type(screen.getByLabelText('Kata sandi'), 'any-password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Tidak dapat terhubung ke server.')
  })

  it('does not submit when required credentials are empty', async () => {
    const user = userEvent.setup()
    renderLogin()
    const phone = screen.getByLabelText('Nomor HP')

    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(phone).toBeInvalid()
    expect(post).not.toHaveBeenCalled()
  })
})
