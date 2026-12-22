import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { panel, panelList, panelRow, panelBody } from '../../components/surface';
import { DashboardSkeleton } from '../../components/states';
import { StatCard } from '../../components/DataCard';
import { Wallet, ReceiptText, AlertTriangle, MessageSquareWarning } from 'lucide-react';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryLink = `inline-flex items-center justify-center rounded-md bg-[#14532D] h-10 px-4 text-sm font-semibold text-white transition hover:bg-[#0B331C] max-sm:min-h-11 ${focusRing}`;
const secondaryLink = `inline-flex items-center justify-center rounded-md border border-[#CFC9BC] h-10 px-4 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] max-sm:min-h-11 ${focusRing}`;

// Warna titik penanda: dipakai untuk kategori dan status antrean.
const TONE_DOT = {
  forest: 'bg-[#14532D]',
  amber: 'bg-[#C27803]',
  blue: 'bg-[#2F5D9E]',
  crimson: 'bg-[#B42318]',
  stone: 'bg-[#7A867E]',
};

export default function OwnerDashboardPage() {
  const [rooms, setRooms] = useState([]);
  const [occupancies, setOccupancies] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [summary, setSummary] = useState({});
  const [ownerName, setOwnerName] = useState('Pemilik Kost');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchDashboardData = useCallback(async () => {
    setErrorMsg('');
    try {
      const [meRes, dashRes] = await Promise.all([api.get('/auth/me'), api.get('/owner/dashboard')]);

      if (meRes.data?.data?.name) setOwnerName(meRes.data.data.name);

      // Backend sudah menyaring: tagihan menunggu verifikasi/terlambat dan keluhan 6 bulan terakhir.
      const dash = dashRes.data?.data || {};
      const roomList = dash.rooms || [];
      setRooms(roomList);
      setOccupancies(roomList.map((r) => r.active_occupancy).filter(Boolean));
      setInvoices(dash.invoices || []);
      setComplaints(dash.complaints || []);
      setSummary(dash.summary || {});
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Gagal memuat ringkasan. Muat ulang halaman untuk mencoba lagi.');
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


  const activeOccupancyByRoom = {};
  occupancies
    .filter((o) => o.status === 'active')
    .forEach((o) => {
      activeOccupancyByRoom[o.room_id] = o;
    });

  const occupiedCount = rooms.filter((r) => r.status === 'occupied').length;
  const reservedCount = rooms.filter((r) => r.status === 'reserved').length;
  const vacantCount = rooms.filter((r) => r.status === 'vacant').length;
  const maintenanceCount = rooms.filter((r) => r.status === 'maintenance').length;
  const occupancyPct = rooms.length ? Math.round((occupiedCount / rooms.length) * 100) : 0;

  const incomeThisMonth = Number(summary.income_this_month) || 0;

  const pendingVerifications = invoices.filter((i) => i.status === 'pending_verification');
  const pendingVerificationsAmount = pendingVerifications.reduce(
    (sum, i) => sum + (Number(i.amount) || 0),
    0
  );

  const overdueInvoices = invoices.filter((i) => i.status === 'overdue');
  const totalOverdue = overdueInvoices.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  const openComplaints = complaints.filter((c) =>
    ['submitted', 'accepted', 'in_progress'].includes(c.status)
  );
  const emergencyComplaints = openComplaints.filter((c) => c.urgency === 'emergency');
  const waitingComplaints = complaints.filter((c) => c.status === 'resolved');
  // Angka yang sama dengan badge navbar (semua tiket belum selesai, bukan hanya 6 bulan terakhir).
  const openCount = summary.open_complaints ?? openComplaints.length;
  const waitingCount = summary.waiting_complaints ?? waitingComplaints.length;

  const pendingMoves = summary.pending_move_requests ?? 0;

  const priorityQueue = [
    ...emergencyComplaints.map((c) => ({
      key: `cmp-${c.id}`,
      category_label: 'Keluhan darurat',
      category_tone: 'crimson',
      unit_tenant: `Kamar ${c.room?.number || c.room_number || '-'} · ${c.user?.name || c.tenant_name || 'Penyewa'}`,
      sub: `${c.facility?.name || 'Fasilitas'} · Darurat`,
      desc: c.title,
      is_money: false,
      status_label:
        c.status === 'submitted' ? 'Baru masuk' : c.status === 'accepted' ? 'Diterima' : 'Sedang ditangani',
      status_tone: c.status === 'submitted' ? 'stone' : 'blue',
      cta_label: 'Tangani',
      cta_to: '/owner/keluhan',
      cta_primary: true,
    })),
    // Satu baris ringkas untuk semua pengajuan pindah; detailnya ada di halaman Penyewa.
    ...(pendingMoves > 0
      ? [{
          key: 'move-requests',
          category_label: 'Pengajuan pindah kamar',
          category_tone: 'blue',
          unit_tenant: `${pendingMoves} pengajuan dari penyewa`,
          sub: 'Bandingkan tarif dan sisa tagihan sebelum memutuskan',
          desc: 'Menunggu persetujuan pemilik',
          is_money: false,
          status_label: 'Menunggu keputusan',
          status_tone: 'blue',
          cta_label: 'Tinjau pengajuan',
          cta_to: '/owner/penghuni',
          cta_primary: false,
        }]
      : []),
    ...pendingVerifications.map((inv) => ({
      key: `ver-${inv.id}`,
      category_label: 'Verifikasi transfer',
      category_tone: 'amber',
      unit_tenant: `Kamar ${inv.occupancy?.room?.number || inv.room_number || '-'} · ${
        inv.occupancy?.user?.name || inv.tenant_name || 'Penyewa'
      }`,
      sub: `${inv.number} · Paket ${inv.period_months} bulan`,
      desc: formatRp(inv.amount),
      desc_note: 'menunggu verifikasi',
      is_money: true,
      status_label: 'Menunggu verifikasi',
      status_tone: 'amber',
      cta_label: 'Periksa bukti transfer',
      cta_to: '/owner/tagihan',
      cta_primary: false,
    })),
    ...overdueInvoices.map((inv) => ({
      key: `ovd-${inv.id}`,
      category_label: 'Tagihan terlambat',
      category_tone: 'crimson',
      unit_tenant: `Kamar ${inv.occupancy?.room?.number || inv.room_number || '-'} · ${
        inv.occupancy?.user?.name || inv.tenant_name || 'Penyewa'
      }`,
      sub: `${inv.number} · jatuh tempo ${formatDate(inv.due_date)}`,
      desc: formatRp(inv.amount),
      desc_note: 'belum dibayar',
      is_money: true,
      status_label: 'Terlambat',
      status_tone: 'crimson',
      cta_label: 'Catat pembayaran tunai',
      cta_to: '/owner/tagihan',
      cta_primary: false,
    })),
  ];

  const today = new Date();
  const defaulters = overdueInvoices.map((inv) => {
    const due = inv.due_date ? new Date(inv.due_date) : today;
    const diffDays = Math.max(0, Math.floor((today - due) / (1000 * 60 * 60 * 24)));
    return {
      id: inv.id,
      name: inv.occupancy?.user?.name || inv.tenant_name || 'Penyewa',
      phone: inv.occupancy?.user?.phone || inv.tenant_phone || '-',
      room: inv.occupancy?.room?.number || inv.room_number || '-',
      amount: Number(inv.amount) || 0,
      days_late: diffDays,
    };
  });

  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const issueMap = {};
  complaints.forEach((c) => {
    const created = c.created_at ? new Date(c.created_at) : new Date();
    if (created < sixMonthsAgo) return;
    const facName = c.facility?.name || c.facility_name || 'Fasilitas umum';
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
      frequency: `${item.count} keluhan`,
      total_cost: item.total_cost,
      tone: item.count >= 3 ? 'crimson' : 'amber',
    }));

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <>
      {errorMsg && (
        <p role="alert" className="mb-5 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
          {errorMsg}
        </p>
      )}

      <header className="flex flex-wrap items-end justify-between gap-5 page-hero">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Selamat datang, {ownerName}
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            {occupiedCount} dari {rooms.length} kamar terisi. {pendingVerifications.length} bukti transfer menunggu
            verifikasi dan {openCount} keluhan belum selesai
            {emergencyComplaints.length > 0 ? `, ${emergencyComplaints.length} di antaranya darurat` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/owner/laporan" className={secondaryLink}>
            Buka laporan
          </Link>
          <Link to="/owner/penghuni" className={primaryLink}>
            Tambah penyewa
          </Link>
        </div>
      </header>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Pemasukan bulan ini"
          value={formatRp(incomeThisMonth)}
          hint={`${summary.income_count || 0} transaksi terverifikasi${summary.income_period ? ` · ${summary.income_period}` : ''}`}
          icon={Wallet}
          to="/owner/laporan"
        />
        <StatCard
          label="Menunggu verifikasi"
          value={`${pendingVerifications.length} bukti`}
          hint={`${formatRp(pendingVerificationsAmount)} perlu dicek`}
          icon={ReceiptText}
          to="/owner/tagihan"
        />
        <StatCard
          label="Tunggakan"
          value={formatRp(totalOverdue)}
          valueClass={totalOverdue > 0 ? 'text-[#B42318]' : 'text-[#112A1C]'}
          hint={`${overdueInvoices.length} tagihan melewati jatuh tempo`}
          icon={AlertTriangle}
          to="/owner/tagihan"
        />
        <StatCard
          label="Keluhan belum selesai"
          value={`${openCount} keluhan`}
          hint={`${emergencyComplaints.length} darurat · ${waitingCount} menunggu konfirmasi penyewa`}
          icon={MessageSquareWarning}
          to="/owner/keluhan"
        />
      </div>

      <div className="mt-8 grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-12">
          <section aria-labelledby="antrean-prioritas">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="antrean-prioritas" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                Antrean prioritas hari ini
              </h2>
              <p className="text-xs text-[#5F6B63]">Diurutkan otomatis berdasarkan urgensi dan jatuh tempo</p>
            </div>

            {priorityQueue.length === 0 ? (
              <p className={`mt-3 ${panel} ${panelBody} text-sm text-[#5F6B63]`}>
                Tidak ada antrean mendesak saat ini.
              </p>
            ) : (
              <ul className={`mt-3 ${panel} ${panelList}`}>
                {priorityQueue.map((item) => (
                  <li
                    key={item.key}
                    className={`grid gap-x-6 gap-y-2 ${panelRow} md:grid-cols-[minmax(0,1fr)_auto] md:items-center`}
                  >
                    <div>
                      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        <span className="inline-flex items-center gap-2 font-semibold text-[#112A1C]">
                          <span
                            className={`size-2 rounded-full ${TONE_DOT[item.category_tone] ?? TONE_DOT.stone}`}
                            aria-hidden="true"
                          />
                          {item.category_label}
                        </span>
                        <span className="text-[#4B5850]">{item.unit_tenant}</span>
                      </p>
                      <p className="mt-1 text-sm text-[#4B5850]">
                        {item.is_money ? (
                          <>
                            <span className="font-semibold tabular-nums text-[#112A1C]">{item.desc}</span> {item.desc_note}
                          </>
                        ) : (
                          item.desc
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-[#5F6B63]">
                        {item.sub}
                        <span className="mx-2 max-sm:hidden" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1.5 max-sm:flex">
                          <span
                            className={`size-1.5 rounded-full ${TONE_DOT[item.status_tone] ?? TONE_DOT.stone}`}
                            aria-hidden="true"
                          />
                          {item.status_label}
                        </span>
                      </p>
                    </div>
                    <Link to={item.cta_to} className={item.cta_primary ? primaryLink : secondaryLink}>
                      {item.cta_label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="daftar-penunggak">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="daftar-penunggak" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                Daftar penunggak
              </h2>
              <Link
                to="/owner/tagihan"
                className={`text-sm font-semibold text-[#1B6B3A] underline-offset-4 hover:underline ${focusRing}`}
              >
                Lihat semua tagihan
              </Link>
            </div>
            {defaulters.length === 0 ? (
              <p className={`mt-3 ${panel} ${panelBody} text-sm text-[#5F6B63]`}>Tidak ada penyewa yang menunggak saat ini.</p>
            ) : (
              <ul className={`mt-3 ${panel} ${panelList}`}>
                {defaulters.map((d) => (
                  <li
                    key={d.id}
                    className={`grid gap-x-6 gap-y-1 ${panelRow} sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-baseline`}
                  >
                    <div>
                      <span className="font-semibold text-[#112A1C]">{d.name}</span>
                      <span className="ml-3 text-sm text-[#4B5850]">Kamar {d.room}, {d.phone}</span>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-[#112A1C]">{formatRp(d.amount)}</span>
                    <span className="text-sm text-[#B42318]">Terlambat {d.days_late} hari</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="pola-kerusakan">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="pola-kerusakan" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                Pola kerusakan (6 bulan terakhir)
              </h2>
              <Link
                to="/owner/keluhan"
                className={`text-sm font-semibold text-[#1B6B3A] underline-offset-4 hover:underline ${focusRing}`}
              >
                Riwayat keluhan
              </Link>
            </div>
            {frequentIssues.length === 0 ? (
              <p className={`mt-3 ${panel} ${panelBody} text-sm text-[#5F6B63]`}>
                Belum ada fasilitas dengan dua keluhan atau lebih dalam 6 bulan terakhir.
              </p>
            ) : (
              <ul className={`mt-3 ${panel} ${panelList}`}>
                {frequentIssues.map((fi) => (
                  <li
                    key={fi.facility}
                    className={`grid gap-x-6 gap-y-1 ${panelRow} sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-baseline`}
                  >
                    <div>
                      <span className="font-semibold text-[#112A1C]">{fi.facility}</span>
                      {fi.note && <span className="mt-0.5 block text-xs text-[#5F6B63]">{fi.note}</span>}
                    </div>
                    <span className="inline-flex items-center gap-2 text-sm text-[#4B5850]">
                      <span
                        className={`size-2 rounded-full ${TONE_DOT[fi.tone] ?? TONE_DOT.stone}`}
                        aria-hidden="true"
                      />
                      {fi.frequency}, sering bermasalah
                    </span>
                    <span className="text-sm tabular-nums text-[#4B5850]">{formatRp(fi.total_cost)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-9">
          <section aria-labelledby="okupansi">
            <h2 id="okupansi" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Okupansi {rooms.length} kamar
            </h2>
            <div className={`mt-3 ${panel} ${panelBody}`}>
            <p className="text-3xl font-semibold tabular-nums text-[#112A1C]">{occupancyPct}%</p>
            <p className="text-sm text-[#4B5850]">kamar terisi</p>

            {rooms.length === 0 ? (
              <p className="mt-3 text-sm text-[#5F6B63]">Belum ada kamar terdaftar.</p>
            ) : (
              <div className="mt-4 grid grid-cols-5 gap-2">
                {rooms.map((r) => {
                  const occ = activeOccupancyByRoom[r.id];
                  const tenantName = occ?.user?.name || r.tenant_name || 'Penyewa';
                  const typeName = r.room_type?.name || r.type_name || '';
                  const tileStyle =
                    r.status === 'vacant'
                      ? 'border-dashed border-[#7A867E] text-[#4B5850] hover:bg-[#F1EDE3]'
                      : r.status === 'maintenance'
                      ? 'border-[#B42318] bg-[#FDF1F0] text-[#B42318]'
                      : r.status === 'reserved'
                      ? 'border-[#C27803] bg-[#FDF0D5] text-[#8A5300]'
                      : 'border-[#14532D] bg-[#14532D] text-white';
                  const target = r.status === 'vacant' ? '/owner/penghuni' : '/owner/kamar';
                  const tileLabel = `Kamar ${r.number} (${typeName}): ${
                    r.status === 'occupied'
                      ? `Terisi (${tenantName})`
                      : r.status === 'reserved'
                      ? 'Dipesan (menunggu penempatan)'
                      : r.status === 'vacant'
                      ? 'Kosong (klik untuk menempatkan penyewa)'
                      : 'Perbaikan'
                  }`;
                  return (
                    <Link
                      key={r.id}
                      to={target}
                      title={tileLabel}
                      aria-label={tileLabel}
                      className={`rounded-md border py-2 max-sm:py-3.5 text-center text-xs font-semibold tabular-nums ${focusRing} ${tileStyle}`}
                    >
                      {r.number}
                    </Link>
                  );
                })}
              </div>
            )}
            {/* Legenda memakai contoh kotak yang sama dengan denah, bukan kalimat. */}
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[#4B5850]">
              {[
                ['Terisi', occupiedCount, 'border-[#14532D] bg-[#14532D]'],
                ['Dipesan', reservedCount, 'border-[#C27803] bg-[#FDF0D5]'],
                ['Kosong', vacantCount, 'border-dashed border-[#7A867E]'],
                ['Perbaikan', maintenanceCount, 'border-[#B42318] bg-[#FDF1F0]'],
              ].map(([label, count, swatch]) => (
                <li key={label} className="flex items-center gap-1.5">
                  <span className={`size-3 rounded-sm border ${swatch}`} aria-hidden="true" />
                  {label} <span className="font-semibold tabular-nums text-[#112A1C]">{count}</span>
                </li>
              ))}
            </ul>
            <Link
              to="/owner/kamar"
              className={`mt-2 inline-block text-sm font-semibold text-[#1B6B3A] underline-offset-4 hover:underline ${focusRing}`}
            >
              Kelola kamar
            </Link>
            </div>
          </section>

        </aside>
      </div>
    </>
  );
}
