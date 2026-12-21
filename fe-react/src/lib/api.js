import axios from 'axios'

// Dev: VITE_API_URL kosong, /api diteruskan ke Laravel lewat proxy di vite.config.js.
// Produksi: backend di domain lain, alamatnya diisi di .env.production.
export const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL ?? ''}/api/v1`,
  headers: { Accept: 'application/json' },
})

/**
 * INTERCEPTOR REQUEST
 * Otomatis suntikkan token Bearer ke setiap request jika ada di localStorage.
 * Ini yang membuat request ke endpoint auth:sanctum (logout, change-password) bisa jalan.
 */
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * INTERCEPTOR RESPONSE
 * Tangani 401 global: jika token invalid/expired, bersihkan localStorage.
 */
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Jangan redirect saat login (karena login memang bisa dapat 401)
      const isLoginRequest = error.config?.url?.includes('/auth/login');
      if (!isLoginRequest) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Membuka (atau mengunduh bila filename diisi) berkas privat: foto, bukti
 * transfer, kuitansi. Berkas butuh token, jadi diambil lewat axios sebagai blob,
 * bukan lewat <a href> biasa. `url` boleh URL bertanda tangan dari API
 * (/api/v1/files/...) atau path API biasa (/owner/payments/1/receipt).
 */
export async function openFile(url, filename) {
  // Tab dibuka sinkron saat klik agar tidak diblokir popup blocker.
  const tab = filename ? null : window.open('', '_blank');
  try {
    const res = await api.get(url.replace(/^\/api\/v1/, ''), { responseType: 'blob' });
    const href = URL.createObjectURL(res.data);
    if (tab) {
      tab.location.href = href;
    } else {
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      link.click();
    }
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  } catch (err) {
    tab?.close();
    // Dengan responseType blob, badan galat dari server ikut menjadi Blob; bacakan agar pesannya terbaca.
    if (err.response?.data instanceof Blob) {
      try {
        err.response.data = JSON.parse(await err.response.data.text());
      } catch {
        // Bukan JSON: biarkan apa adanya.
      }
    }
    throw err;
  }
}
