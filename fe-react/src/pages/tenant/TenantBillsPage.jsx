import { useState, useEffect } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDateOnly, getSafeApiError } from '../../lib/format';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState, EmptyState } from '../../components/states';

const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] px-4 py-2 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] ${focusRing}`;
const fieldClass = `w-full rounded-md border border-[#CFC9BC] bg-white px-3 py-2 text-sm text-[#112A1C] ${focusRing}`;

// Status tagihan: titik warna + label, tanpa lencana berwarna.
const STATUS = {
  unpaid: { label: 'Belum Bayar', dot: 'bg-[#C27803]' },
  pending_verification: { label: 'Menunggu Verifikasi', dot: 'bg-[#2F5D9E]' },
  paid: { label: 'Lunas', dot: 'bg-[#14532D]' },
  overdue: { label: 'Terlambat', dot: 'bg-[#B42318]' },
  cancelled: { label: 'Dibatalkan', dot: 'bg-[#7A867E]' },
};
const statusOf = (status) => STATUS[status] ?? STATUS.unpaid;

export default function TenantBillsPage() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [bankInfo, setBankInfo] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [proofFile, setProofFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true });
      return;
    }

    // Info rekening ikut di dashboard; daftar tagihan berupa array di data.
    api.get('/tenant/dashboard').then((res) => {
      if (res.data?.data?.bank) setBankInfo(res.data.data.bank);
    }).catch(() => {});

    api
      .get('/tenant/invoices')
      .then((res) => setInvoices(res.data?.data || []))
      .catch((err) => {
        if (err?.response?.status === 401) {
          navigate('/login', { replace: true });
          return;
        }
        setError(getSafeApiError(err, 'Daftar tagihan belum dapat dimuat. Silakan coba lagi.'));
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  const formatRp = (n) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(n || 0);

  // Kuitansi melekat pada pembayaran yang diterima, bukan pada tagihan.
  const downloadReceipt = (inv) => {
    const approved = (inv.payments || []).find((p) => p.status === 'approved');
    if (!approved) {
      alert('Kuitansi belum tersedia.');
      return;
    }
    openFile(`/tenant/payments/${approved.id}/receipt`, `Kuitansi_${inv.number}.pdf`)
      .catch(() => alert('Gagal mengunduh kuitansi.'));
  };

  const handleUploadProof = async (e) => {
    e.preventDefault();
    if (!selectedInvoice || !proofFile) return;
    setSubmitting(true);
    setFeedback('');
    try {
      const fd = new FormData();
      fd.append('amount', selectedInvoice.balance);
      fd.append('paid_at', paidAt);
      fd.append('proof', proofFile);
      await api.post(`/tenant/invoices/${selectedInvoice.id}/payments`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === selectedInvoice.id ? { ...inv, status: 'pending_verification' } : inv
        )
      );
      setSelectedInvoice(null);
      setProofFile(null);
      setFeedback('Bukti transfer berhasil diunggah. Status berubah menjadi Menunggu Verifikasi.');
    } catch (err) {
      setFeedback(
        getSafeApiError(
          err,
          'Bukti pembayaran belum dapat dikirim. Pastikan file JPG, PNG, atau PDF berukuran maksimal 5 MB.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingState message="Memuat daftar tagihan..." />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  }

  return (
    <>
      <div
        className={`grid gap-x-14 gap-y-10 ${bankInfo ? 'lg:grid-cols-[minmax(0,1fr)_19rem]' : ''}`}
      >
        <div>
          <header className="border-b border-[#E5E1D8] pb-6">
            <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
              Tagihan sewa
            </h1>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
              Uang muka yang sudah dibayarkan otomatis mengurangi tagihan. Bayar sisanya, lalu kirim bukti
              transfer untuk diperiksa pemilik.
            </p>
          </header>

          {feedback && (
            <p
              role="status"
              className="mt-6 border-l-4 border-[#14532D] bg-[#EEF4EF] px-4 py-3 text-sm text-[#112A1C]"
            >
              {feedback}
            </p>
          )}

          {invoices.length === 0 ? (
            <div className="mt-6">
              <EmptyState message="Belum ada tagihan." />
            </div>
          ) : (
            <ul className="divide-y divide-[#E5E1D8]">
              {invoices.map((inv) => {
                const status = statusOf(inv.status);
                const paidAmount = (inv.payments || [])
                  .filter((payment) => payment.status === 'approved')
                  .reduce((total, payment) => total + Number(payment.amount || 0), 0);
                const balance = Math.max(0, Number(inv.amount || 0) - paidAmount);
                const canPay = (inv.status === 'unpaid' || inv.status === 'overdue') && balance > 0;
                const creditUsed = (inv.payments || [])
                  .filter((payment) => payment.method === 'rent_credit' && payment.status === 'approved')
                  .reduce((total, payment) => total + Number(payment.amount || 0), 0);
                const lastPayment = inv.payments?.at(-1);

                return (
                  <li
                    key={inv.id}
                    className="grid gap-x-8 gap-y-4 py-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                        <span className="font-semibold tabular-nums text-[#112A1C]">{inv.number}</span>
                        <span className="inline-flex items-center gap-2 text-sm text-[#112A1C]">
                          <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                          {status.label}
                        </span>
                        <span className="text-sm text-[#7A867E]">Paket {inv.period_months} bulan</span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#4B5850]">
                        Periode {formatDateOnly(inv.period_start)} s/d {formatDateOnly(inv.period_end)}, jatuh
                        tempo {formatDateOnly(inv.due_date)}
                      </p>
                      {lastPayment?.status === 'rejected' && (
                        <p className="mt-2 border-l-4 border-[#B42318] pl-3 text-sm text-[#B42318]">
                          Bukti ditolak: {lastPayment.reject_reason}
                        </p>
                      )}
                      {creditUsed > 0 && (
                        <p className="mt-2 text-sm text-[#14532D]">
                          Kredit DP digunakan: {formatRp(creditUsed)}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 md:justify-end">
                      <div className="md:text-right">
                        <p className="text-xs text-[#7A867E]">Total tagihan {formatRp(inv.amount)}</p>
                        <p className="mt-1 text-xs text-[#7A867E]">Sisa tagihan</p>
                        <p className="text-xl font-semibold tabular-nums text-[#14532D]">{formatRp(balance)}</p>
                      </div>
                      {canPay && (
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice({ ...inv, balance })}
                          aria-label="Upload Bukti Transfer"
                          className={primaryButton}
                        >
                          Bayar Sisa
                        </button>
                      )}
                      {inv.status === 'paid' && (
                        <button
                          type="button"
                          onClick={() => downloadReceipt(inv)}
                          className={secondaryButton}
                        >
                          Unduh Kuitansi PDF
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {bankInfo && (
          <aside className="lg:border-l lg:border-[#E5E1D8] lg:pl-8">
            <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Transfer ke rekening ini</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="text-[#7A867E]">Bank</dt>
                <dd className="mt-0.5 font-semibold text-[#112A1C]">{bankInfo.bank_name}</dd>
              </div>
              <div>
                <dt className="text-[#7A867E]">Nomor rekening</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums text-[#14532D]">
                  {bankInfo.bank_account_number}
                </dd>
              </div>
              <div>
                <dt className="text-[#7A867E]">Atas nama</dt>
                <dd className="mt-0.5 font-semibold text-[#112A1C]">{bankInfo.bank_account_name}</dd>
              </div>
            </dl>
          </aside>
        )}
      </div>

      {/* Dialog unggah bukti transfer */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#112A1C]/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="judul-unggah-bukti"
            className="w-full max-w-md rounded-lg border border-[#E5E1D8] bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id="judul-unggah-bukti" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                Unggah bukti transfer
              </h2>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className={`cursor-pointer rounded-md px-2 py-1 text-sm font-semibold text-[#7A867E] hover:text-[#112A1C] ${focusRing}`}
              >
                Tutup
              </button>
            </div>

            <dl className="mt-4 space-y-1 border-y border-[#E5E1D8] py-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-[#7A867E]">Tagihan</dt>
                <dd className="font-semibold text-[#112A1C]">{selectedInvoice.number}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#7A867E]">Sisa yang perlu dibayar</dt>
                <dd className="font-semibold tabular-nums text-[#14532D]">
                  {formatRp(selectedInvoice.balance)}
                </dd>
              </div>
            </dl>

            <form onSubmit={handleUploadProof} className="mt-4 space-y-4">
              <div>
                <label htmlFor="tanggal-transfer" className="mb-1 block text-sm font-medium text-[#112A1C]">
                  Tanggal transfer
                </label>
                <input
                  id="tanggal-transfer"
                  type="date"
                  required
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="file-bukti" className="mb-1 block text-sm font-medium text-[#112A1C]">
                  File bukti transfer
                </label>
                <input
                  id="file-bukti"
                  type="file"
                  required
                  accept=".jpg,.jpeg,.png,.pdf"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className={`${fieldClass} text-xs`}
                />
                <p className="mt-1 text-xs text-[#7A867E]">JPG, PNG, atau PDF, maksimal 5 MB.</p>
              </div>
              <button type="submit" disabled={submitting} className={`${primaryButton} w-full`}>
                {submitting ? 'Mengunggah Bukti...' : 'Kirim Bukti Pembayaran'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
