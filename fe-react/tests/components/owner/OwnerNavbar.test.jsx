import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import OwnerNavbar from '../../../src/components/owner/OwnerNavbar';

function CurrentRoute() {
  const { pathname } = useLocation();

  return <span data-testid="current-route">{pathname}</span>;
}

describe('OwnerNavbar notifications', () => {
  it('navigates to the complaints page when a complaint notification is clicked', () => {
    render(
      <MemoryRouter initialEntries={['/owner/dashboard']}>
        <OwnerNavbar
          notifications={[
            { id: 1, type: 'complaint_created', title: 'Keluhan baru', body: 'Ada keluhan baru.' },
          ]}
        />
        <Routes>
          <Route path="*" element={<CurrentRoute />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }));
    fireEvent.click(screen.getByRole('button', { name: /Keluhan baru Ada keluhan baru/ }));

    expect(screen.getByTestId('current-route')).toHaveTextContent('/owner/keluhan');
  });
});
