import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { getSafeApiError } from './format';

/** Data pengajuan pindah penyewa; dipakai bersama oleh tombol di header kamar dan panelnya. */
export function useMoveRequests() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/tenant/room-move-requests');
      setData(res.data?.data);
      setLoadError('');
    } catch (err) {
      setLoadError(getSafeApiError(err, 'Data pengajuan pindah kamar belum dapat dimuat.'));
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const requests = data?.requests || [];
  const pending = requests.find((r) => r.status === 'pending');
  const selectable = (data?.vacant_rooms || []).filter((room) => room.price != null);

  return { data, loadError, load, pending, canRequest: Boolean(data) && !pending && selectable.length > 0 };
}
