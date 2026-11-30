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
  const [invoices, setInvoices] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchReportPreview = useCallback(async () => {
    try {
      const [invRes, cmpRes] = await Promise.allSettled([
        api.get('/owner/invoices'),
        api.get('/owner/complaints'),
      ]);
      if (invRes.status === 'fulfilled') {
        const list = invRes.value.data?.data || invRes.value.data?.invoices || invRes.value.data || [];
        setInvoices(Array.isArray(list) ? list : []);
      }
      if (cmpRes.status === 'fulfilled') {
        const list = cmpRes.value.data?.data || cmpRes.value.data?.complaints || cmpRes.value.data || [];
        setComplaints(Array.isArray(list) ? list : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchReportPreview);
  }, [fetchReportPreview]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  const inRange = (dateStr) => {
    if (!dateStr) return true;
    const d = String(dateStr).slice(0, 10);
    return (!dateFrom || d >= dateFrom) && (!dateTo || d <= dateTo);
  };

  const totalPaid = invoices
    .filter((i) => i.status === 'paid' && inRange(i.due_date || i.created_at))
    .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  const totalOverdue = invoices
    .filter((i) => i.status === 'overdue' && inRange(i.due_date || i.created_at))
    .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  const totalRepairs = complaints
    .filter((c) => ['resolved', 'confirmed'].includes(c.status) && inRange(c.resolved_at || c.created_at))
    .reduce((sum, c) => sum + (Number(c.repair_cost) || 0), 0);

  const handleExport = async (type, filename) => {
    notify(`Mengunduh ${filename}...`);
    try {
      const res = await api.get('/owner/reports/export', {
        params: { type, from: dateFrom, to: dateTo },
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
      <div className="flex items-end justify-between flex-wrap gap-5 pb-[26px] mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.1em] uppercase text-[#1B6B3A] mb-2">
            <span className="w-[18px] h-[2px] bg-[#F5A623] rounded-[2px]" />
            FINANCIAL RECAP & EXCEL EXPORT
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-[-0.025em]">
            Laporan Keuangan & Ekspor Excel
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-[620px]">
            Unduh rekapitulasi pemasukan lunas, daftar tunggakan aktif, dan biaya perawatan kamar sesuai rentang tanggal.
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
        <div className="px-[26px] py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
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

        <div className="p-6 sm:px-[26px]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Laporan Pembayaran */}
            <div className="bg-[#FDFCF9] border border-[#E5E1D8] rounded-[24px] p-6 sm:px-[26px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
              <div>
                <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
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
                onClick={() => handleExport('payments', 'Laporan_Pembayaran_KostKuy.xlsx')}
                className="self-start px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-[#14532D] text-white hover:bg-[#0B331C] cursor-pointer"
              >
                Unduh Excel (.xlsx)
              </button>
            </div>

            {/* Laporan Tunggakan */}
            <div className="bg-[#FDFCF9] border border-[#E5E1D8] rounded-[24px] p-6 sm:px-[26px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
              <div>
                <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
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
                onClick={() => handleExport('overdue', 'Laporan_Tunggakan_KostKuy.xlsx')}
                className="self-start px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
              >
                Unduh Excel (.xlsx)
              </button>
            </div>

            {/* Laporan Biaya Perbaikan */}
            <div className="bg-[#FDFCF9] border border-[#E5E1D8] rounded-[24px] p-6 sm:px-[26px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
              <div>
                <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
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
                onClick={() => handleExport('repairs', 'Laporan_Biaya_Perbaikan_KostKuy.xlsx')}
                className="self-start px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
              >
                Unduh Excel (.xlsx)
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
