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
  },
};

export function getNotificationPath(type, role) {
  const routes = NOTIFICATION_ROUTES[role];

  if (!routes) return '/';
  if (type?.startsWith('complaint_')) return routes.complaints;
  if (type?.startsWith('reservation_') && role === 'owner') return '/owner/penghuni';
  if (type?.startsWith('invoice_') || type?.startsWith('payment_')) return routes.billing;

  return routes.dashboard;
}
