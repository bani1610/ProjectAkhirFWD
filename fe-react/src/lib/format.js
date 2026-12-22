// Tanggal API (ISO / Y-m-d) -> "14 Nov 2026". Nilai kosong -> ''.
export const formatDate = (val) => {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

// Date-only API fields may be serialized at 17:00Z; use their calendar date
// directly so WIB conversion does not shift the displayed day.
export const formatDateOnly = (val) => {
  if (!val) return '';
  const match = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';

  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
};

export const getSafeApiError = (error, fallback) => {
  const response = error?.response;
  const status = Number(response?.status);
  if (!Number.isInteger(status) || status < 400 || status >= 500) return fallback;

  const fieldMessages = response.data?.errors;
  if (fieldMessages && typeof fieldMessages === 'object') {
    const firstMessage = Object.values(fieldMessages).flat().find((message) => typeof message === 'string');
    if (firstMessage) return firstMessage;
  }

  return typeof response.data?.message === 'string' ? response.data.message : fallback;
};

export const formatRupiah = (value) => 'Rp' + new Intl.NumberFormat('id-ID').format(Number(value) || 0);

/** Selisih tarif kamar tujuan terhadap kamar sekarang: "+Rp200.000", "−Rp150.000", atau "Tarif sama". */
export const formatPriceDifference = (diff) => {
  if (diff === null || diff === undefined) return null;
  if (diff === 0) return 'Tarif sama';
  return `${diff > 0 ? '+' : '−'}${formatRupiah(Math.abs(diff))}`;
};
