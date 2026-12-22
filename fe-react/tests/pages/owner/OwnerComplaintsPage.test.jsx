import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../src/lib/api';
import OwnerComplaintsPage from '../../../src/pages/owner/OwnerComplaintsPage';

vi.mock('../../../src/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
  openFile: vi.fn(),
}));

const complaints = [
  {
    id: 1,
    title: 'WiFi lantai dua lambat',
    description: 'Koneksi sering terputus di kamar.',
    category: 'other',
    urgency: 'emergency',
    status: 'submitted',
    created_at: '2026-12-01T10:00:00Z',
    room: { number: '102' },
    user: { name: 'Andi Pratama' },
    photos: [],
  },
  {
    id: 2,
    title: 'Lampu kamar sudah diganti',
    description: 'Sudah selesai dan disetujui penghuni.',
    category: 'damage',
    urgency: 'normal',
    status: 'confirmed',
    created_at: '2026-11-28T10:00:00Z',
    room: { number: '201' },
    user: { name: 'Siti Rahmawati' },
    photos: [],
  },
];

function renderPage() {
  return render(
    <MemoryRouter>
      <OwnerComplaintsPage />
    </MemoryRouter>,
  );
}

describe('OwnerComplaintsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((path) => Promise.resolve({
      data: { data: path === '/owner/complaints' ? complaints : [] },
    }));
  });

  it('searches and filters tickets while keeping the ticket details visible', async () => {
    renderPage();

    expect(await screen.findByText('WiFi lantai dua lambat')).toBeInTheDocument();
    expect(screen.getByText('Lampu kamar sudah diganti')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Cari keluhan' }), {
      target: { value: 'andi' },
    });

    expect(screen.getByText('WiFi lantai dua lambat')).toBeInTheDocument();
    expect(screen.queryByText('Lampu kamar sudah diganti')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Cari keluhan' }), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Selesai/ }));

    expect(screen.getByText('Lampu kamar sudah diganti')).toBeInTheDocument();
    expect(screen.queryByText('WiFi lantai dua lambat')).not.toBeInTheDocument();
  });

  it('opens a ticket with the next clear handling step', async () => {
    renderPage();

    const ticketTitle = await screen.findByText('WiFi lantai dua lambat');
    const ticketCard = ticketTitle.closest('article');
    fireEvent.click(within(ticketCard).getByRole('button', { name: 'Tinjau dan tangani' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Status penanganan' })).toHaveValue('accepted');
    expect(screen.getByRole('button', { name: 'Simpan perubahan status' })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Status penanganan' }), {
      target: { value: 'resolved' },
    });
    expect(screen.getByRole('button', { name: 'Selesaikan dan beri kabar' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Catatan penyebab' })).toBeEnabled();
  });
});
