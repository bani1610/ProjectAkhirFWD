import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, openFile } from '../../lib/api';
import Modal from '../../components/owner/Modal';
import { formatDate } from '../../lib/format';
import { btn, field } from '../../components/owner/modalStyles';

const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const filterField = `h-10 rounded-md border border-[#CFC9BC] bg-white px-3 text-sm text-[#112A1C] ${focusRing}`;
const smallButton = `inline-flex cursor-pointer items-center justify-center rounded-md px-3 py-1.5 text-sm font-semibold transition ${focusRing}`;

// Status tagihan: titik warna + label.
const INVOICE_STATUS = {
  pending_verification: { label: 'Menunggu Verifikasi', dot: 'bg-[#2F5D9E]' },
  unpaid: { label: 'Belum Bayar', dot: 'bg-[#C27803]' },
  overdue: { label: 'Terlambat', dot: 'bg-[#B42318]' },
  paid: { label: 'Lunas', dot: 'bg-[#14532D]' },
  cancelled: { label: 'Batal', dot: 'bg-[#7A867E]' },
};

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

  const formatDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return `${date.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })} WIB`;
  };

  useEffect(() => {
    const target = window.location.hash?.slice(1);
    if (!target) return;
    const element = document.getElementById(target);
    if (element) {
      setTimeout(() => element.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    }
  }, [invoices]);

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
      notify(`Kuitansi ${inv.number} berhasil diunduh.`);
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
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-[#E5E1D8] pb-6">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Tagihan dan verifikasi pembayaran
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Periksa bukti transfer unggahan penyewa, catat pembayaran tunai langsung, atau unduh kuitansi resmi.
          </p>
        </div>
        <button type="button" onClick={() => setDrawerOpen('cash')} className={btn.primary}>
          Catat pembayaran tunai
        </button>
      </header>

      <section aria-labelledby="buku-besar" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="buku-besar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Buku besar tagihan
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="cari-tagihan" className="sr-only">Cari tagihan</label>
            <input
              id="cari-tagihan"
              type="search"
              placeholder="Cari nomor invoice atau penyewa"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${filterField} w-64`}
            />
            <label htmlFor="filter-status-tagihan" className="sr-only">Filter status</label>
            <select
              id="filter-status-tagihan"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={filterField}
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

        <div className="mt-4 w-full overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-[#E5E1D8] text-left text-[#7A867E]">
                <th scope="col" className="px-3 py-3 font-medium">Nomor invoice</th>
                <th scope="col" className="px-3 py-3 font-medium">Penyewa dan unit</th>
                <th scope="col" className="px-3 py-3 font-medium">Periode sewa</th>
                <th scope="col" className="px-3 py-3 font-medium">Sisa / total tagihan</th>
                <th scope="col" className="px-3 py-3 font-medium">Jatuh tempo</th>
                <th scope="col" className="px-3 py-3 font-medium">Status</th>
                <th scope="col" className="px-3 py-3 font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E1D8] border-b border-[#E5E1D8]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-[#4B5850]">
                    Memuat data tagihan...
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-[#7A867E]">
                    Belum ada data tagihan yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const status = INVOICE_STATUS[inv.status];
                  return (
                    <tr key={inv.id} id={`invoice-${inv.id}`} className="align-top scroll-mt-24 hover:bg-[#FDFCF9]">
                      <td className="px-3 py-4 font-semibold tabular-nums text-[#112A1C]">{inv.number}</td>
                      <td className="px-3 py-4">
                        <span className="block font-semibold text-[#112A1C]">{getTenantName(inv)}</span>
                        <span className="mt-0.5 block text-xs text-[#7A867E]">{getRoomLabel(inv)}</span>
                      </td>
                      <td className="px-3 py-4">
                        {getPeriodLabel(inv)}
                        <span className="mt-0.5 block text-xs text-[#7A867E]">Paket {inv.period_months} bulan</span>
                      </td>
                      <td className="px-3 py-4 font-semibold tabular-nums text-[#112A1C]">
                        {formatRp(outstandingFor(inv))}
                        {outstandingFor(inv) < Number(inv.amount) && (
                          <span className="block text-xs font-normal text-[#7A867E]">
                            dari {formatRp(inv.amount)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-4 tabular-nums">{formatDate(inv.due_date)}</td>
                      <td className="px-3 py-4">
                        {status && (
                          <span className="inline-flex items-center gap-2 text-[#112A1C]">
                            <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                            {status.label}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-4">
                        {inv.status === 'pending_verification' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedInv(inv);
                              setVerifyForm({ decision: 'approved', reject_reason: '' });
                              setDrawerOpen('verify');
                            }}
                            className={`${smallButton} bg-[#14532D] text-white hover:bg-[#0B331C]`}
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
                            className={`${smallButton} border border-[#CFC9BC] text-[#112A1C] hover:bg-[#F1EDE3]`}
                          >
                            Bayar Tunai
                          </button>
                        )}
                        {inv.status === 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(inv)}
                            className={`${smallButton} border border-[#CFC9BC] text-[#112A1C] hover:bg-[#F1EDE3]`}
                          >
                            Kuitansi PDF
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dialog verifikasi transfer */}
      {drawerOpen === 'verify' && selectedInv && (
        <Modal bare size="md" title="Verifikasi bukti transfer" onClose={() => setDrawerOpen(null)} dismissible={!verifyForm.reject_reason.trim()}>
          <form onSubmit={handleVerifySubmit} className="flex flex-1 flex-col">
            <div className="flex flex-1 flex-col gap-5 px-6 py-5">
              <dl className="space-y-2 border-b border-[#E5E1D8] pb-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#7A867E]">Invoice</dt>
                  <dd className="font-semibold tabular-nums text-[#112A1C]">{selectedInv.number}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#7A867E]">Penyewa</dt>
                  <dd className="text-right font-semibold text-[#112A1C]">
                    {getTenantName(selectedInv)} ({getRoomLabel(selectedInv)})
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#7A867E]">Nominal pembayaran</dt>
                  <dd className="font-semibold tabular-nums text-[#112A1C]">{formatRp(pendingPayment?.amount)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#7A867E]">Tanggal transfer</dt>
                <dd className="font-semibold text-[#112A1C]">
                  {formatDateTime(pendingPayment?.paid_at || selectedInv.paid_at)}
                </dd>
                </div>
                {(pendingPayment?.proof_url || pendingPayment?.proof_path) && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        openFile(pendingPayment.proof_url).catch(() => notify('Gagal membuka bukti transfer.'))
                      }
                      className={`cursor-pointer text-sm font-semibold text-[#1B6B3A] underline underline-offset-4 ${focusRing}`}
                    >
                      Buka lampiran bukti transfer
                    </button>
                  </div>
                )}
              </dl>

              <div>
                <label htmlFor="keputusan-verifikasi" className={field.label}>Keputusan verifikasi</label>
                <select
                  id="keputusan-verifikasi"
                  value={verifyForm.decision}
                  onChange={(e) => setVerifyForm({ ...verifyForm, decision: e.target.value })}
                  className={field.input}
                >
                  <option value="approved">Terima Pembayaran (jadi Lunas)</option>
                  <option value="rejected">Tolak Bukti (Kembalikan ke Belum Bayar)</option>
                </select>
              </div>

              <div>
                <label htmlFor="alasan-penolakan" className={field.label}>
                  Alasan penolakan (wajib jika ditolak)
                </label>
                <textarea
                  id="alasan-penolakan"
                  rows={2}
                  required={verifyForm.decision === 'rejected'}
                  placeholder="Contoh: Nominal tidak sesuai atau foto struk terpotong"
                  value={verifyForm.reject_reason}
                  onChange={(e) => setVerifyForm({ ...verifyForm, reject_reason: e.target.value })}
                  className={field.textarea}
                />
              </div>
            </div>
            <div className="sticky bottom-0 mt-auto flex justify-end gap-2.5 border-t border-[#ECE8DF] bg-[#FBFAF7] px-6 py-3.5">
              <button type="button" onClick={() => setDrawerOpen(null)} className={btn.secondary}>
                Tutup
              </button>
              <button type="submit" disabled={saving} className={btn.primary}>
                {saving ? 'Menyimpan...' : 'Simpan Verifikasi'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Dialog pembayaran tunai */}
      {drawerOpen === 'cash' && (
        <Modal bare size="md" title="Catat pembayaran tunai" onClose={() => setDrawerOpen(null)}>
          <form onSubmit={handleCashSubmit} className="flex flex-1 flex-col">
            <div className="flex flex-1 flex-col gap-5 px-6 py-5">
              <div>
                <label htmlFor="tagihan-tunai" className={field.label}>Tagihan belum lunas</label>
                <select
                  id="tagihan-tunai"
                  required
                  value={cashForm.invoice_id}
                  onChange={(e) => setCashForm({ ...cashForm, invoice_id: Number(e.target.value) })}
                  className={field.input}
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
              <div>
                <label htmlFor="tanggal-diterima" className={field.label}>Tanggal diterima</label>
                <input
                  id="tanggal-diterima"
                  type="date"
                  required
                  value={cashForm.paid_at}
                  onChange={(e) => setCashForm({ ...cashForm, paid_at: e.target.value })}
                  className={field.input}
                />
              </div>
            </div>
            <div className="sticky bottom-0 mt-auto flex justify-end gap-2.5 border-t border-[#ECE8DF] bg-[#FBFAF7] px-6 py-3.5">
              <button type="button" onClick={() => setDrawerOpen(null)} className={btn.secondary}>
                Batal
              </button>
              <button type="submit" disabled={saving || unpaidInvoices.length === 0} className={btn.primary}>
                {saving ? 'Menyimpan...' : 'Konfirmasi Lunas Tunai'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
