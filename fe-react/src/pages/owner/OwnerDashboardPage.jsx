import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryLink = `inline-flex items-center justify-center rounded-md bg-[#14532D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0B331C] ${focusRing}`;
const secondaryLink = `inline-flex items-center justify-center rounded-md border border-[#CFC9BC] px-4 py-2 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] ${focusRing}`;

// Warna titik penanda: dipakai untuk kategori dan status antrean.
const TONE_DOT = {
  forest: 'bg-[#14532D]',
  amber: 'bg-[#C27803]',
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


  // Map active occupancy by room_id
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

  // Invoices aggregation
  const incomeThisMonth = Number(summary.income_this_month) || 0;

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
  const waitingComplaints = complaints.filter((c) => c.status === 'resolved');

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
      cta_label: 'Tangani',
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
      sub: `${inv.number} · jatuh tempo ${formatDate(inv.due_date)}`,
      desc: formatRp(inv.amount),
      desc_note: '(Terlambat)',
      is_money: true,
      status_label: 'Terlambat',
      status_tone: 'crimson',
      cta_label: 'Catat bayar tunai',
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
        <p role="alert" className="mb-5 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
          {errorMsg}
        </p>
      )}

      {/* Sapaan dan ringkasan hari ini */}
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-[#E5E1D8] pb-6">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Selamat datang, {ownerName}
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            {occupiedCount} dari {rooms.length} kamar terisi aktif. Terdapat {pendingVerifications.length} bukti
            transfer menunggu verifikasi dan {emergencyComplaints.length} keluhan darurat yang perlu segera
            ditangani.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/owner/laporan" className={secondaryLink}>
            Ekspor Laporan Excel
          </Link>
          <Link to="/owner/penghuni" className={primaryLink}>
            Tambah penyewa
          </Link>
        </div>
      </header>

      <div className="mt-8 grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-12">
          {/* Antrean prioritas */}
          <section aria-labelledby="antrean-prioritas">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="antrean-prioritas" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                Antrean prioritas hari ini
              </h2>
              <p className="text-xs text-[#7A867E]">Diurutkan otomatis berdasarkan urgensi dan jatuh tempo</p>
            </div>

            {priorityQueue.length === 0 ? (
              <p className="mt-4 text-sm text-[#7A867E]">
                Tidak ada antrean mendesak saat ini. Semua operasional berjalan lancar.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E5E1D8] border-y border-[#E5E1D8]">
                {priorityQueue.map((item) => (
                  <li
                    key={item.key}
                    className="grid gap-x-6 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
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
                      <p className="mt-1 text-sm text-[#112A1C]">
                        {item.is_money ? (
                          <>
                            <span className="font-semibold tabular-nums">{item.desc}</span> {item.desc_note}
                          </>
                        ) : (
                          item.desc
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-[#7A867E]">
                        {item.sub}
                        <span className="mx-2" aria-hidden="true">/</span>
                        <span className="inline-flex items-center gap-1.5">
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

          {/* Daftar penunggak */}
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
              <p className="mt-3 text-sm text-[#7A867E]">Tidak ada penyewa yang menunggak saat ini.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E5E1D8] border-y border-[#E5E1D8]">
                {defaulters.map((d) => (
                  <li
                    key={d.id}
                    className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-baseline"
                  >
                    <div>
                      <span className="font-semibold text-[#112A1C]">{d.name}</span>
                      <span className="ml-3 text-sm text-[#7A867E]">Kamar {d.room}, {d.phone}</span>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-[#112A1C]">{formatRp(d.amount)}</span>
                    <span className="text-sm text-[#B42318]">Terlambat {d.days_late} hari</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Pola kerusakan */}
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
              <p className="mt-3 text-sm text-[#7A867E]">
                Belum ada fasilitas dengan &ge;2 keluhan dalam 6 bulan terakhir.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E5E1D8] border-y border-[#E5E1D8]">
                {frequentIssues.map((fi) => (
                  <li
                    key={fi.facility}
                    className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-baseline"
                  >
                    <div>
                      <span className="font-semibold text-[#112A1C]">{fi.facility}</span>
                      {fi.note && <span className="mt-0.5 block text-xs text-[#7A867E]">{fi.note}</span>}
                    </div>
                    <span className="inline-flex items-center gap-2 text-sm text-[#112A1C]">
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

        {/* Okupansi dan angka keuangan */}
        <aside className="space-y-9 xl:border-l xl:border-[#E5E1D8] xl:pl-8">
          <section aria-labelledby="okupansi">
            <h2 id="okupansi" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Okupansi {rooms.length} kamar
            </h2>
            <p className="mt-1 text-3xl font-semibold tabular-nums text-[#112A1C]">{occupancyPct}%</p>
            <p className="text-sm text-[#4B5850]">
              {occupiedCount} terisi, {reservedCount} dipesan, {vacantCount} kosong, {maintenanceCount} perbaikan
            </p>

            {rooms.length === 0 ? (
              <p className="mt-3 text-sm text-[#7A867E]">Belum ada data unit kamar terdaftar.</p>
            ) : (
              <div className="mt-4 grid grid-cols-5 gap-2">
                {rooms.map((r) => {
                  const occ = activeOccupancyByRoom[r.id];
                  const tenantName = occ?.user?.name || r.tenant_name || 'Penghuni';
                  const typeName = r.room_type?.name || r.type_name || '';
                  const tileStyle =
                    r.status === 'vacant'
                      ? 'border-dashed border-[#9AA59E] text-[#4B5850] hover:bg-[#F1EDE3]'
                      : r.status === 'maintenance'
                      ? 'border-[#B42318] bg-[#FDF1F0] text-[#B42318]'
                      : r.status === 'reserved'
                      ? 'border-[#C27803] bg-[#FDF0D5] text-[#8A5300]'
                      : 'border-[#14532D] bg-[#14532D] text-white';
                  const target = r.status === 'vacant' ? '/owner/penghuni' : '/owner/kamar';
                  return (
                    <Link
                      key={r.id}
                      to={target}
                      title={`Kamar ${r.number} (${typeName}): ${
                        r.status === 'occupied'
                          ? `Terisi (${tenantName})`
                          : r.status === 'reserved'
                          ? 'Dipesan (menunggu penempatan)'
                          : r.status === 'vacant'
                          ? 'Kosong (Klik untuk tempatkan)'
                          : 'Perbaikan'
                      }`}
                      className={`rounded-md border py-2 text-center text-xs font-semibold tabular-nums ${focusRing} ${tileStyle}`}
                    >
                      {r.number}
                    </Link>
                  );
                })}
              </div>
            )}
            <p className="mt-3 text-xs text-[#7A867E]">
              Kotak penuh: terisi. Kotak kuning: dipesan. Garis putus-putus: kosong. Merah: perbaikan.
            </p>
            <Link
              to="/owner/kamar"
              className={`mt-2 inline-block text-sm font-semibold text-[#1B6B3A] underline-offset-4 hover:underline ${focusRing}`}
            >
              Kelola kamar
            </Link>
          </section>

          <section aria-labelledby="ringkasan-uang" className="border-t border-[#E5E1D8] pt-7">
            <h2 id="ringkasan-uang" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Uang dan keluhan
            </h2>
            <dl className="mt-3 space-y-5 text-sm">
              <div>
                <dt className="text-[#7A867E]">Pemasukan lunas bulan ini (terverifikasi)</dt>
                <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-[#112A1C]">
                  {formatRp(incomeThisMonth)}
                </dd>
                <dd className="text-xs text-[#7A867E]">
                  {summary.income_count || 0} transaksi
                  {summary.income_period ? ` · ${summary.income_period}` : ''}. Pembayaran lunas otomatis menerbitkan
                  kuitansi PDF.
                </dd>
              </div>
              <div>
                <dt className="text-[#7A867E]">Menunggu verifikasi transfer</dt>
                <dd className="mt-0.5 font-semibold text-[#112A1C]">
                  <Link
                    to="/owner/tagihan"
                    className={`underline-offset-4 hover:underline ${focusRing}`}
                  >
                    {pendingVerifications.length} bukti ({formatRp(pendingVerificationsAmount)})
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-[#7A867E]">Tunggakan</dt>
                <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-[#B42318]">
                  {formatRp(totalOverdue)}
                </dd>
                <dd className="text-xs text-[#7A867E]">
                  {overdueInvoices.length} tagihan melewati jatuh tempo
                </dd>
              </div>
              <div>
                <dt className="text-[#7A867E]">Tiket keluhan terbuka</dt>
                <dd className="mt-0.5 font-semibold text-[#112A1C]">
                  <Link
                    to="/owner/keluhan"
                    className={`underline-offset-4 hover:underline ${focusRing}`}
                  >
                    {emergencyComplaints.length} darurat,{' '}
                    {Math.max(0, openComplaints.length - emergencyComplaints.length)} biasa
                  </Link>
                </dd>
                <dd className="text-xs text-[#7A867E]">
                  {waitingComplaints.length} menunggu konfirmasi penyewa
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}
