const NOTIFICATION_ROUTES = {
  owner: {
    complaints: '/owner/keluhan',
    billing: '/owner/tagihan',
    dashboard: '/owner/dashboard',
  },
  tenant: {
    complaints: '/penghuni/keluhan',
    billing: '/penghuni/tagihan',
    dashboard: '/penghuni/dashboard',
    room: '/penghuni/kamar',
  },
};

/**
 * Menentukan halaman (dan item) tujuan notifikasi.
 * Data konteks dari backend dipakai untuk menambahkan anchor item.
 */
export function getNotificationPath(type, role, notification = null) {
  const routes = NOTIFICATION_ROUTES[role];

  if (!routes) return '/';

  const data = notification?.data || {};
  const anchor = data.complaint_id
    ? `#complaint-${data.complaint_id}`
    : data.invoice_id
      ? `#invoice-${data.invoice_id}`
      : '';

  if (type?.startsWith('complaint_')) return routes.complaints + anchor;
  if ((type?.startsWith('reservation_') || type?.startsWith('occupancy_')) && role === 'owner') return '/owner/penghuni';
  if (type?.startsWith('occupancy_move_') && role === 'tenant') return routes.room;
  if (type?.startsWith('invoice_') || type?.startsWith('payment_')) return routes.billing + anchor;

  return routes.dashboard;
}
