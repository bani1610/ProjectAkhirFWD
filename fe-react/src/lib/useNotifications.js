import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

// Notifikasi milik user yang login (owner maupun tenant): GET/PATCH /notifications.
export function useNotifications() {
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    api
      .get('/notifications')
      .then((res) => setNotifications(res.data?.data?.notifications || []))
      .catch(() => {});
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      await api.patch('/notifications/read-all');
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || now })));
    } catch {
      // Biarkan status lama; user bisa mencoba lagi.
    }
  }, []);

  return { notifications, markAllRead };
}
