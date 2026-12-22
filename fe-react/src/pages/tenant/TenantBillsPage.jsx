import { useState, useEffect, useRef } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDateOnly, getSafeApiError } from '../../lib/format';
import { receiptPayment } from '../../lib/receipt';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState, EmptyState } from '../../components/states';
import { panel, panelBody } from '../../components/surface';
import ReceiptButton from '../../components/ReceiptButton';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] min-h-11 px-4 py-2 text-sm font-semibold text-[#112A1C] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#F1EDE3] ${focusRing}`;

// Status tagihan: titik warna + label, tanpa lencana berwarna.
const STATUS = {
  unpaid: { label: 'Belum bayar', dot: 'bg-[#7A867E]' },
  pending_verification: { label: 'Menunggu verifikasi', dot: 'bg-[#C27803]' },
  paid: { label: 'Lunas', dot: 'bg-[#14532D]' },
  overdue: { label: 'Terlambat', dot: 'bg-[#B42318]' },
  cancelled: { label: 'Dibatalkan', dot: 'bg-[#7A867E]' },
};
const statusOf = (status) => STATUS[status] ?? STATUS.unpaid;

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
  const [feedback, setFeedback] = useState({ tone: 'info', text: '' });
  const feedbackRef = useRef(null);
  const [payingId, setPayingId] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true });
      return;
    }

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

  // Pesan hasil ada di atas daftar; di ponsel tagihan yang diproses bisa jauh di bawah, jadi gulir ke pesannya.
  useEffect(() => {
    if (feedback.text) feedbackRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [feedback.text]);

  const notify = (tone, text) => setFeedback({ tone, text });

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID').format(n || 0);

  // Kuitansi melekat pada pembayaran yang diterima, bukan pada tagihan.
  const downloadReceipt = async (inv) => {
    // Pesan lama dibersihkan; selama mengunduh, penandanya spinner di tombol.
    notify('info', '');
    let payment = receiptPayment(inv);
    if (!payment) {
      // Daftar di layar bisa basi (mis. pelunasan baru dikonfirmasi Midtrans): ambil ulang sekali sebelum menyerah.
      try {
        const res = await api.get('/tenant/invoices');
        const fresh = res.data?.data || [];
        setInvoices(fresh);
        payment = receiptPayment(fresh.find((i) => i.id === inv.id));
      } catch {
        // Jatuh ke pesan di bawah.
      }
    }
    if (!payment) {
      notify('error', `Kuitansi ${inv.number} belum tersedia. Pembayaran belum tercatat diterima; coba lagi sebentar lagi atau hubungi pemilik kost.`);
      return;
    }

    await openFile(`/tenant/payments/${payment.id}/receipt`, `Kuitansi_${inv.number}.pdf`)
      .then(() => notify('success', `Kuitansi ${inv.number} berhasil diunduh.`))
      .catch((err) => {
        const status = err?.response?.status;
        const detail = getSafeApiError(err, '') || (status ? `Server menjawab kode ${status}.` : 'Server tidak merespons; periksa koneksi.');
        notify('error', `Kuitansi ${inv.number} belum dapat diunduh. ${detail}`);
      });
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
    notify('info', '');

    try {
      const res = await api.post(`/tenant/invoices/${inv.id}/snap-token`);
      const data = res.data?.data;

      await loadSnapScript(data.snap_js_url, data.client_key);

      window.snap.pay(data.token, {
        onSuccess: async () => {
          notify('info', 'Pembayaran diterima. Memeriksa status pembayaran…');
          const status = await verifyGatewayPayment(data.payment_id);
          await reloadInvoices();
          setPayingId(null);

          if (status === 'approved') {
            notify('success', 'Pembayaran online berhasil. Tagihan sudah lunas.');
          } else if (status === 'rejected') {
            notify('error', 'Pembayaran online gagal. Coba lagi, atau hubungi pemilik kost untuk membayar tunai.');
          } else {
            notify(
              'info',
              'Pembayaran diterima dan sedang diproses. Status tagihan berubah otomatis setelah pembayaran dikonfirmasi; Anda tidak perlu membayar lagi.'
            );
          }
        },
        onPending: () => {
          setPayingId(null);
          notify(
            'info',
            'Pembayaran belum selesai. Selesaikan sesuai petunjuk pembayaran yang Anda terima; status tagihan berubah otomatis setelah dana diterima.'
          );
          reloadInvoices();
        },
        onError: () => {
          setPayingId(null);
          notify('error', 'Pembayaran online belum berhasil. Coba lagi, atau hubungi pemilik kost untuk membayar tunai.');
        },
        onClose: () => {
          setPayingId(null);
          notify('info', 'Jendela pembayaran ditutup. Tagihan belum dibayar dan masih dapat dibayar kapan saja.');
          reloadInvoices();
        },
      });
    } catch (err) {
      setPayingId(null);
      notify(
        'error',
        getSafeApiError(err, 'Pembayaran online belum dapat dibuka. Coba lagi, atau hubungi pemilik kost untuk membayar tunai.')
      );
    }
  };

  if (loading) {
    return <LoadingState />;
  }

  if (error) {
    return (
      <>
        <ErrorState message={error} />
        <button type="button" onClick={() => window.location.reload()} className={`${secondaryButton} mt-4`}>
          Muat ulang halaman
        </button>
      </>
    );
  }

  return (
    <>
      <div>
        <header className="page-hero">
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Tagihan sewa
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            DP dan saldo sewa otomatis memotong tagihan. Bayar sisanya secara online, atau
            tunai langsung ke pemilik kost.
          </p>
        </header>

        {feedback.text && (
          <p
            ref={feedbackRef}
            tabIndex={-1}
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`mt-6 scroll-mt-24 border-l-4 px-4 py-3 text-sm ${focusRing} ${
              feedback.tone === 'error'
                ? 'border-[#B42318] bg-[#FDF1F0] text-[#B42318]'
                : feedback.tone === 'success'
                  ? 'border-[#14532D] bg-[#EEF4EF] text-[#112A1C]'
                  : 'border-[#7A867E] bg-white text-[#4B5850]'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {invoices.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title="Belum ada tagihan"
              text="Tagihan sewa muncul di sini setelah dibuat oleh pemilik kost."
            />
          </div>
        ) : (
          <ul className="mt-6 space-y-4">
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
                  className={`${panel} ${panelBody} scroll-mt-24`}
                >
                  <div>
                    {/* Urutan baca: tagihan apa, statusnya, lalu angka yang harus dibayar. */}
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                      <div>
                        <p className="font-semibold text-[#112A1C]">Sewa {inv.period_months} bulan</p>
                        <p className="text-xs tabular-nums text-[#5F6B63]">{inv.number}</p>
                      </div>
                      <span className="inline-flex items-center gap-2 text-sm text-[#112A1C]">
                        <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                        {status.label}
                      </span>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-[#5F6B63]">Periode sewa</dt>
                        <dd className="mt-0.5 text-[#112A1C]">
                          {formatDateOnly(inv.period_start)} – {formatDateOnly(inv.period_end)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#5F6B63]">Jatuh tempo</dt>
                        <dd className={`mt-0.5 ${inv.status === 'overdue' ? 'font-semibold text-[#B42318]' : 'text-[#112A1C]'}`}>
                          {formatDateOnly(inv.due_date)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#5F6B63]">Total tagihan</dt>
                        <dd className="mt-0.5 tabular-nums text-[#112A1C]">{formatRp(inv.amount)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[#5F6B63]">{balance > 0 ? 'Yang harus dibayar' : 'Sisa tagihan'}</dt>
                        <dd className="mt-0.5 text-lg font-bold tabular-nums text-[#14532D]">{formatRp(balance)}</dd>
                      </div>
                    </dl>
                    {canPay && inv.status === 'overdue' && (
                      <p className="mt-2 text-sm text-[#B42318]">
                        Tagihan ini sudah melewati jatuh tempo. Bayar sekarang, atau hubungi pemilik kost
                        jika ada kendala.
                      </p>
                    )}
                    {canPay && lastPayment?.status === 'rejected' && (
                      <p className="mt-2 border-l-4 border-[#B42318] pl-3 text-sm text-[#B42318]">
                        <strong>Bukti transfer ditolak.</strong> Silakan bayar online atau tunai ke
                        pemilik kost.
                        {lastPayment.reject_reason && ` Alasan pemilik: ${lastPayment.reject_reason}`}
                      </p>
                    )}
                    {inv.status === 'pending_verification' && (
                      <p className="mt-2 border-l-4 border-[#C27803] pl-3 text-sm text-[#4B5850]">
                        Bukti transfer sedang diperiksa pemilik. Anda tidak perlu membayar lagi. Status
                        berubah menjadi Lunas setelah bukti disetujui, dan Anda akan mendapat notifikasi.
                      </p>
                    )}
                    {creditUsed > 0 && (
                      <p className="mt-2 text-sm text-[#14532D]">
                        Dipotong dari saldo sewa: {formatRp(creditUsed)}
                      </p>
                    )}
                  </div>

                  {(canPay || inv.status === 'paid') && (
                  <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#EEEAE2] pt-4">
                    {canPay && (
                      <button
                        type="button"
                        onClick={() => payOnline(inv)}
                        disabled={payingId === inv.id}
                        aria-label={`Bayar online tagihan ${inv.number}`}
                        className={primaryButton}
                      >
                        {payingId === inv.id ? 'Membuka pembayaran…' : 'Bayar online'}
                      </button>
                    )}
                    {inv.status === 'paid' && (
                      <ReceiptButton
                        number={inv.number}
                        label="Unduh kuitansi PDF"
                        onDownload={() => downloadReceipt(inv)}
                        className={secondaryButton}
                      />
                    )}
                  </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
