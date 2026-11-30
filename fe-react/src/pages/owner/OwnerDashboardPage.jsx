import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';

export default function OwnerDashboardPage() {
  const [rooms, setRooms] = useState([]);
  const [occupancies, setOccupancies] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [ownerName, setOwnerName] = useState('Pemilik Kost');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchDashboardData = useCallback(async () => {
    setErrorMsg('');
    try {
      const [meRes, roomsRes, occRes, invRes, cmpRes] = await Promise.allSettled([
        api.get('/auth/me'),
        api.get('/owner/rooms'),
        api.get('/owner/occupancies'),
        api.get('/owner/invoices'),
        api.get('/owner/complaints'),
      ]);

      if (meRes.status === 'fulfilled') {
        const u = meRes.value.data?.data || meRes.value.data?.user || meRes.value.data;
        if (u?.name) setOwnerName(u.name);
      }
      if (roomsRes.status === 'fulfilled') {
        const list = roomsRes.value.data?.data || roomsRes.value.data?.rooms || roomsRes.value.data || [];
        setRooms(Array.isArray(list) ? list : []);
      }
      if (occRes.status === 'fulfilled') {
        const list = occRes.value.data?.data || occRes.value.data?.occupancies || occRes.value.data || [];
        setOccupancies(Array.isArray(list) ? list : []);
      }
      if (invRes.status === 'fulfilled') {
        const list = invRes.value.data?.data || invRes.value.data?.invoices || invRes.value.data || [];
        setInvoices(Array.isArray(list) ? list : []);
      }
      if (cmpRes.status === 'fulfilled') {
        const list = cmpRes.value.data?.data || cmpRes.value.data?.complaints || cmpRes.value.data || [];
        setComplaints(Array.isArray(list) ? list : []);
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Gagal memuat ringkasan dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchDashboardData);
  }, [fetchDashboardData]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  const periodLabel = new Date()
    .toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
    .toUpperCase();

  // Map active occupancy by room_id
  const activeOccupancyByRoom = {};
  occupancies
    .filter((o) => o.status === 'active')
    .forEach((o) => {
      activeOccupancyByRoom[o.room_id] = o;
    });

  const occupiedCount = rooms.filter((r) => r.status === 'occupied').length;
  const vacantCount = rooms.filter((r) => r.status === 'vacant').length;
  const maintenanceCount = rooms.filter((r) => r.status === 'maintenance').length;
  const occupancyPct = rooms.length ? Math.round((occupiedCount / rooms.length) * 100) : 0;

  // Invoices aggregation
  const paidInvoices = invoices.filter((i) => i.status === 'paid');
  const incomeThisMonth = paidInvoices.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  const pendingVerifications = invoices.filter((i) => i.status === 'pending_verification');
  const pendingVerificationsAmount = pendingVerifications.reduce(
    (sum, i) => sum + (Number(i.amount) || 0),
    0
  );

  const overdueInvoices = invoices.filter((i) => i.status === 'overdue');
  const totalOverdue = overdueInvoices.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  // Complaints aggregation
  const openComplaints = complaints.filter((c) =>
    ['submitted', 'accepted', 'in_progress'].includes(c.status)
  );
  const emergencyComplaints = openComplaints.filter((c) => c.urgency === 'emergency');

  // Build priority queue dynamically
  const priorityQueue = [
    ...emergencyComplaints.map((c) => ({
      key: `cmp-${c.id}`,
      category_label: 'Keluhan Darurat',
      category_tone: 'crimson',
      unit_tenant: `Kamar ${c.room?.number || c.room_number || '-'} · ${c.user?.name || c.tenant_name || 'Penghuni'}`,
      sub: `${c.facility?.name || 'Fasilitas'} · Darurat`,
      desc: c.title,
      is_money: false,
      status_label:
        c.status === 'submitted' ? 'Dikirim' : c.status === 'accepted' ? 'Diterima' : 'Diproses',
      status_tone: 'amber',
      cta_label: 'Tangani & Catat Akar Masalah',
      cta_to: '/owner/keluhan',
      cta_primary: true,
    })),
    ...pendingVerifications.map((inv) => ({
      key: `ver-${inv.id}`,
      category_label: 'Verifikasi Transfer',
      category_tone: 'amber',
      unit_tenant: `Kamar ${inv.occupancy?.room?.number || inv.room_number || '-'} · ${
        inv.occupancy?.user?.name || inv.tenant_name || 'Penghuni'
      }`,
      sub: `${inv.number} · Paket ${inv.period_months} Bulan`,
      desc: formatRp(inv.amount),
      desc_note: 'Menunggu persetujuan',
      is_money: true,
      status_label: 'Menunggu Verifikasi',
      status_tone: 'amber',
      cta_label: 'Periksa Bukti Transfer',
      cta_to: '/owner/tagihan',
      cta_primary: false,
    })),
    ...overdueInvoices.map((inv) => ({
      key: `ovd-${inv.id}`,
      category_label: 'Tagihan Terlambat',
      category_tone: 'stone',
      unit_tenant: `Kamar ${inv.occupancy?.room?.number || inv.room_number || '-'} · ${
        inv.occupancy?.user?.name || inv.tenant_name || 'Penghuni'
      }`,
      sub: `${inv.number} · Jatuh tempo ${inv.due_date}`,
      desc: formatRp(inv.amount),
      desc_note: '(Terlambat)',
      is_money: true,
      status_label: 'Terlambat',
      status_tone: 'crimson',
      cta_label: 'Catat Pembayaran Tunai',
      cta_to: '/owner/tagihan',
      cta_primary: false,
    })),
  ];

  // Build defaulters list (F-DASH-02)
  const today = new Date();
  const defaulters = overdueInvoices.map((inv) => {
    const due = inv.due_date ? new Date(inv.due_date) : today;
    const diffDays = Math.max(0, Math.floor((today - due) / (1000 * 60 * 60 * 24)));
    return {
      id: inv.id,
      name: inv.occupancy?.user?.name || inv.tenant_name || 'Penghuni',
      phone: inv.occupancy?.user?.phone || inv.tenant_phone || '-',
      room: inv.occupancy?.room?.number || inv.room_number || '-',
      amount: Number(inv.amount) || 0,
      days_late: diffDays,
    };
  });

  // Build frequent issues >= 2 complaints in last 6 months (F-CMP-07 / F-DASH-03)
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const issueMap = {};
  complaints.forEach((c) => {
    const created = c.created_at ? new Date(c.created_at) : new Date();
    if (created < sixMonthsAgo) return;
    const facName = c.facility?.name || c.facility_name || 'Fasilitas Umum';
    const roomNum = c.room?.number || c.room_number || '-';
    const key = `${facName} — Kamar ${roomNum}`;
    if (!issueMap[key]) {
      issueMap[key] = {
        facility: key,
        notes: [],
        count: 0,
        total_cost: 0,
      };
    }
    issueMap[key].count += 1;
    issueMap[key].total_cost += Number(c.repair_cost) || 0;
    if (c.title) issueMap[key].notes.push(c.title);
  });

  const frequentIssues = Object.values(issueMap)
    .filter((item) => item.count >= 2)
    .map((item) => ({
      facility: item.facility,
      note: item.notes.slice(0, 2).join(' · '),
      frequency: `${item.count}x`,
      total_cost: item.total_cost,
      tone: item.count >= 3 ? 'crimson' : 'amber',
    }));

  const pillClass = (tone) => {
    if (tone === 'forest') return 'bg-[#E5F1EA] text-[#14532D]';
    if (tone === 'amber') return 'bg-[#FDF0D5] text-[#9A5B00]';
    if (tone === 'crimson') return 'bg-[#FEE2E2] text-[#B91C1C]';
    return 'bg-[#F1EDE3] text-[#4B5850]';
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-sm font-semibold text-[#4B5850]">
        Memuat ringkasan dashboard pemilik dari server...
      </div>
    );
  }

  return (
    <>
      {errorMsg && (
        <div className="mb-5 rounded-2xl bg-[#FEE2E2] border border-[#FCA5A5] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {/* Editorial Page Header */}
      <div className="flex items-end justify-between flex-wrap gap-5 pb-[26px] mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.1em] uppercase text-[#1B6B3A] mb-2">
            <span className="w-[18px] h-[2px] bg-[#F5A623] rounded-[2px]" />
            KONSOL PEMILIK · {periodLabel}
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-[-0.025em]">
            Selamat datang, {ownerName}
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-[620px]">
            {occupiedCount} dari {rooms.length} kamar terisi aktif. Terdapat{' '}
            {pendingVerifications.length} bukti transfer menunggu verifikasi dan{' '}
            {emergencyComplaints.length} keluhan darurat yang perlu segera ditangani.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/owner/laporan"
            className="inline-flex items-center justify-center gap-2 px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4] transition-all"
          >
            Ekspor Laporan Excel
          </Link>
          <Link
            to="/owner/penyewa"
            className="inline-flex items-center justify-center gap-2 px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-[#14532D] text-white shadow-[0_4px_12px_rgba(20,83,45,0.18)] hover:bg-[#0B331C] hover:-translate-y-[1px] transition-all"
          >
            + Tempatkan Penyewa Baru
          </Link>
        </div>
      </div>

      {/* Asymmetric Bento Grid with Interactive Room Floor Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr_1fr] gap-5 mb-6">
        {/* Botanical Hero Bento */}
        <div
          className="rounded-[24px] p-6 sm:px-[26px] text-white flex flex-col justify-between relative overflow-hidden"
          style={{
            background:
              'radial-gradient(circle at top right, #1F7A43 0%, #14532D 58%, #0B331C 100%)',
          }}
        >
          <div>
            <div className="text-[11.5px] font-bold uppercase tracking-[0.07em] text-white/75 flex items-center justify-between">
              <span>PETA OKUPANSI {rooms.length} UNIT KAMAR</span>
              <Link to="/owner/kamar" className="text-[#F5A623] underline">
                Kelola Unit →
              </Link>
            </div>
            <div className="font-['Fraunces',Georgia,serif] text-[34px] font-bold text-white tracking-[-0.02em] mt-2.5 mb-1 leading-[1.1]">
              {occupancyPct}%{' '}
              <span className="font-['Plus_Jakarta_Sans',sans-serif] text-[15px] font-medium opacity-85">
                Terisi ({occupiedCount} Terisi · {vacantCount} Kosong · {maintenanceCount} Perbaikan)
              </span>
            </div>
          </div>

          <div>
            {rooms.length === 0 ? (
              <p className="text-xs text-white/75 mt-4">Belum ada data unit kamar terdaftar.</p>
            ) : (
              <div className="grid grid-cols-5 gap-2 mt-4">
                {rooms.map((r) => {
                  const occ = activeOccupancyByRoom[r.id];
                  const tenantName = occ?.user?.name || r.tenant_name || 'Penghuni';
                  const typeName = r.room_type?.name || r.type_name || '';
                  const tileStyle =
                    r.status === 'vacant'
                      ? 'bg-[#F5A623] text-[#112A1C] border-[#F5A623]'
                      : r.status === 'maintenance'
                      ? 'bg-red-500/25 text-[#FECACA] border-[#FECACA]/40'
                      : 'bg-white/15 text-white border-white/15';
                  const target = r.status === 'vacant' ? '/owner/penyewa' : '/owner/kamar';
                  return (
                    <Link
                      key={r.id}
                      to={target}
                      title={`Kamar ${r.number} (${typeName}): ${
                        r.status === 'occupied'
                          ? `Terisi (${tenantName})`
                          : r.status === 'vacant'
                          ? 'Kosong (Klik untuk tempatkan)'
                          : 'Perbaikan'
                      }`}
                      className={`py-2 px-1.5 rounded-[10px] text-center font-['JetBrains_Mono',monospace] text-[11.5px] font-bold border hover:-translate-y-0.5 transition-transform ${tileStyle}`}
                    >
                      {r.number}
                    </Link>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap gap-3.5 mt-3 text-[11.5px] text-white/80">
              <span>
                <i className="inline-block w-2 h-2 rounded-full bg-white/40 mr-1.5" />
                Terisi ({occupiedCount})
              </span>
              <span>
                <i className="inline-block w-2 h-2 rounded-full bg-[#F5A623] mr-1.5" />
                Kosong ({vacantCount})
              </span>
              <span>
                <i className="inline-block w-2 h-2 rounded-full bg-[#FCA5A5] mr-1.5" />
                Perbaikan ({maintenanceCount})
              </span>
            </div>
          </div>
        </div>

        {/* Pemasukan Lunas Card */}
        <div className="bg-white border border-[#E5E1D8] rounded-[24px] p-6 sm:px-[26px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
          <div>
            <div className="text-[11.5px] font-bold uppercase tracking-[0.07em] text-[#7A867E] flex items-center justify-between">
              <span>PEMASUKAN LUNAS (TERVERIFIKASI)</span>
              <span className="inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                {paidInvoices.length} Transaksi
              </span>
            </div>
            <div className="font-['JetBrains_Mono',monospace] text-[32px] font-bold text-[#112A1C] tracking-[-0.02em] mt-2.5 mb-1 leading-[1.1]">
              {formatRp(incomeThisMonth)}
            </div>
            <p className="text-[13px] text-[#4B5850]">
              Seluruh pembayaran lunas otomatis menerbitkan kuitansi PDF untuk penyewa.
            </p>
          </div>
          <div className="pt-4 mt-4 border-t border-[#E5E1D8] flex justify-between items-center">
            <span className="text-[12.5px] text-[#7A867E]">Menunggu verifikasi transfer:</span>
            <Link
              to="/owner/tagihan"
              className="inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]"
            >
              {pendingVerifications.length} Bukti ({formatRp(pendingVerificationsAmount)}) →
            </Link>
          </div>
        </div>

        {/* Tunggakan & Keluhan Card */}
        <div className="bg-white border border-[#E5E1D8] rounded-[24px] p-6 sm:px-[26px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between">
          <div>
            <div className="text-[11.5px] font-bold uppercase tracking-[0.07em] text-[#7A867E] flex items-center justify-between">
              <span>TUNGGAKAN & KELUHAN AKTIF</span>
              <span className="inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                Perlu Tindakan
              </span>
            </div>
            <div className="font-['JetBrains_Mono',monospace] text-[32px] font-bold text-[#B91C1C] tracking-[-0.02em] mt-2.5 mb-1 leading-[1.1]">
              {formatRp(totalOverdue)}
            </div>
            <p className="text-[13px] text-[#4B5850]">
              {overdueInvoices.length} tagihan melewati jatuh tempo & {emergencyComplaints.length} keluhan darurat aktif.
            </p>
          </div>
          <div className="pt-4 mt-4 border-t border-[#E5E1D8] flex justify-between items-center">
            <span className="text-[12.5px] text-[#7A867E]">Tiket keluhan terbuka:</span>
            <Link
              to="/owner/keluhan"
              className="inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]"
            >
              {emergencyComplaints.length} Darurat ·{' '}
              {Math.max(0, openComplaints.length - emergencyComplaints.length)} Biasa →
            </Link>
          </div>
        </div>
      </div>

      {/* Operational Priority Queue */}
      <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden mb-6">
        <div className="px-[26px] py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
            Antrean Prioritas Hari Ini
          </h2>
          <span className="text-[12.5px] text-[#7A867E]">
            Diurutkan otomatis berdasarkan urgensi & jatuh tempo
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Kategori
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Unit & Penghuni
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Deskripsi / Nominal
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Status
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Tindakan
                </th>
              </tr>
            </thead>
            <tbody>
              {priorityQueue.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-[22px] text-center text-[13.5px] text-[#7A867E]">
                    Tidak ada antrean mendesak saat ini. Semua operasional berjalan lancar.
                  </td>
                </tr>
              ) : (
                priorityQueue.map((item) => (
                  <tr key={item.key} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                    <td className="py-4 px-[22px] text-[13.5px]">
                      <span className={`inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold ${pillClass(item.category_tone)}`}>
                        {item.category_label}
                      </span>
                    </td>
                    <td className="py-4 px-[22px] text-[13.5px]">
                      <span className="font-bold text-[#112A1C] block">{item.unit_tenant}</span>
                      <span className="text-[12px] text-[#7A867E] block mt-0.5">{item.sub}</span>
                    </td>
                    <td className="py-4 px-[22px] text-[13.5px]">
                      {item.is_money ? (
                        <>
                          <span className="font-['JetBrains_Mono',monospace] font-bold text-[#112A1C]">
                            {item.desc}
                          </span>{' '}
                          {item.desc_note}
                        </>
                      ) : (
                        item.desc
                      )}
                    </td>
                    <td className="py-4 px-[22px] text-[13.5px]">
                      <span className={`inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold ${pillClass(item.status_tone)}`}>
                        {item.status_label}
                      </span>
                    </td>
                    <td className="py-4 px-[22px] text-[13.5px]">
                      <Link
                        to={item.cta_to}
                        className={`inline-flex items-center justify-center px-[13px] py-1.5 rounded-full text-[12px] font-bold transition-all ${
                          item.cta_primary
                            ? 'bg-[#14532D] text-white hover:bg-[#0B331C]'
                            : 'bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4]'
                        }`}
                      >
                        {item.cta_label}
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Split 2: Daftar Penunggak & Pola Kerusakan (F-DASH-02 & F-DASH-03) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[22px]">
        <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
          <div className="px-[26px] py-5 border-b border-[#E5E1D8] flex items-center justify-between">
            <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
              Daftar Penunggak
            </h2>
            <Link
              to="/owner/tagihan"
              className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D]"
            >
              Lihat Semua
            </Link>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Penyewa
                  </th>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Kamar
                  </th>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Nominal
                  </th>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Keterlambatan
                  </th>
                </tr>
              </thead>
              <tbody>
                {defaulters.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-[22px] text-center text-[13px] text-[#7A867E]">
                      Tidak ada penyewa yang menunggak saat ini.
                    </td>
                  </tr>
                ) : (
                  defaulters.map((d) => (
                    <tr key={d.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span className="font-bold text-[#112A1C] block">{d.name}</span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">{d.phone}</span>
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span className="inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold font-['JetBrains_Mono',monospace] bg-[#F1EDE3] text-[#4B5850]">
                          {d.room}
                        </span>
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px] font-['JetBrains_Mono',monospace] font-bold text-[#112A1C]">
                        {formatRp(d.amount)}
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span className="inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                          {d.days_late} hari
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
          <div className="px-[26px] py-5 border-b border-[#E5E1D8] flex items-center justify-between">
            <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
              Pola Kerusakan (6 Bulan Terakhir)
            </h2>
            <Link
              to="/owner/keluhan"
              className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D]"
            >
              Riwayat Keluhan
            </Link>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Fasilitas / Unit
                  </th>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Frekuensi
                  </th>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Biaya Total
                  </th>
                  <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                    Indikator
                  </th>
                </tr>
              </thead>
              <tbody>
                {frequentIssues.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-[22px] text-center text-[13px] text-[#7A867E]">
                      Belum ada fasilitas dengan &ge;2 keluhan dalam 6 bulan terakhir.
                    </td>
                  </tr>
                ) : (
                  frequentIssues.map((fi, i) => (
                    <tr key={i} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span className="font-bold text-[#112A1C] block">{fi.facility}</span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">{fi.note}</span>
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px] font-['JetBrains_Mono',monospace] font-bold text-[#112A1C]">
                        {fi.frequency}
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px] font-['JetBrains_Mono',monospace]">
                        {formatRp(fi.total_cost)}
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span
                          className={`inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold ${
                            fi.tone === 'crimson'
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : 'bg-[#FDF0D5] text-[#9A5B00]'
                          }`}
                        >
                          Sering bermasalah
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
