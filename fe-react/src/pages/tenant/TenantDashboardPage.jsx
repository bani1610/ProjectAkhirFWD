import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDateOnly, getSafeApiError } from '../../lib/format';
import { isAuthenticated } from '../../services/auth';
import { LoadingState, ErrorState } from '../../components/states';

const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] px-4 py-2 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] ${focusRing}`;

// Status tagihan aktif: titik warna + label.
const INVOICE_STATUS = {
  unpaid: { label: 'Belum Bayar', dot: 'bg-[#C27803]' },
  pending_verification: { label: 'Menunggu Verifikasi', dot: 'bg-[#2F5D9E]' },
  overdue: { label: 'Terlambat', dot: 'bg-[#B42318]' },
};
const invoiceStatusOf = (status) =>
  INVOICE_STATUS[status] ?? { label: 'Lunas', dot: 'bg-[#14532D]' };

export default function TenantDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [nextPeriod, setNextPeriod] = useState(6);
  // Harga per periode dari tipe kamar (database) dan hitungan keluhan milik penyewa.
  // Endpoint /tenant/dashboard belum mengirim keduanya, jadi diambil dari endpoint lain.
  const [typePrices, setTypePrices] = useState([]);
  const [complaintStats, setComplaintStats] = useState({ total: 0, open: 0 });
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [periodFeedback, setPeriodFeedback] = useState('');
  const [periodFeedbackType, setPeriodFeedbackType] = useState('success');

  useEffect(() => {
    // Guard: redirect ke login jika belum authenticated
    if (!isAuthenticated()) {
      navigate('/login', { replace: true });
      return;
    }

    // Data tambahan bersifat opsional: kalau gagal, dashboard tetap tampil.
    const optional = (request) => request.catch(() => null);

    Promise.all([
      api.get('/tenant/dashboard'),
      optional(api.get('/room-types')),
      optional(api.get('/tenant/complaints')),
    ])
      .then(([dashboardRes, typesRes, complaintsRes]) => {
        const payload = dashboardRes.data?.data;
        setData(payload);
        if (payload?.occupancy?.next_period_months) {
          setNextPeriod(payload.occupancy.next_period_months);
        }

        // Pilihan periode: harga tipe kamar yang ditempati penyewa.
        const types = Array.isArray(typesRes?.data?.data) ? typesRes.data.data : [];
        const myType = types.find((t) => t.name === payload?.occupancy?.room?.type_name);
        setTypePrices(Array.isArray(myType?.prices) ? myType.prices : []);

        // Keluhan "masih ditangani" = semua yang belum dikonfirmasi selesai oleh penyewa.
        const list = complaintsRes?.data?.data?.complaints;
        if (Array.isArray(list)) {
          setComplaintStats({
            total: list.length,
            open: list.filter((c) => c.status !== 'confirmed').length,
          });
        }
      })
      .catch((err) => {
        if (err?.response?.status === 401) {
          navigate('/login', { replace: true });
          return;
        }
        setError(getSafeApiError(err, 'Ringkasan belum dapat dimuat. Silakan coba lagi.'));
      });
  }, [navigate]);

  const handleSaveNextPeriod = async () => {
    const available = (data?.prices?.length ? data.prices : typePrices) || [];
    if (available.length === 0) {
      setPeriodFeedbackType('error');
      setPeriodFeedback('Pilihan periode belum tersedia untuk tipe kamar Anda.');
      return;
    }

    if (!available.some((price) => price.period_months === nextPeriod)) {
      setPeriodFeedbackType('error');
      setPeriodFeedback('Pilih salah satu periode yang tersedia terlebih dahulu.');
      return;
    }

    setSavingPeriod(true);
    setPeriodFeedback('');
    try {
      await api.patch('/tenant/occupancy/next-period', { next_period_months: nextPeriod });
      setPeriodFeedbackType('success');
      setPeriodFeedback('Pilihan periode bayar berikutnya berhasil disimpan.');
    } catch (err) {
      setPeriodFeedbackType('error');
      setPeriodFeedback(
        getSafeApiError(err, 'Pilihan periode belum dapat disimpan. Silakan coba lagi.')
      );
    } finally {
      setSavingPeriod(false);
    }
  };

  const formatRp = (n) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(n || 0);

  // Pakai data dari dashboard kalau backend nanti mengirimnya, kalau tidak pakai hasil endpoint lain.
  const prices = data?.prices?.length ? data.prices : typePrices;
  const openComplaints = data?.open_complaints_count ?? complaintStats.open;

  // Loading state
  if (!data && !error) {
    return <LoadingState message="Memuat ringkasan penghuni..." />;
  }

  // Error state
  if (error) {
    return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  }

  const room = data.occupancy?.room;
  const invoice = data.active_invoice;
  const invoiceStatus = invoice ? invoiceStatusOf(invoice.status) : null;
  // Kompatibel dengan respons lama: active_until dipakai bila field baru belum ada.
  const paidUntil = data.occupancy?.paid_until ?? data.occupancy?.active_until;
  const currentPeriodEnd = data.occupancy?.current_period_end ?? data.occupancy?.active_until;

  return (
    <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        {/* Sapaan */}
        <header className="border-b border-[#E5E1D8] pb-6">
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Halo, {data.user?.name}
          </h1>
          <p className="mt-1 text-[#4B5850]">
            Kamar {room?.number}, lantai {room?.floor}
            {room?.type_name ? `, tipe ${room.type_name}` : ''}
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-12 gap-y-3 text-sm">
            <div>
              <dt className="text-[#7A867E]">
                {paidUntil ? 'Masa sewa aktif hingga' : 'Periode tagihan berlaku hingga'}
              </dt>
              <dd className="mt-0.5 font-semibold text-[#112A1C]">
                {formatDateOnly(paidUntil || currentPeriodEnd) || '-'}
              </dd>
              {!data.occupancy?.paid_until && !data.occupancy?.active_until && currentPeriodEnd && (
                <dd className="mt-0.5 text-xs text-[#7A867E]">Belum ada pembayaran lunas.</dd>
              )}
            </div>
            {Number(data.occupancy?.rent_credit_balance) > 0 && (
              <div>
                <dt className="text-[#7A867E]">Kredit sewa tersisa</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-[#112A1C]">
                  {formatRp(data.occupancy.rent_credit_balance)}
                </dd>
              </div>
            )}
          </dl>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/penghuni/tagihan" className={primaryButton}>
              Bayar atau unggah bukti
            </Link>
            <Link to="/penghuni/keluhan" className={secondaryButton}>
              Buat keluhan
            </Link>
          </div>
        </header>

        {/* Tagihan aktif */}
        <section aria-labelledby="tagihan-aktif" className="pt-7">
          <h2 id="tagihan-aktif" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            {invoice ? 'Tagihan yang perlu dibayar' : 'Tidak ada tagihan aktif'}
          </h2>

          {invoice ? (
            <div className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <div>
                <p className="inline-flex items-center gap-2 text-sm text-[#112A1C]">
                  <span className={`size-2 rounded-full ${invoiceStatus.dot}`} aria-hidden="true" />
                  {invoiceStatus.label}
                </p>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex flex-wrap gap-x-3">
                    <dt className="w-32 shrink-0 text-[#7A867E]">Nomor tagihan</dt>
                    <dd className="font-semibold text-[#112A1C]">{invoice.number}</dd>
                  </div>
                  <div className="flex flex-wrap gap-x-3">
                    <dt className="w-32 shrink-0 text-[#7A867E]">Periode sewa ({invoice.period_months} bulan)</dt>
                    <dd className="font-semibold text-[#112A1C]">
                      {`${formatDateOnly(invoice.period_start)} s/d ${formatDateOnly(invoice.period_end)}`}
                    </dd>
                  </div>
                  <div className="flex flex-wrap gap-x-3">
                    <dt className="w-32 shrink-0 text-[#7A867E]">Jatuh tempo</dt>
                    <dd className="font-semibold text-[#112A1C]">{formatDateOnly(invoice.due_date)}</dd>
                  </div>
                </dl>
              </div>
              <div className="sm:text-right">
                <p className="text-xs text-[#7A867E]">Sisa tagihan</p>
                <p className="text-2xl font-semibold tabular-nums text-[#14532D]">
                  {formatRp(invoice.outstanding_amount ?? invoice.amount)}
                </p>
                <Link to="/penghuni/tagihan" className={`${primaryButton} mt-3`}>
                  {invoice.status === 'pending_verification' ? 'Lihat Status Pembayaran' : 'Bayar Tagihan'}
                </Link>
              </div>
            </div>
          ) : (
            <p className="mt-3 max-w-prose text-sm text-[#4B5850]">
              Tidak ada tagihan yang perlu dibayar saat ini. Riwayat dan kuitansi tersedia di menu Tagihan.
            </p>
          )}
        </section>

        {/* Pilihan periode bayar berikutnya */}
        <section aria-labelledby="lama-sewa" className="mt-9 border-t border-[#E5E1D8] pt-7">
          <h2 id="lama-sewa" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Lama sewa berikutnya
          </h2>
          <p className="mt-1 text-sm text-[#4B5850]">
            Pilih lama sewa yang Anda inginkan untuk tagihan berikutnya.
          </p>

          {prices.length === 0 && (
            <p className="mt-3 text-sm text-[#7A867E]">Pilihan periode belum tersedia untuk tipe kamar Anda.</p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-3">
            {prices.map((p) => {
              const selected = nextPeriod === p.period_months;
              return (
                <button
                  key={p.period_months}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setNextPeriod(p.period_months)}
                  className={`cursor-pointer rounded-md border px-3 py-3 text-left transition ${focusRing} ${
                    selected
                      ? 'border-[#14532D] bg-[#EEF4EF] ring-1 ring-[#14532D]'
                      : 'border-[#CFC9BC] bg-white hover:bg-[#F1EDE3]'
                  }`}
                >
                  <span className="block text-sm font-semibold text-[#112A1C]">{p.period_months} Bulan</span>
                  <span className="mt-0.5 block text-xs tabular-nums text-[#4B5850]">{formatRp(p.price)}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#7A867E]">Pilihan ini digunakan saat tagihan berikutnya dibuat.</p>
            <button
              type="button"
              disabled={
                savingPeriod ||
                prices.length === 0 ||
                !prices.some((price) => price.period_months === nextPeriod)
              }
              onClick={handleSaveNextPeriod}
              className={primaryButton}
            >
              {savingPeriod ? 'Menyimpan...' : 'Simpan Pilihan Periode'}
            </button>
          </div>
          {periodFeedback && (
            <p
              role="status"
              className={`mt-3 text-sm font-medium ${
                periodFeedbackType === 'success' ? 'text-[#14532D]' : 'text-[#B42318]'
              }`}
            >
              {periodFeedback}
            </p>
          )}
        </section>
      </div>

      {/* Keluhan */}
      <aside className="lg:border-l lg:border-[#E5E1D8] lg:pl-8">
        <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Status keluhan Anda</h2>
        <p className="mt-1 text-sm text-[#4B5850]">
          Laporkan kerusakan atau fasilitas yang tidak sesuai, lengkap dengan foto.
        </p>
        <p className="mt-5 text-sm text-[#7A867E]">Keluhan yang masih ditangani</p>
        <p className="text-3xl font-semibold tabular-nums text-[#112A1C]">{openComplaints} Keluhan</p>
        <p className="mt-1 text-xs text-[#7A867E]">
          Total {complaintStats.total} keluhan yang pernah Anda kirim
        </p>
        <div className="mt-5 flex flex-col items-start gap-3">
          <Link to="/penghuni/keluhan" className={primaryButton}>
            Lihat keluhan
          </Link>
          <Link
            to="/penghuni/kamar"
            className={`text-sm font-semibold text-[#1B6B3A] underline-offset-4 hover:underline ${focusRing}`}
          >
            Detail kamar dan peraturan
          </Link>
        </div>
      </aside>
    </div>
  );
}
