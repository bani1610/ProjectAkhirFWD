import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, openFile } from '../../lib/api';
import Modal from '../../components/owner/Modal';
import { formatDate } from '../../lib/format';

export default function OwnerBillsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(null); // 'verify' | 'cash'
  const [selectedInv, setSelectedInv] = useState(null);
  const [verifyForm, setVerifyForm] = useState({ decision: 'approved', reject_reason: '' });
  const [cashForm, setCashForm] = useState({
    invoice_id: '',
    paid_at: new Date().toISOString().slice(0, 10),
  });

  const fetchInvoices = useCallback(async () => {
    try {
      // shortcut: satu halaman berisi 100 tagihan terbaru; tambah paginasi bila kost membesar.
      const res = await api.get('/owner/invoices', { params: { per_page: 100 } });
      const list = res.data?.data?.data || [];
      const safeList = Array.isArray(list) ? list : [];
      setInvoices(safeList);

      const firstUnpaid = safeList.find((i) => ['unpaid', 'overdue'].includes(i.status));
      if (firstUnpaid) {
        setCashForm((prev) => ({
          ...prev,
          invoice_id: prev.invoice_id || firstUnpaid.id,
        }));
      }
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memuat daftar tagihan.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchInvoices);
  }, [fetchInvoices]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  const outstandingFor = (invoice) => {
    const approved = (invoice?.payments || [])
      .filter((payment) => payment.status === 'approved')
      .reduce((total, payment) => total + Number(payment.amount || 0), 0);
    return Math.max(0, Number(invoice?.amount || 0) - approved);
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    if (!selectedInv) return;
    setSaving(true);
    try {
      const pendingPayment = (selectedInv.payments || []).find((p) => p.status === 'pending');
      if (!pendingPayment) {
        notify('Tagihan ini tidak memiliki bukti transfer yang menunggu verifikasi.');
        return;
      }
      await api.post(`/owner/payments/${pendingPayment.id}/verify`, {
        decision: verifyForm.decision === 'approved' ? 'accept' : 'reject',
        reason: verifyForm.reject_reason || null,
      });
      await fetchInvoices();
      setDrawerOpen(null);
      notify(
        verifyForm.decision === 'approved'
          ? 'Bukti transfer disetujui! Tagihan menjadi Lunas dan kuitansi PDF otomatis terbit.'
          : 'Bukti transfer ditolak dan penyewa mendapat notifikasi alasan penolakan.'
      );
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memproses verifikasi pembayaran.');
    } finally {
      setSaving(false);
    }
  };

  const handleCashSubmit = async (e) => {
    e.preventDefault();
    if (!cashForm.invoice_id) return;
    setSaving(true);
    try {
      const invoice = invoices.find((i) => Number(i.id) === Number(cashForm.invoice_id));
      await api.post(`/owner/invoices/${cashForm.invoice_id}/cash-payment`, {
        amount: outstandingFor(invoice),
        paid_at: cashForm.paid_at,
      });
      await fetchInvoices();
      setDrawerOpen(null);
      notify('Pembayaran tunai dicatat! Tagihan lunas & kuitansi tersedia.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal mencatat pembayaran tunai.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadReceipt = async (inv) => {
    // Kuitansi melekat pada pembayaran yang diterima, bukan pada tagihan.
    const approved = (inv.payments || []).find((p) => p.status === 'approved');
    if (!approved) {
      notify('Kuitansi belum tersedia untuk tagihan ini.');
      return;
    }
    try {
      await openFile(`/owner/payments/${approved.id}/receipt`, `Kuitansi_${inv.number}.pdf`);
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal mengunduh kuitansi PDF.');
    }
  };

  const getTenantName = (inv) => inv.occupancy?.user?.name || inv.tenant_name || 'Penghuni';
  const getRoomLabel = (inv) => {
    const num = inv.occupancy?.room?.number || inv.room_number;
    const type = inv.occupancy?.room?.room_type?.name || '';
    return num ? `Kamar ${num}${type ? ` (${type})` : ''}` : inv.room_label || '—';
  };
  const getPeriodLabel = (inv) =>
    inv.period_label || `${formatDate(inv.period_start)} – ${formatDate(inv.period_end)}`;

  const filteredInvoices = invoices.filter((inv) => {
    const matchStatus = statusFilter === 'all' ? true : inv.status === statusFilter;
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      String(inv.number || '').toLowerCase().includes(q) ||
      getTenantName(inv).toLowerCase().includes(q) ||
      getRoomLabel(inv).toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const unpaidInvoices = invoices.filter((i) => ['unpaid', 'overdue'].includes(i.status));
  const pendingPayment = (selectedInv?.payments || []).find((p) => p.status === 'pending');

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-tight">
            Tagihan & Verifikasi Pembayaran
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-155">
            Periksa bukti transfer unggahan penyewa, catat pembayaran tunai langsung, atau unduh kuitansi resmi.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen('cash')}
            className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white hover:bg-[#0B331C] cursor-pointer"
          >
            Catat pembayaran tunai
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E5E1D8] rounded-2xl overflow-hidden">
        <div className="px-6.5 py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
            Buku Besar Tagihan
          </h2>
          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              type="text"
              placeholder="Cari nomor invoice / penyewa..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-white border border-[#D9D4C7] rounded-lg px-3 h-10 text-[13px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-white border border-[#D9D4C7] rounded-lg px-3 h-10 text-[13px] text-[#112A1C] outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="pending_verification">Menunggu Verifikasi</option>
              <option value="unpaid">Belum Bayar</option>
              <option value="overdue">Terlambat</option>
              <option value="paid">Lunas</option>
              <option value="cancelled">Batal</option>
            </select>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Nomor Invoice
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Penyewa & Unit
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Periode Sewa
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Nominal
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Jatuh Tempo
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Status
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 px-5.5 text-center text-[13.5px] text-[#4B5850]">
                    Memuat data tagihan...
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-5.5 text-center text-[13.5px] text-[#7A867E]">
                    Belum ada data tagihan yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                    <td className="py-4 px-5.5 text-[13.5px] tabular-nums font-bold text-[#112A1C]">
                      {inv.number}
                    </td>
                    <td className="py-4 px-5.5 text-[13.5px]">
                      <span className="font-bold text-[#112A1C] block">{getTenantName(inv)}</span>
                      <span className="text-[12px] text-[#7A867E] block mt-0.5">{getRoomLabel(inv)}</span>
                    </td>
                    <td className="py-4 px-5.5 text-[13.5px]">
                      {getPeriodLabel(inv)}
                      <span className="text-[12px] text-[#7A867E] block mt-0.5">
                        Paket {inv.period_months} Bulan
                      </span>
                    </td>
                    <td className="py-4 px-5.5 text-[13.5px] tabular-nums font-bold text-[#112A1C]">
                      {formatRp(outstandingFor(inv))}
                      {outstandingFor(inv) < Number(inv.amount) && (
                        <span className="block text-[11px] font-normal text-[#7A867E]">
                          dari {formatRp(inv.amount)}
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-5.5 text-[13.5px] tabular-nums">
                      {formatDate(inv.due_date)}
                    </td>
                    <td className="py-4 px-5.5 text-[13.5px]">
                      {inv.status === 'pending_verification' && (
                        <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                          Menunggu Verifikasi
                        </span>
                      )}
                      {inv.status === 'unpaid' && (
                        <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                          Belum Bayar
                        </span>
                      )}
                      {inv.status === 'overdue' && (
                        <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                          Terlambat
                        </span>
                      )}
                      {inv.status === 'paid' && (
                        <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                          Lunas
                        </span>
                      )}
                      {inv.status === 'cancelled' && (
                        <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#F1EDE3] text-[#4B5850]">
                          Batal
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-5.5 text-[13.5px]">
                      {inv.status === 'pending_verification' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedInv(inv);
                            setVerifyForm({ decision: 'approved', reject_reason: '' });
                            setDrawerOpen('verify');
                          }}
                          className="px-3.25 py-1.5 rounded-lg text-[12px] font-semibold bg-[#14532D] text-white cursor-pointer"
                        >
                          Periksa Bukti
                        </button>
                      )}
                      {(inv.status === 'overdue' || inv.status === 'unpaid') && (
                        <button
                          type="button"
                          onClick={() => {
                            setCashForm({ ...cashForm, invoice_id: inv.id });
                            setDrawerOpen('cash');
                          }}
                          className="px-3.25 py-1.5 rounded-lg text-[12px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                        >
                          Bayar Tunai
                        </button>
                      )}
                      {inv.status === 'paid' && (
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(inv)}
                          className="px-3.25 py-1.5 rounded-lg text-[12px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                        >
                          Kuitansi PDF
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Drawer Verifikasi Transfer */}
      {drawerOpen === 'verify' && selectedInv && (
        <Modal bare size="md" title="Verifikasi bukti transfer" onClose={() => setDrawerOpen(null)} dismissible={false}>
            <form onSubmit={handleVerifySubmit} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="bg-[#FDFCF9] border border-[#E5E1D8] rounded-[14px] p-4 text-[13.5px]">
                  <div className="text-[11px] font-bold text-[#1B6B3A] tracking-[0.06em] mb-2">
                    Ringkasan transfer penyewa
                  </div>
                  <div className="flex justify-between mb-1.5">
                    <span>Invoice:</span>
                    <strong className="tabular-nums text-[#112A1C]">{selectedInv.number}</strong>
                  </div>
                  <div className="flex justify-between mb-1.5">
                    <span>Penyewa:</span>
                    <strong className="text-[#112A1C]">
                      {getTenantName(selectedInv)} ({getRoomLabel(selectedInv)})
                    </strong>
                  </div>
                  <div className="flex justify-between mb-1.5">
                    <span>Nominal pembayaran:</span>
                    <strong className="tabular-nums text-[#112A1C]">
                      {formatRp(pendingPayment?.amount)}
                    </strong>
                  </div>
                  <div className="flex justify-between mb-1.5">
                    <span>Tanggal Transfer:</span>
                    <strong className="text-[#112A1C]">
                      {pendingPayment?.paid_at || selectedInv.paid_at || '—'}
                    </strong>
                  </div>
                  {(pendingPayment?.proof_url || pendingPayment?.proof_path) && (
                    <div className="pt-2 mt-2 border-t border-[#E5E1D8]">
                      <button
 type="button"
 onClick={() => openFile(pendingPayment.proof_url).catch(() => notify('Gagal membuka bukti transfer.'))}
 className="text-xs font-bold text-[#1B6B3A] underline cursor-pointer"
 >
                        Buka Lampiran Bukti Transfer →
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Keputusan Verifikasi</label>
                  <select
                    value={verifyForm.decision}
                    onChange={(e) => setVerifyForm({ ...verifyForm, decision: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  >
                    <option value="approved">Terima Pembayaran (jadi Lunas)</option>
                    <option value="rejected">Tolak Bukti (Kembalikan ke Belum Bayar)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">
                    Alasan Penolakan (Wajib jika ditolak)
                  </label>
                  <textarea
                    rows={2}
                    required={verifyForm.decision === 'rejected'}
                    placeholder="Contoh: Nominal tidak sesuai atau foto struk terpotong"
                    value={verifyForm.reject_reason}
                    onChange={(e) => setVerifyForm({ ...verifyForm, reject_reason: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  />
                </div>
              </div>
              <div className="sticky bottom-0 mt-auto px-6.5 py-4 border-t border-[#E5E1D8] bg-[#FBFAF7] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Verifikasi'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {/* Drawer Pembayaran Tunai */}
      {drawerOpen === 'cash' && (
        <Modal bare size="md" title="Catat pembayaran tunai" onClose={() => setDrawerOpen(null)} dismissible={false}>
            <form onSubmit={handleCashSubmit} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Tagihan Belum Lunas</label>
                  <select
                    required
                    value={cashForm.invoice_id}
                    onChange={(e) => setCashForm({ ...cashForm, invoice_id: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  >
                    {unpaidInvoices.length === 0 ? (
                      <option value="">Tidak ada tagihan belum lunas</option>
                    ) : (
                      unpaidInvoices.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.number} — {getTenantName(i)} (sisa {formatRp(outstandingFor(i))})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Tanggal Diterima</label>
                  <input
                    type="date"
                    required
                    value={cashForm.paid_at}
                    onChange={(e) => setCashForm({ ...cashForm, paid_at: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  />
                </div>
              </div>
              <div className="sticky bottom-0 mt-auto px-6.5 py-4 border-t border-[#E5E1D8] bg-[#FBFAF7] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || unpaidInvoices.length === 0}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Konfirmasi Lunas Tunai'}
                </button>
              </div>
            </form>
        </Modal>
      )}
    </>
  );
}
