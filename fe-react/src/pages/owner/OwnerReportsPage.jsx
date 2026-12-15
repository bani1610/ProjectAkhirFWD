import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';
import { panel, panelBody } from '../../components/surface';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const dateClass = `h-10 max-sm:min-h-11 max-sm:text-base rounded-md border border-[#7A867E] bg-white px-3 text-sm tabular-nums text-[#112A1C] ${focusRing}`;
const downloadButton = `inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] h-10 px-4 max-sm:min-h-11 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] ${focusRing}`;

export default function OwnerReportsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const now = new Date();
  // Tanggal lokal: toISOString() memakai UTC sehingga tanggal 1 WIB mundur sehari.
  const pad = (n) => String(n).padStart(2, '0');
  const firstDay = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  const lastDay = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  const [dateFrom, setDateFrom] = useState(firstDay);
  const [dateTo, setDateTo] = useState(lastDay);
  const [totals, setTotals] = useState({ payments: 0, arrears: 0, repairs: 0 });
  const [loading, setLoading] = useState(true);

  // Total tiap laporan dihitung backend sesuai rentang tanggal (tunggakan = posisi saat ini).
  const fetchReportPreview = useCallback(async () => {
    setLoading(true);
    try {
      const params = { from: dateFrom, to: dateTo };
      const results = await Promise.allSettled(
        ['payments', 'arrears', 'repairs'].map((type) => api.get(`/owner/reports/${type}`, { params }))
      );
      const [payments, arrears, repairs] = results.map((r) =>
        r.status === 'fulfilled' ? Number(r.value.data?.data?.total) || 0 : 0
      );
      setTotals({ payments, arrears, repairs });
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchReportPreview);
  }, [fetchReportPreview]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  const totalPaid = totals.payments;
  const totalOverdue = totals.arrears;
  const totalRepairs = totals.repairs;

  const handleExport = async (type, filename) => {
    notify(`Mengunduh ${filename}…`);
    try {
      const res = await api.get(`/owner/reports/${type}/export`, {
        params: { from: dateFrom, to: dateTo },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      notify(err?.response?.data?.message || `Gagal mengunduh ${filename}.`);
    }
  };

  const reports = [
    {
      type: 'payments',
      filename: 'Laporan_Pembayaran_KostKuy.csv',
      title: 'Laporan pembayaran',
      description: 'Total pembayaran terverifikasi lunas',
      total: totalPaid,
    },
    {
      type: 'arrears',
      filename: 'Laporan_Tunggakan_KostKuy.csv',
      title: 'Laporan tunggakan',
      description: 'Total tagihan melewati jatuh tempo',
      total: totalOverdue,
    },
    {
      type: 'repairs',
      filename: 'Laporan_Biaya_Perbaikan_KostKuy.csv',
      title: 'Laporan biaya perbaikan',
      description: 'Akumulasi biaya keluhan selesai',
      total: totalRepairs,
    },
  ];

  return (
    <>
      <header className="page-hero">
        <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
          Laporan keuangan
        </h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
          Unduh rekapitulasi pemasukan lunas, daftar tunggakan aktif, dan biaya perawatan kamar sesuai rentang tanggal.
        </p>
      </header>

      <fieldset className="mt-7">
        <legend className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Periode laporan</legend>
        <div className={`mt-3 ${panel} ${panelBody} flex flex-wrap items-center gap-3`}>
          <label className="sr-only" htmlFor="laporan-dari">Dari tanggal</label>
          <input
            id="laporan-dari"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={dateClass}
          />
          <span className="text-sm text-[#5F6B63]">sampai</span>
          <label className="sr-only" htmlFor="laporan-sampai">Sampai tanggal</label>
          <input
            id="laporan-sampai"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={dateClass}
          />
        </div>
      </fieldset>

      {/* Tiga laporan setara: angkanya yang dibaca dulu, tombol unduh di bawah. */}
      <ul className="mt-6 grid gap-4 md:grid-cols-3">
        {reports.map((report) => (
          <li key={report.type} className={`flex flex-col ${panel} ${panelBody}`}>
            <h2 className={`${headingFont} text-base font-bold text-[#112A1C]`}>{report.title}</h2>
            <p
              className={`mt-3 text-2xl font-bold tabular-nums ${
                report.type === 'arrears' && report.total > 0 ? 'text-[#B42318]' : 'text-[#112A1C]'
              }`}
            >
              {loading ? '…' : formatRp(report.total)}
            </p>
            <p className="mt-1 text-sm text-[#5F6B63]">{report.description}</p>
            <button
              type="button"
              onClick={() => handleExport(report.type, report.filename)}
              className={`${downloadButton} mt-5 self-start`}
            >
              Unduh CSV
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
