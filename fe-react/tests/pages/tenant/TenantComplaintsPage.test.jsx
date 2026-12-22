import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../src/lib/api'
import TenantComplaintsPage from '../../../src/pages/tenant/TenantComplaintsPage'

const complaint = {
  id: 7,
  status: 'in_progress',
  urgency: 'normal',
  title: 'Kipas berbunyi',
  description: 'Berbunyi keras saat dinyalakan.',
  created_at: '2026-12-10T03:00:00Z',
  photos: [],
  comments: [],
}

describe('tenant complaint replies', () => {
  beforeEach(() => {
    localStorage.setItem('auth_token', 'tenant-token')
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { complaints: [complaint], facilities: [] } } })
  })

  it('sends a reply only once when the form is submitted twice in a row', async () => {
    let finish
    const post = vi.spyOn(api, 'post').mockReturnValue(new Promise((resolve) => { finish = resolve }))
    render(
      <MemoryRouter>
        <TenantComplaintsPage />
      </MemoryRouter>,
    )

    const input = await screen.findByLabelText('Balasan untuk keluhan Kipas berbunyi')
    fireEvent.change(input, { target: { value: 'Masih berbunyi' } })
    fireEvent.submit(input.closest('form'))
    fireEvent.submit(input.closest('form'))

    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/complaints/7/comments', { body: 'Masih berbunyi' })

    finish({ data: { data: { id: 1, author: 'Sari', role: 'tenant', body: 'Masih berbunyi', created_at: '2026-12-14T07:05:00Z' } } })
    expect(await screen.findByText('Balasan terkirim.')).toBeInTheDocument()
    // AUDIT-018: komentar menampilkan jam dalam WIB (07.05 UTC = 14.05 WIB).
    expect(screen.getByText(/14\.05 WIB/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kirim' })).toBeEnabled())
  })

  it('treats a dropped connection as success when the complaint was actually saved', async () => {
    const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('Network Error'))
    render(
      <MemoryRouter>
        <TenantComplaintsPage />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Buat keluhan' }))
    fireEvent.change(screen.getByLabelText('Kategori'), { target: { value: 'other' } })
    fireEvent.change(screen.getByLabelText('Judul keluhan (singkat)'), { target: { value: 'Lampu mati' } })
    fireEvent.change(screen.getByLabelText('Ceritakan masalahnya'), { target: { value: 'Lampu kamar mandi mati.' } })
    fireEvent.change(screen.getByLabelText('Foto (wajib, 1–3)'), {
      target: { files: [new File(['x'], 'foto.jpg', { type: 'image/jpeg' })] },
    })

    // Server sempat menyimpan keluhan meski jawabannya tidak sampai ke browser.
    const saved = { ...complaint, id: 8, status: 'submitted', title: 'Lampu mati', description: 'Lampu kamar mandi mati.', created_at: new Date().toISOString() }
    api.get.mockResolvedValue({ data: { data: { complaints: [saved, complaint], facilities: [] } } })

    fireEvent.submit(screen.getByLabelText('Judul keluhan (singkat)').closest('form'))

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(/Keluhan terkirim/)).toBeInTheDocument()
    expect(screen.queryByText(/belum dapat dikirim/)).not.toBeInTheDocument()
  })
})
