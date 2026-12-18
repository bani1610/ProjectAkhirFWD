import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, openFile } from '../../lib/api';
import { panel } from '../../components/surface';
import { LoadingState } from '../../components/states';
import Modal from '../../components/owner/Modal';
import { formatDate } from '../../lib/format';
import { receiptPayment } from '../../lib/receipt';
import { btn, field } from '../../components/owner/modalStyles';
import FilterChips from '../../components/FilterChips';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const filterField = `h-10 max-sm:min-h-11 rounded-md border border-[#7A867E] bg-white px-3 text-sm max-sm:text-base text-[#112A1C] ${focusRing}`;
const smallButton = `inline-flex cursor-pointer items-center justify-center rounded-md px-3 py-1.5 max-sm:min-h-11 text-sm font-semibold transition ${focusRing}`;

// Status tagihan: titik warna + label.
const INVOICE_STATUS = {
  pending_verification: { label: 'Menunggu verifikasi', dot: 'bg-[#C27803]' },
  unpaid: { label: 'Belum bayar', dot: 'bg-[#7A867E]' },
  overdue: { label: 'Terlambat', dot: 'bg-[#B42318]' },
  paid: { label: 'Lunas', dot: 'bg-[#14532D]' },
  cancelled: { label: 'Dibatalkan', dot: 'bg-[#7A867E]' },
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
  // Galat submit tampil di dalam dialog (role="alert"); toast hanya untuk pesan sukses.
  const [formError, setFormError] = useState('');
  const closeDrawer = () => {
    setFormError('');
    setDrawerOpen(null);
  };
  const [selectedInv, setSelectedInv] = useState(null);
  const [verifyForm, setVerifyForm] = useState({ decision: 'approved', reject_reason: '' });
  const [cashForm, setCashForm] = useState({
    invoice_id: '',
    paid_at: new Date().toLocaleDateString('en-CA'),
  });

  const fetchInvoices = useCallback(async () => {
    try {
      // shortcut: satu halaman berisi 100 tagihan terbaru; tambah paginasi bila kost membesar.
      const res = await api.get('/owner/invoices', { params: { per_page: 100 } });
      const list = res.data?.data?.data || [];
      const safeList = Array.isArray(list) ? list : [];
      setInvoices(safeList);
    } catch (err) {
      notify(err?.response?.data?.message || 'Daftar tagihan belum dapat dimuat. Periksa koneksi, lalu muat ulang halaman.');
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
    setFormError('');
    try {
      const pendingPayment = (selectedInv.payments || []).find((p) => p.status === 'pending');
      if (!pendingPayment) {
        setFormError('Bukti transfer untuk tagihan ini sudah tidak menunggu verifikasi. Muat ulang halaman untuk melihat status terbaru.');
        return;
      }
      await api.post(`/owner/payments/${pendingPayment.id}/verify`, {
        decision: verifyForm.decision === 'approved' ? 'accept' : 'reject',
        // Alasan hanya ikut terkirim saat menolak, supaya tidak menempel pada pembayaran yang diterima.
        reason: (verifyForm.decision === 'rejected' && verifyForm.reject_reason.trim()) || null,
      });
      await fetchInvoices();
      outlet.refreshCounts?.();
      closeDrawer();
      notify(
        verifyForm.decision === 'approved'
          ? 'Pembayaran diterima. Tagihan lunas dan kuitansi PDF sudah terbit.'
          : 'Bukti transfer ditolak. Penyewa menerima notifikasi berisi alasannya.'
      );
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Keputusan belum tersimpan dan status tagihan tidak berubah. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  // Pilihan tersimpan bisa menunjuk tagihan yang baru saja lunas: pakai hanya kalau masih belum lunas.
  const unpaidInvoices = invoices.filter((i) => ['unpaid', 'overdue'].includes(i.status));
  const cashInvoice =
    unpaidInvoices.find((i) => Number(i.id) === Number(cashForm.invoice_id)) || unpaidInvoices[0];

  const handleCashSubmit = async (e) => {
    e.preventDefault();
    if (!cashInvoice) return;
    setSaving(true);
    setFormError('');
    try {
      const invoice = cashInvoice;
      await api.post(`/owner/invoices/${invoice.id}/cash-payment`, {
        amount: outstandingFor(invoice),
        paid_at: cashForm.paid_at,
      });
      await fetchInvoices();
      outlet.refreshCounts?.();
      closeDrawer();
      notify('Pembayaran tunai dicatat. Tagihan lunas dan kuitansi sudah tersedia.');
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Pembayaran tunai belum tercatat. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadReceipt = async (inv) => {
    // Kuitansi melekat pada pembayaran yang diterima, bukan pada tagihan.
    const approved = receiptPayment(inv);
    if (!approved) {
      notify('Kuitansi belum tersedia untuk tagihan ini. Muat ulang halaman, lalu coba lagi.');
      return;
    }
    try {
      await openFile(`/owner/payments/${approved.id}/receipt`, `Kuitansi_${inv.number}.pdf`);
      notify(`Kuitansi ${inv.number} diunduh.`);
    } catch (err) {
      notify(err?.response?.data?.message || 'Kuitansi belum dapat diunduh. Periksa koneksi, lalu coba lagi.');
    }
  };

  const getTenantName = (inv) => inv.occupancy?.user?.name || inv.tenant_name || 'Penyewa';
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

  const pendingPayment = (selectedInv?.payments || []).find((p) => p.status === 'pending');

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-5 page-hero">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Tagihan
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
            Daftar tagihan
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="cari-tagihan" className="sr-only">Cari tagihan</label>
            <input
              id="cari-tagihan"
              type="search"
              placeholder="Cari nomor tagihan atau penyewa"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${filterField} w-full sm:w-80`}
            />
          </div>
        </div>
        <FilterChips
          label="Filter status tagihan"
          className="mt-4"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'Semua', count: invoices.length },
            ...[
              ['pending_verification', 'Menunggu verifikasi', true],
              ['overdue', 'Terlambat', true],
              ['unpaid', 'Belum bayar'],
              ['paid', 'Lunas'],
              ['cancelled', 'Dibatalkan'],
            ].map(([value, label, alert]) => ({
              value,
              label,
              alert,
              count: invoices.filter((inv) => inv.status === value).length,
            })),
          ]}
        />

        <p className="mt-2 hidden text-xs text-[#5F6B63] md:block lg:hidden">Geser tabel ke samping untuk melihat kolom lain.</p>
        <div className={`mt-2 overflow-hidden lg:mt-4 ${panel}`}>
        <div
          role="region"
          aria-labelledby="buku-besar"
          tabIndex={0}
          className={`w-full overflow-x-auto ${focusRing}`}
        >
          {/* Di bawah md tiap baris tampil sebagai kartu bertumpuk agar tidak perlu digeser ke samping. */}
          <table className="w-full border-collapse text-sm max-md:block md:min-w-[56rem]">
            <thead className="max-md:hidden">
              <tr className="border-b border-[#E5E1D8] bg-[#F8F6F1] text-left text-[#5F6B63]">
                <th scope="col" className="py-3 pl-4 pr-3 font-medium sm:pl-5">Nomor tagihan</th>
                <th scope="col" className="px-3 py-3 font-medium">Penyewa dan kamar</th>
                <th scope="col" className="px-3 py-3 font-medium">Periode sewa</th>
                <th scope="col" className="px-3 py-3 font-medium">Sisa / total tagihan</th>
                <th scope="col" className="px-3 py-3 font-medium">Jatuh tempo</th>
                <th scope="col" className="px-3 py-3 font-medium">Status</th>
                <th scope="col" className="py-3 pl-3 pr-4 font-medium sm:pr-5 md:max-lg:sticky md:max-lg:right-0 md:max-lg:bg-[#F8F6F1] md:max-lg:shadow-[-6px_0_6px_-6px_rgba(17,42,28,0.2)]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E1D8] max-md:block">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-5 max-md:block">
                    <LoadingState rows={5} label="Memuat data tagihan…" />
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-[#5F6B63]">
                    Belum ada data tagihan yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const status = INVOICE_STATUS[inv.status];
                  return (
                    <tr key={inv.id} id={`invoice-${inv.id}`} className="align-top scroll-mt-24 hover:bg-[#FBFAF7] max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-4 max-md:gap-y-1.5 max-md:px-4 max-md:py-4">
                      <td className="whitespace-nowrap py-4 pl-4 pr-3 font-semibold tabular-nums text-[#112A1C] sm:pl-5 max-md:p-0 max-md:order-1">{inv.number}</td>
                      <td className="px-3 py-4 max-md:p-0 max-md:order-3 max-md:col-span-2">
                        <span className="block font-semibold text-[#112A1C]">{getTenantName(inv)}</span>
                        <span className="mt-0.5 block text-xs text-[#5F6B63]">{getRoomLabel(inv)}</span>
                      </td>
                      <td className="px-3 py-4 text-[#4B5850] max-md:p-0 max-md:order-4 max-md:col-span-2">
                        {getPeriodLabel(inv)}
                        <span className="mt-0.5 block text-xs text-[#5F6B63]">Paket {inv.period_months} bulan</span>
                      </td>
                      <td className="px-3 py-4 font-semibold tabular-nums text-[#112A1C] max-md:p-0 max-md:order-5 max-md:pt-1">
                        {formatRp(outstandingFor(inv))}
                        {outstandingFor(inv) < Number(inv.amount) && (
                          <span className="block text-xs font-normal text-[#5F6B63]">
                            dari {formatRp(inv.amount)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-4 tabular-nums text-[#4B5850] max-md:p-0 max-md:order-6 max-md:pt-1 max-md:text-right"><span className="text-xs text-[#5F6B63] md:hidden">Jatuh tempo </span>{formatDate(inv.due_date)}</td>
                      <td className="px-3 py-4 max-md:p-0 max-md:order-2 max-md:text-right">
                        {status && (
                          <span className="inline-flex items-center gap-2 text-[#4B5850]">
                            <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                            {status.label}
                          </span>
                        )}
                      </td>
                      <td className="py-4 pl-3 pr-4 sm:pr-5 md:max-lg:sticky md:max-lg:right-0 md:max-lg:bg-white md:max-lg:shadow-[-6px_0_6px_-6px_rgba(17,42,28,0.2)] max-md:p-0 max-md:order-7 max-md:col-span-2 max-md:mt-2">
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
                            Periksa bukti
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
                            Catat pembayaran tunai
                          </button>
                        )}
                        {inv.status === 'paid' && (
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(inv)}
                            className={`${smallButton} border border-[#CFC9BC] text-[#112A1C] hover:bg-[#F1EDE3]`}
                          >
                            Unduh kuitansi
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
        </div>
      </section>

      {/* Dialog verifikasi transfer */}
      {drawerOpen === 'verify' && selectedInv && (
        <Modal bare size="md" title="Verifikasi bukti transfer" onClose={() => closeDrawer()} dismissible={!(verifyForm.decision === 'rejected' && verifyForm.reject_reason.trim())} error={formError}>
          <form onSubmit={handleVerifySubmit} className="flex flex-1 flex-col">
            <div className="flex flex-1 flex-col gap-5 px-6 py-5">
              <dl className="space-y-2 border-b border-[#E5E1D8] pb-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5F6B63]">Nomor tagihan</dt>
                  <dd className="font-semibold tabular-nums text-[#112A1C]">{selectedInv.number}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5F6B63]">Penyewa</dt>
                  <dd className="text-right font-semibold text-[#112A1C]">
                    {getTenantName(selectedInv)} ({getRoomLabel(selectedInv)})
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5F6B63]">Nominal pembayaran</dt>
                  <dd className="font-semibold tabular-nums text-[#112A1C]">{formatRp(pendingPayment?.amount)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5F6B63]">Tanggal transfer</dt>
                  <dd className="font-semibold text-[#112A1C]">
                    {formatDate(pendingPayment?.paid_at || selectedInv.paid_at) || '—'}
                  </dd>
                </div>
                {(pendingPayment?.proof_url || pendingPayment?.proof_path) && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        openFile(pendingPayment.proof_url).catch(() => setFormError('Bukti transfer belum dapat dibuka. Periksa koneksi, lalu coba lagi.'))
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
                  <option value="approved">Terima pembayaran (tagihan jadi lunas)</option>
                  <option value="rejected">Tolak bukti (tagihan kembali belum bayar)</option>
                </select>
              </div>

              {/* Hanya muncul saat menolak: alasan yang diketik tidak bisa terkirim sebagai penerimaan. */}
              {verifyForm.decision === 'rejected' && (
              <div>
                <label htmlFor="alasan-penolakan" className={field.label}>
                  Alasan penolakan
                </label>
                <textarea
                  id="alasan-penolakan"
                  rows={2}
                  required
                  placeholder="Contoh: Nominal tidak sesuai atau foto struk terpotong"
                  value={verifyForm.reject_reason}
                  onChange={(e) => setVerifyForm({ ...verifyForm, reject_reason: e.target.value })}
                  className={field.textarea}
                />
              </div>
              )}
            </div>
            <div className="sticky bottom-0 mt-auto flex justify-end gap-2.5 border-t border-[#ECE8DF] bg-[#FBFAF7] px-6 py-3.5">
              <button type="button" onClick={() => closeDrawer()} className={btn.secondary}>
                Tutup
              </button>
              <button type="submit" disabled={saving} className={btn.primary}>
                {saving ? 'Menyimpan…' : verifyForm.decision === 'approved' ? 'Terima pembayaran' : 'Tolak bukti'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Dialog pembayaran tunai */}
      {drawerOpen === 'cash' && (
        <Modal bare size="md" title="Catat pembayaran tunai" onClose={() => closeDrawer()} error={formError}>
          <form onSubmit={handleCashSubmit} className="flex flex-1 flex-col">
            <div className="flex flex-1 flex-col gap-5 px-6 py-5">
              <div>
                <label htmlFor="tagihan-tunai" className={field.label}>Tagihan belum lunas</label>
                <select
                  id="tagihan-tunai"
                  required
                  value={cashInvoice?.id ?? ''}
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
              <button type="button" onClick={() => closeDrawer()} className={btn.secondary}>
                Batal
              </button>
              <button type="submit" disabled={saving || unpaidInvoices.length === 0} className={btn.primary}>
                {saving ? 'Menyimpan…' : 'Catat sebagai lunas'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
