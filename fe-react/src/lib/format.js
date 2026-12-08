// Tanggal API (ISO / Y-m-d) -> "14 Nov 2026". Nilai kosong -> ''.
export const formatDate = (val) => {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};
