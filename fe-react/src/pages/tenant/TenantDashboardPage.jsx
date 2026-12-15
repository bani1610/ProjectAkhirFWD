import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDateOnly, getSafeApiError } from '../../lib/format';
import { isAuthenticated } from '../../services/auth';
import { LoadingState, ErrorState } from '../../components/states';
import { panel, panelBody } from '../../components/surface';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] min-h-11 px-4 py-2 text-sm font-semibold text-[#112A1C] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#F1EDE3] ${focusRing}`;

// Status tagihan aktif: titik warna + label.
const INVOICE_STATUS = {
  unpaid: { label: 'Belum bayar', dot: 'bg-[#7A867E]' },
  pending_verification: { label: 'Menunggu verifikasi', dot: 'bg-[#C27803]' },
  overdue: { label: 'Terlambat', dot: 'bg-[#B42318]' },
};
// "5 hari lagi" / "hari ini" / "terlambat 2 hari": lebih mudah dipahami daripada tanggal saja.
const dueHint = (due) => {
  const match = String(due || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(+match[1], +match[2] - 1, +match[3]) - today) / 86_400_000);
  if (days > 0) return { text: `${days} hari lagi`, late: false };
  if (days === 0) return { text: 'hari ini', late: true };
  return { text: `terlambat ${-days} hari`, late: true };
};

const invoiceStatusOf = (status) =>
  INVOICE_STATUS[status] ?? { label: 'Lunas', dot: 'bg-[#14532D]' };

export default function TenantDashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [nextPeriod, setNextPeriod] = useState(null);
  // Pilihan yang sudah tersimpan di server, dibedakan dari pilihan yang baru diklik.
  const [savedPeriod, setSavedPeriod] = useState(null);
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
          setSavedPeriod(payload.occupancy.next_period_months);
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
      setPeriodFeedback('Pilihan lama sewa belum tersedia untuk tipe kamar Anda. Hubungi pemilik kost.');
      return;
    }

    if (!available.some((price) => price.period_months === nextPeriod)) {
      setPeriodFeedbackType('error');
      setPeriodFeedback('Pilih salah satu lama sewa yang tersedia terlebih dahulu.');
      return;
    }

    setSavingPeriod(true);
    setPeriodFeedback('');
    try {
      const res = await api.patch('/tenant/occupancy/next-period', { next_period_months: nextPeriod });
      setSavedPeriod(res.data?.data?.next_period_months ?? nextPeriod);
      setPeriodFeedbackType('success');
      setPeriodFeedback(`Tersimpan: tagihan berikutnya memakai paket ${nextPeriod} bulan. Pemilik kost sudah diberi tahu.`);
    } catch (err) {
      setPeriodFeedbackType('error');
      setPeriodFeedback(
        getSafeApiError(err, 'Lama sewa belum dapat disimpan. Periksa koneksi, lalu coba lagi.')
      );
    } finally {
      setSavingPeriod(false);
    }
  };

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID').format(n || 0);

  // Pakai data dari dashboard kalau backend nanti mengirimnya, kalau tidak pakai hasil endpoint lain.
  const prices = data?.prices?.length ? data.prices : typePrices;
  const openComplaints = data?.open_complaints_count ?? complaintStats.open;

  // Loading state
  if (!data && !error) {
    return <LoadingState />;
  }

  // Error state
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
        <header className="page-hero">
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Halo, {data.user?.name}
          </h1>
          <p className="mt-1 text-[#4B5850]">
            Kamar {room?.number}, lantai {room?.floor}
            {room?.type_name ? `, tipe ${room.type_name}` : ''}
          </p>
          <dl className="mt-5 flex flex-wrap gap-x-12 gap-y-3 text-sm">
            <div>
              <dt className="text-[#5F6B63]">
                {paidUntil ? 'Masa sewa aktif hingga' : 'Periode tagihan berlaku hingga'}
              </dt>
              <dd className="mt-0.5 font-semibold text-[#112A1C]">
                {formatDateOnly(paidUntil || currentPeriodEnd) || '-'}
              </dd>
              {!data.occupancy?.paid_until && !data.occupancy?.active_until && currentPeriodEnd && (
                <dd className="mt-0.5 text-xs text-[#5F6B63]">Belum ada pembayaran lunas.</dd>
              )}
            </div>
            {Number(data.occupancy?.rent_credit_balance) > 0 && (
              <div>
                <dt className="text-[#5F6B63]">Saldo sewa (memotong tagihan berikutnya)</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-[#112A1C]">
                  {formatRp(data.occupancy.rent_credit_balance)}
                </dd>
              </div>
            )}
          </dl>
        </header>

        {/* Tagihan aktif */}
        <section aria-labelledby="tagihan-aktif" className="pt-7">
          <h2 id="tagihan-aktif" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            {!invoice
              ? 'Tidak ada tagihan aktif'
              : invoice.status === 'pending_verification'
                ? 'Tagihan sedang diverifikasi'
                : 'Tagihan yang perlu dibayar'}
          </h2>

          {invoice ? (
            <div className={`${panel} ${panelBody} mt-3 grid gap-x-10 gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end`}>
              <div>
                <p className="inline-flex items-center gap-2 text-sm text-[#112A1C]">
                  <span className={`size-2 rounded-full ${invoiceStatus.dot}`} aria-hidden="true" />
                  {invoiceStatus.label}
                </p>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex flex-wrap gap-x-3">
                    <dt className="w-44 shrink-0 text-[#5F6B63]">Nomor tagihan</dt>
                    <dd className="font-semibold text-[#112A1C]">{invoice.number}</dd>
                  </div>
                  <div className="flex flex-wrap gap-x-3">
                    <dt className="w-44 shrink-0 text-[#5F6B63]">Periode sewa ({invoice.period_months} bulan)</dt>
                    <dd className="font-semibold text-[#112A1C]">
                      {`${formatDateOnly(invoice.period_start)} s.d. ${formatDateOnly(invoice.period_end)}`}
                    </dd>
                  </div>
                  <div className="flex flex-wrap gap-x-3">
                    <dt className="w-44 shrink-0 text-[#5F6B63]">Jatuh tempo</dt>
                    <dd className="font-semibold text-[#112A1C]">
                      {formatDateOnly(invoice.due_date)}
                      {invoice.status !== 'pending_verification' && dueHint(invoice.due_date) && (
                        <span className={`ml-2 font-medium ${dueHint(invoice.due_date).late ? 'text-[#B42318]' : 'text-[#5F6B63]'}`}>
                          ({dueHint(invoice.due_date).text})
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>
              <div className="sm:text-right">
                <p className="text-xs text-[#5F6B63]">Sisa tagihan</p>
                <p className="text-2xl font-semibold tabular-nums text-[#14532D]">
                  {formatRp(invoice.outstanding_amount ?? invoice.amount)}
                </p>
                <Link to="/penghuni/tagihan" className={`${primaryButton} mt-3`}>
                  {invoice.status === 'pending_verification' ? 'Lihat status pembayaran' : 'Bayar tagihan'}
                </Link>
              </div>
            </div>
          ) : (
            <p className={`${panel} ${panelBody} mt-3 text-sm text-[#4B5850]`}>
              Semua tagihan sudah lunas. Riwayat dan kuitansi ada di menu Tagihan.
            </p>
          )}
        </section>

        {/* Pilihan periode bayar berikutnya */}
        <section aria-labelledby="lama-sewa" className="mt-9">
          <h2 id="lama-sewa" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Lama sewa berikutnya
          </h2>
          <p className="mt-1 text-sm text-[#4B5850]">
            Mau bayar untuk berapa bulan ke depan? Pilihan ini dipakai saat tagihan berikutnya dibuat.
          </p>

          <div className={`${panel} ${panelBody} mt-3`}>
          {prices.length === 0 && (
            <p className="text-sm text-[#5F6B63]">Pilihan lama sewa belum tersedia untuk tipe kamar Anda.</p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {prices.map((p) => {
              const selected = nextPeriod === p.period_months;
              const saved = savedPeriod === p.period_months;
              return (
                <button
                  key={p.period_months}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setNextPeriod(p.period_months);
                    setPeriodFeedback('');
                  }}
                  className={`cursor-pointer rounded-md border px-2 py-3 text-left sm:px-3 transition ${focusRing} ${
                    selected
                      ? 'border-[#14532D] bg-[#EEF4EF] ring-1 ring-[#14532D]'
                      : 'border-[#CFC9BC] bg-white hover:bg-[#F1EDE3]'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold text-[#112A1C]">
                    {p.period_months} bulan
                    {saved && (
                      <span className="rounded-full bg-[#14532D] px-2 py-0.5 text-[11px] font-semibold text-white">
                        Tersimpan
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs tabular-nums text-[#4B5850]">
                    {formatRp(p.price)}
                    {p.period_months > 1 && (
                      <span className="block text-[#5F6B63]">≈ {formatRp(Math.round(p.price / p.period_months))}/bulan</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#5F6B63]">
              {nextPeriod !== null && nextPeriod !== savedPeriod
                ? 'Pilihan belum disimpan. Tekan Simpan agar dipakai pada tagihan berikutnya.'
                : 'Pilihan bertanda Tersimpan dipakai saat tagihan berikutnya dibuat.'}
            </p>
            <button
              type="button"
              disabled={
                savingPeriod ||
                nextPeriod === savedPeriod ||
                prices.length === 0 ||
                !prices.some((price) => price.period_months === nextPeriod)
              }
              onClick={handleSaveNextPeriod}
              className={primaryButton}
            >
              {savingPeriod ? 'Menyimpan…' : 'Simpan lama sewa'}
            </button>
          </div>
          {periodFeedback && (
            <p
              role={periodFeedbackType === 'success' ? 'status' : 'alert'}
              className={`mt-3 text-sm font-medium ${
                periodFeedbackType === 'success' ? 'text-[#14532D]' : 'text-[#B42318]'
              }`}
            >
              {periodFeedback}
            </p>
          )}
          </div>
        </section>
      </div>

      {/* Keluhan */}
      <aside>
        <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Status keluhan Anda</h2>
        <p className="mt-1 text-sm text-[#4B5850]">
          Laporkan kerusakan atau fasilitas yang tidak sesuai, lengkap dengan foto.
        </p>
        <div className={`${panel} ${panelBody} mt-3`}>
        <p className="text-sm text-[#4B5850]">Keluhan yang masih ditangani</p>
        <p className="text-3xl font-semibold tabular-nums text-[#112A1C]">{openComplaints} keluhan</p>
        <p className="mt-1 text-xs text-[#5F6B63]">
          Total {complaintStats.total} keluhan yang pernah Anda kirim
        </p>
        <div className="mt-5 flex flex-col items-start gap-3">
          <Link to="/penghuni/keluhan" className={primaryButton}>
            Lihat atau buat keluhan
          </Link>
          <Link
            to="/penghuni/kamar"
            className={`text-sm font-semibold text-[#1B6B3A] underline-offset-4 hover:underline ${focusRing}`}
          >
            Detail kamar dan peraturan
          </Link>
        </div>
        </div>
      </aside>
    </div>
  );
}
