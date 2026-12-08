import { describe, expect, it } from 'vitest';
import { getNotificationPath } from './notificationNavigation';

describe('getNotificationPath', () => {
  it('routes owner complaint and payment notifications to the related pages', () => {
    expect(getNotificationPath('complaint_created', 'owner')).toBe('/owner/keluhan');
    expect(getNotificationPath('payment_submitted', 'owner')).toBe('/owner/tagihan');
    expect(getNotificationPath('invoice_overdue', 'owner')).toBe('/owner/tagihan');
    expect(getNotificationPath('reservation_paid', 'owner')).toBe('/owner/penghuni');
  });

  it('routes tenant notifications and falls back to the role dashboard', () => {
    expect(getNotificationPath('complaint_status', 'tenant')).toBe('/penghuni/keluhan');
    expect(getNotificationPath('invoice_issued', 'tenant')).toBe('/penghuni/tagihan');
    expect(getNotificationPath('account_update', 'tenant')).toBe('/penghuni/dashboard');
  });
});
