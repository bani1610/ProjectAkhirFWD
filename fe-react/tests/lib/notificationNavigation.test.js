import { describe, expect, it } from 'vitest';
import { getNotificationPath } from '../../src/lib/notificationNavigation';

describe('getNotificationPath', () => {
  it('routes owner complaint and payment notifications to the related pages', () => {
    expect(getNotificationPath('complaint_created', 'owner')).toBe('/owner/keluhan');
    expect(getNotificationPath('payment_submitted', 'owner')).toBe('/owner/tagihan');
    expect(getNotificationPath('invoice_overdue', 'owner')).toBe('/owner/tagihan');
    expect(getNotificationPath('reservation_paid', 'owner')).toBe('/owner/penghuni');
    expect(getNotificationPath('occupancy_period', 'owner')).toBe('/owner/penghuni');
  });

  it('routes tenant notifications and falls back to the role dashboard', () => {
    expect(getNotificationPath('complaint_status', 'tenant')).toBe('/penghuni/keluhan');
    expect(getNotificationPath('invoice_issued', 'tenant')).toBe('/penghuni/tagihan');
    expect(getNotificationPath('account_update', 'tenant')).toBe('/penghuni/dashboard');
    expect(getNotificationPath('occupancy_move_rejected', 'tenant')).toBe('/penghuni/kamar');
    expect(getNotificationPath('occupancy_move_request', 'owner')).toBe('/owner/penghuni');
  });

  it('adds a deep link anchor from notification context', () => {
    expect(
      getNotificationPath('complaint_created', 'owner', { data: { complaint_id: 6 } })
    ).toBe('/owner/keluhan#complaint-6');
    expect(
      getNotificationPath('payment_rejected', 'tenant', {
        data: { payment_id: 9, invoice_id: 4 },
      })
    ).toBe('/penghuni/tagihan#invoice-4');
  });
});
