// Kuitansi melekat pada pembayaran yang melunasi tagihan: pembayaran terakhir yang diterima,
// bukan kredit DP yang masuk lebih dulu. Kredit DP hanya dipakai bila tidak ada pembayaran lain.
export function receiptPayment(invoice) {
  const approved = (invoice?.payments || []).filter((p) => p.status === 'approved');
  const sorted = [...approved].sort((a, b) => a.id - b.id);
  return [...sorted].reverse().find((p) => p.method !== 'rent_credit') ?? sorted.at(-1) ?? null;
}
