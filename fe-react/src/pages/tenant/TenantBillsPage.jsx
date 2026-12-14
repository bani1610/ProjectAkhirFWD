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

// Batas dan format harus sama dengan backend (config/kostkuy.php -> upload).
const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const PROOF_MIMES = ['image/jpeg', 'image/png', 'application/pdf'];

/** Memeriksa file bukti sebelum dikirim. Mengembalikan pesan error atau string kosong. */
function validateProofFile(file) {
  if (!file) return 'Pilih file bukti transfer terlebih dahulu.';

  const name = (file.name || '').toLowerCase();
  const extensionAllowed = /\.(jpe?g|png|pdf)$/.test(name);

  if (!PROOF_MIMES.includes(file.type) && !extensionAllowed) {
    return 'File bukti harus berformat JPG, PNG, atau PDF.';
  }

  if (file.size > PROOF_MAX_BYTES) {
    return 'Ukuran file bukti maksimal 5 MB. Kompres atau pilih file yang lebih kecil.';
  }

  return '';
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Memuat Snap.js sekali saja; transaksi tetap dibuat di backend. */
function loadSnapScript(url, clientKey) {
  if (window.snap) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${url}?clientKey=${encodeURIComponent(clientKey)}`;
    script.dataset.midtransSnap = 'true';
    script.setAttribute('data-client-key', clientKey);
    script.onload = resolve;
    script.onerror = () => reject(new Error('Gagal memuat halaman pembayaran.'));
    document.head.appendChild(script);
  });
}

export default function TenantBillsPage() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [bankInfo, setBankInfo] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [proofFile, setProofFile] = useState(null);
  const [proofError, setProofError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [onlineFeedback, setOnlineFeedback] = useState('');
  const [onlineTone, setOnlineTone] = useState('info');
  const [payingId, setPayingId] = useState(null);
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

  useEffect(() => {
    const target = window.location.hash?.slice(1);
    if (!target) return;
    const element = document.getElementById(target);
    if (element) {
      setTimeout(() => element.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    }
  }, [invoices]);

  useEffect(() => {
    if (!selectedInvoice) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !submitting) setSelectedInvoice(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedInvoice, submitting]);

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

    setFeedback(`Mengunduh kuitansi ${inv.number}…`);
    openFile(`/tenant/payments/${approved.id}/receipt`, `Kuitansi_${inv.number}.pdf`)
      .then(() => setFeedback(`Kuitansi ${inv.number} berhasil diunduh.`))
      .catch(() => {
        setFeedback('');
        alert('Gagal mengunduh kuitansi.');
      });
  };

  const handleUploadProof = async (e) => {
    e.preventDefault();
    if (!selectedInvoice) return;

    const problem = validateProofFile(proofFile);
    if (problem) {
      setProofError(problem);
      return;
    }

    setSubmitting(true);
    setFeedback('');
    setProofError('');
    try {
      const fd = new FormData();
      fd.append('amount', selectedInvoice.balance);
      fd.append('paid_at', paidAt);
      fd.append('proof', proofFile);
      await api.post(`/tenant/invoices/${selectedInvoice.id}/payments`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        // Jangan biarkan tombol berputar tanpa batas saat koneksi lambat.
        timeout: 60_000,
      });
      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === selectedInvoice.id ? { ...inv, status: 'pending_verification' } : inv
        )
      );
      // Muat ulang agar daftar pembayaran (dan banner penolakan lama) ikut segar.
      await reloadInvoices();
      setSelectedInvoice(null);
      setProofFile(null);
      setFeedback('Bukti transfer berhasil diunggah. Status berubah menjadi Menunggu Verifikasi.');
    } catch (err) {
      if (err?.code === 'ECONNABORTED') {
        setFeedback(
          'Unggahan melebihi batas waktu. Periksa koneksi, lalu pilih file berukuran maksimal 5 MB.'
        );
      } else {
        setFeedback(
          getSafeApiError(
            err,
            'Bukti pembayaran belum dapat dikirim. Pastikan file JPG, PNG, atau PDF berukuran maksimal 5 MB.'
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const reloadInvoices = () =>
    api
      .get('/tenant/invoices')
      .then((res) => setInvoices(res.data?.data || []))
      .catch(() => {});

  /** Menanyakan status transaksi gateway ke backend setelah Snap selesai. */
  const verifyGatewayPayment = async (paymentId) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const res = await api.post(`/tenant/payments/${paymentId}/sync`);
        const status = res.data?.data?.payment?.status;
        if (status === 'approved') return 'approved';
        if (status === 'rejected') return 'rejected';
      } catch {
        // Gateway mungkin belum mencatat settlement; ulangi sebentar lagi.
      }
      if (attempt < 2) await sleep(1500);
    }

    return null;
  };

  const payOnline = async (inv) => {
    setPayingId(inv.id);
    setOnlineFeedback('');
    setOnlineTone('info');

    try {
      const res = await api.post(`/tenant/invoices/${inv.id}/snap-token`);
      const data = res.data?.data;

      await loadSnapScript(data.snap_js_url, data.client_key);

      window.snap.pay(data.token, {
        onSuccess: async () => {
          setOnlineFeedback('Pembayaran diterima. Memverifikasi status ke gateway…');
          const status = await verifyGatewayPayment(data.payment_id);
          await reloadInvoices();
          setPayingId(null);

          if (status === 'approved') {
            setOnlineTone('success');
            setOnlineFeedback('Pembayaran online berhasil. Tagihan sudah lunas.');
          } else if (status === 'rejected') {
            setOnlineTone('error');
            setOnlineFeedback('Pembayaran gateway gagal. Silakan coba lagi atau gunakan transfer manual.');
          } else {
            setOnlineTone('info');
            setOnlineFeedback(
              'Pembayaran diterima dan sedang diproses. Status tagihan diperbarui otomatis setelah gateway mengonfirmasi.'
            );
          }
        },
        onPending: () => {
          setPayingId(null);
          setOnlineTone('info');
          setOnlineFeedback('Pembayaran masih menunggu penyelesaian di gateway.');
          reloadInvoices();
        },
        onError: () => {
          setPayingId(null);
          setOnlineTone('error');
          setOnlineFeedback('Pembayaran online belum berhasil. Silakan coba lagi atau gunakan transfer manual.');
        },
        onClose: () => {
          setPayingId(null);
          setOnlineTone('info');
          setOnlineFeedback('Jendela pembayaran ditutup. Tagihan belum dibayar dan masih dapat dibayar kapan saja.');
          reloadInvoices();
        },
      });
    } catch (err) {
      setPayingId(null);
      setOnlineTone('error');
      setOnlineFeedback(
        getSafeApiError(
          err,
          'Pembayaran online belum tersedia. Gunakan transfer manual dan unggah bukti pembayaran.'
        )
      );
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

          {onlineFeedback && (
            <p
              role={onlineTone === 'error' ? 'alert' : 'status'}
              className={`mt-4 border-l-4 px-4 py-3 text-sm ${
                onlineTone === 'error'
                  ? 'border-[#B42318] bg-[#FDF1F0] text-[#B42318]'
                  : onlineTone === 'success'
                    ? 'border-[#14532D] bg-[#EEF4EF] text-[#112A1C]'
                    : 'border-[#CFC9BC] bg-[#F8F6F1] text-[#4B5850]'
              }`}
            >
              {onlineFeedback}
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
                // Transaksi Snap yang batal/kedaluwarsa bukan "bukti ditolak".
                const lastPayment = inv.payments?.filter((p) => p.method !== 'gateway').at(-1);

                return (
                  <li
                    key={inv.id}
                    id={`invoice-${inv.id}`}
                    className="grid scroll-mt-24 gap-x-8 gap-y-4 py-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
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
                        <>
                          <button
                            type="button"
                            onClick={() => payOnline(inv)}
                            disabled={payingId === inv.id}
                            className={primaryButton}
                          >
                            {payingId === inv.id ? 'Membuka pembayaran…' : 'Bayar Online'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice({ ...inv, balance })}
                            aria-label="Upload Bukti Transfer"
                            className={secondaryButton}
                          >
                            Unggah Bukti Transfer
                          </button>
                        </>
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

            <p className="mt-3 text-xs text-[#7A867E]">
              Nominal transfer harus sama dengan sisa tagihan. Pembayaran sebagian belum didukung.
            </p>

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
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setProofFile(file);
                    setProofError(validateProofFile(file));
                  }}
                  className={`${fieldClass} text-xs`}
                />
                <p className={`mt-1 text-xs ${proofError ? 'font-semibold text-[#B42318]' : 'text-[#7A867E]'}`}>
                  {proofError || 'JPG, PNG, atau PDF, maksimal 5 MB.'}
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting || Boolean(proofError) || !proofFile}
                className={`${primaryButton} w-full`}
              >
                {submitting ? 'Mengunggah Bukti...' : 'Kirim Bukti Pembayaran'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
