import { useState, useEffect, useRef } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDateOnly, getSafeApiError } from '../../lib/format';
import { compressImage } from '../../lib/compressImage';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState, EmptyState } from '../../components/states';
import { panel, panelBody } from '../../components/surface';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] min-h-11 px-4 py-2 text-sm font-semibold text-[#112A1C] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#F1EDE3] ${focusRing}`;
// Teks 16px di ponsel agar iOS tidak memperbesar halaman saat kolom difokuskan.
const fieldClass = `w-full rounded-md border border-[#7A867E] bg-white px-3 py-2 text-base text-[#112A1C] md:text-sm ${focusRing}`;

// Status tagihan: titik warna + label, tanpa lencana berwarna.
const STATUS = {
  unpaid: { label: 'Belum bayar', dot: 'bg-[#7A867E]' },
  pending_verification: { label: 'Menunggu verifikasi', dot: 'bg-[#C27803]' },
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

// Tanggal lokal (bukan UTC): toISOString() memberi tanggal kemarin sebelum 07.00 WIB.
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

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
  const [paidAt, setPaidAt] = useState(todayLocal);
  const [proofFile, setProofFile] = useState(null);
  const [proofError, setProofError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [feedback, setFeedback] = useState({ tone: 'info', text: '' });
  const dialogRef = useRef(null);
  const feedbackRef = useRef(null);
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

  // Fokus masuk ke dialog saat dibuka dan kembali ke tombol pemicu saat ditutup.
  const dialogOpen = Boolean(selectedInvoice);
  useEffect(() => {
    if (!dialogOpen) return undefined;
    const opener = document.activeElement;
    dialogRef.current?.focus();
    // Setelah unggah berhasil tombol pemicu hilang (tagihan tidak lagi bisa dibayar): fokus ke pesan hasil.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sengaja membaca ref saat cleanup: pesan baru muncul setelah dialog ditutup
    return () => (opener?.isConnected ? opener : feedbackRef.current)?.focus?.();
  }, [dialogOpen]);

  // Esc menutup dialog; Tab berputar di dalam dialog. Dipasang di document agar tetap bekerja
  // saat fokus terlanjur di luar dialog atau di tombol yang sedang nonaktif (mis. saat mengunggah).
  useEffect(() => {
    if (!dialogOpen) return undefined;
    const onKey = (e) => {
      const panel = dialogRef.current;
      if (!panel) return;
      if (e.key === 'Escape') {
        if (!submitting) setSelectedInvoice(null);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = panel.querySelectorAll('button:not(:disabled), input');
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active) || active === panel || active.disabled) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialogOpen, submitting]);

  // Pesan hasil ada di atas daftar; di ponsel tagihan yang diproses bisa jauh di bawah, jadi gulir ke pesannya.
  useEffect(() => {
    if (feedback.text) feedbackRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [feedback.text]);

  const notify = (tone, text) => setFeedback({ tone, text });

  const openDialog = (inv, balance) => {
    setPaidAt(todayLocal());
    setProofFile(null);
    setProofError('');
    setUploadError('');
    setSelectedInvoice({ ...inv, balance });
  };

  const closeDialog = () => {
    if (!submitting) setSelectedInvoice(null);
  };

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID').format(n || 0);

  // Kuitansi melekat pada pembayaran yang diterima, bukan pada tagihan.
  const downloadReceipt = (inv) => {
    const approved = (inv.payments || []).find((p) => p.status === 'approved');
    if (!approved) {
      notify('error', `Kuitansi ${inv.number} belum tersedia. Muat ulang halaman, lalu coba lagi.`);
      return;
    }

    notify('info', `Mengunduh kuitansi ${inv.number}…`);
    openFile(`/tenant/payments/${approved.id}/receipt`, `Kuitansi_${inv.number}.pdf`)
      .then(() => notify('success', `Kuitansi ${inv.number} berhasil diunduh.`))
      .catch(() =>
        notify('error', `Kuitansi ${inv.number} belum dapat diunduh. Periksa koneksi, lalu coba lagi.`)
      );
  };

  const handleUploadProof = async (e) => {
    e.preventDefault();
    if (!selectedInvoice || submitting) return;

    const problem = validateProofFile(proofFile);
    if (problem) {
      setProofError(problem);
      return;
    }

    setSubmitting(true);
    setUploadError('');
    setProofError('');
    try {
      const fd = new FormData();
      fd.append('amount', selectedInvoice.balance);
      fd.append('paid_at', paidAt);
      fd.append('proof', await compressImage(proofFile));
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
      notify(
        'success',
        'Bukti transfer terkirim dan menunggu verifikasi pemilik. Anda akan mendapat notifikasi setelah bukti diperiksa.'
      );
    } catch (err) {
      if (err?.code === 'ECONNABORTED') {
        setUploadError('Unggahan melebihi batas waktu. Periksa koneksi, lalu kirim ulang.');
      } else {
        setUploadError(
          getSafeApiError(
            err,
            'Bukti transfer belum terkirim. Pastikan file JPG, PNG, atau PDF berukuran maksimal 5 MB, lalu kirim ulang.'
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
            notify('error', 'Pembayaran online gagal. Coba lagi, atau transfer manual lalu unggah buktinya.');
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
          notify('error', 'Pembayaran online belum berhasil. Coba lagi, atau transfer manual lalu unggah buktinya.');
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
        getSafeApiError(err, 'Pembayaran online belum dapat dibuka. Coba lagi, atau transfer manual lalu unggah buktinya.')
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
      <div
        className={`grid gap-x-14 gap-y-10 ${bankInfo ? 'lg:grid-cols-[minmax(0,1fr)_19rem]' : ''}`}
      >
        <div>
          <header className="page-hero">
            <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
              Tagihan sewa
            </h1>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
              DP dan saldo sewa otomatis memotong tagihan. Bayar sisanya secara online, atau
              transfer manual lalu unggah buktinya.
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
                          <strong>Bukti transfer ditolak.</strong> Unggah ulang bukti yang benar atau bayar
                          online.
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
                        <>
                          <button
                            type="button"
                            onClick={() => payOnline(inv)}
                            disabled={payingId === inv.id}
                            aria-label={`Bayar online tagihan ${inv.number}`}
                            className={primaryButton}
                          >
                            {payingId === inv.id ? 'Membuka pembayaran…' : 'Bayar online'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openDialog(inv, balance)}
                            aria-label={`Unggah bukti transfer tagihan ${inv.number}`}
                            className={secondaryButton}
                          >
                            Unggah bukti transfer
                          </button>
                        </>
                      )}
                      {inv.status === 'paid' && (
                        <button
                          type="button"
                          onClick={() => downloadReceipt(inv)}
                          aria-label={`Unduh kuitansi PDF tagihan ${inv.number}`}
                          className={secondaryButton}
                        >
                          Unduh kuitansi PDF
                        </button>
                      )}
                    </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {bankInfo && (
          <aside>
            <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Transfer ke rekening ini</h2>
            <p className="mt-1 text-sm text-[#4B5850]">
              Untuk transfer manual. Setelah transfer, unggah buktinya pada tagihan terkait.
            </p>
            <dl className={`${panel} ${panelBody} mt-3 space-y-3 text-sm`}>
              <div>
                <dt className="text-[#5F6B63]">Bank</dt>
                <dd className="mt-0.5 font-semibold text-[#112A1C]">{bankInfo.bank_name}</dd>
              </div>
              <div>
                <dt className="text-[#5F6B63]">Nomor rekening</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums text-[#14532D]">
                  {bankInfo.bank_account_number}
                </dd>
              </div>
              <div>
                <dt className="text-[#5F6B63]">Atas nama</dt>
                <dd className="mt-0.5 font-semibold text-[#112A1C]">{bankInfo.bank_account_name}</dd>
              </div>
            </dl>
          </aside>
        )}
      </div>

      {/* Dialog unggah bukti transfer */}
      {selectedInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#112A1C]/50 p-4"
          onMouseDown={(e) => {
            // Klik di luar dialog menutupnya; isinya hanya tanggal dan file, mudah diisi ulang.
            if (e.target === e.currentTarget) closeDialog();
          }}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="judul-unggah-bukti"
            className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-[#E5E1D8] bg-white p-5 shadow-xl outline-none sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id="judul-unggah-bukti" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                Unggah bukti transfer
              </h2>
              <button
                type="button"
                onClick={closeDialog}
                disabled={submitting}
                className={`-mr-2 -mt-2 min-h-11 cursor-pointer rounded-md px-3 text-sm font-semibold text-[#4B5850] hover:text-[#112A1C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`}
              >
                Tutup
              </button>
            </div>

            <dl className="mt-4 space-y-1 border-y border-[#E5E1D8] py-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-[#5F6B63]">Tagihan</dt>
                <dd className="font-semibold text-[#112A1C]">{selectedInvoice.number}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#5F6B63]">Sisa yang perlu dibayar</dt>
                <dd className="font-semibold tabular-nums text-[#14532D]">
                  {formatRp(selectedInvoice.balance)}
                </dd>
              </div>
              {bankInfo && (
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5F6B63]">Transfer ke</dt>
                  <dd className="text-right font-semibold text-[#112A1C]">
                    {bankInfo.bank_name} <span className="tabular-nums">{bankInfo.bank_account_number}</span>
                    <span className="block font-normal text-[#4B5850]">a.n. {bankInfo.bank_account_name}</span>
                  </dd>
                </div>
              )}
            </dl>

            <p className="mt-3 text-sm text-[#4B5850]">
              Nominal transfer harus sama dengan sisa tagihan. Pembayaran sebagian belum didukung.
              Setelah bukti dikirim, pemilik memeriksanya dan Anda akan mendapat notifikasi hasilnya.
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
                  max={todayLocal()}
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
                  aria-describedby="bantuan-file-bukti"
                  aria-invalid={Boolean(proofError)}
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setProofFile(file);
                    setProofError(validateProofFile(file));
                    setUploadError('');
                  }}
                  className={fieldClass}
                />
                <p
                  id="bantuan-file-bukti"
                  role={proofError ? 'alert' : undefined}
                  className={`mt-1 text-xs ${proofError ? 'font-semibold text-[#B42318]' : 'text-[#5F6B63]'}`}
                >
                  {proofError || 'JPG, PNG, atau PDF, maksimal 5 MB.'}
                </p>
              </div>
              {uploadError && (
                <p role="alert" className="border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
                  {uploadError}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting || Boolean(proofError) || !proofFile}
                className={`${primaryButton} w-full`}
              >
                {submitting ? 'Mengunggah bukti…' : 'Kirim bukti transfer'}
              </button>
              <p role="status" className="sr-only">
                {submitting ? 'Mengunggah bukti transfer. Mohon tunggu.' : ''}
              </p>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
