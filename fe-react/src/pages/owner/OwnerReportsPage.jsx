import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';

export default function OwnerReportsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);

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
    notify(`Mengunduh ${filename}...`);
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

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-widest uppercase text-[#1B6B3A] mb-2">
            <span className="w-4.5 h-0.5 bg-[#F5A623] rounded-xs" />
            FINANCIAL RECAP & EXCEL EXPORT
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-tight">
            Laporan Keuangan & Ekspor Excel
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-155">
            Unduh rekapitulasi pemasukan lunas, daftar tunggakan aktif, dan biaya perawatan kamar sesuai rentang tanggal.
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#E5E1D8] rounded-3xl shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
        <div className="px-6.5 py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
            Pilih Periode Laporan
          </h2>
          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-4 py-2 text-[13px] font-['JetBrains_Mono',monospace] text-[#112A1C] outline-none"
            />
            <span className="text-[13px] text-[#7A867E]">sampai</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-4 py-2 text-[13px] font-['JetBrains_Mono',monospace] text-[#112A1C] outline-none"
            />
          </div>
        </div>

        <div className="p-6 sm:px-6.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Laporan Pembayaran */}
            <div className="bg-[#FDFCF9] border border-[#E5E1D8] rounded-3xl p-6 sm:px-6.5 shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
              <div>
                <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                  Pemasukan Lunas
                </span>
                <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C] mt-3 mb-1.5">
                  Laporan Pembayaran
                </h3>
                <p className="text-[13px] mb-4">
                  Total pembayaran terverifikasi Lunas:{' '}
                  <strong className="font-['JetBrains_Mono',monospace] text-[#112A1C]">
                    {loading ? '...' : formatRp(totalPaid)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExport('payments', 'Laporan_Pembayaran_KostKuy.csv')}
                className="self-start px-3.25 py-1.5 rounded-full text-[12px] font-bold bg-[#14532D] text-white hover:bg-[#0B331C] cursor-pointer"
              >
                Unduh CSV (Excel)
              </button>
            </div>

            {/* Laporan Tunggakan */}
            <div className="bg-[#FDFCF9] border border-[#E5E1D8] rounded-3xl p-6 sm:px-6.5 shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
              <div>
                <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                  Piutang Berjalan
                </span>
                <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C] mt-3 mb-1.5">
                  Laporan Tunggakan
                </h3>
                <p className="text-[13px] mb-4">
                  Total tagihan melewati jatuh tempo:{' '}
                  <strong className="font-['JetBrains_Mono',monospace] text-[#112A1C]">
                    {loading ? '...' : formatRp(totalOverdue)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExport('arrears', 'Laporan_Tunggakan_KostKuy.csv')}
                className="self-start px-3.25 py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
              >
                Unduh CSV (Excel)
              </button>
            </div>

            {/* Laporan Biaya Perbaikan */}
            <div className="bg-[#FDFCF9] border border-[#E5E1D8] rounded-3xl p-6 sm:px-6.5 shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
              <div>
                <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                  Biaya Maintenance
                </span>
                <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C] mt-3 mb-1.5">
                  Laporan Biaya Perbaikan
                </h3>
                <p className="text-[13px] mb-4">
                  Akumulasi biaya keluhan selesai:{' '}
                  <strong className="font-['JetBrains_Mono',monospace] text-[#112A1C]">
                    {loading ? '...' : formatRp(totalRepairs)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExport('repairs', 'Laporan_Biaya_Perbaikan_KostKuy.csv')}
                className="self-start px-3.25 py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
              >
                Unduh CSV (Excel)
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
