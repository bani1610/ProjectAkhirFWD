import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Search,
  TicketCheck,
  UserRound,
  Wrench,
  X,
} from 'lucide-react';
import { api, openFile } from '../../lib/api';
import Modal from '../../components/owner/Modal';

const OPEN_STATUSES = ['submitted', 'accepted', 'in_progress'];
const STATUS_SEQUENCE = ['submitted', 'accepted', 'in_progress', 'resolved'];
const STATUS_META = {
  submitted: { label: 'Baru masuk', className: 'bg-slate-100 text-slate-700 ring-slate-600/10' },
  accepted: { label: 'Diterima', className: 'bg-blue-50 text-blue-700 ring-blue-600/15' },
  in_progress: { label: 'Sedang ditangani', className: 'bg-amber-50 text-amber-800 ring-amber-600/20' },
  resolved: { label: 'Menunggu konfirmasi', className: 'bg-violet-50 text-violet-700 ring-violet-600/15' },
  confirmed: { label: 'Selesai', className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15' },
};
const fallbackNotify = (message) => window.alert(message);

export default function OwnerComplaintsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || fallbackNotify;

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [baselineFacility, setBaselineFacility] = useState(null);
  const [form, setForm] = useState({
    status: 'resolved',
    root_cause_category: 'normal_wear',
    root_cause_note: '',
    action_taken: '',
    repair_cost: 0,
    comment: '',
  });

  const fetchComplaints = useCallback(async () => {
    try {
      const res = await api.get('/owner/complaints');
      const list = res.data?.data || [];
      setComplaints(Array.isArray(list) ? list : []);
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memuat daftar keluhan.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchComplaints);
  }, [fetchComplaints]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  const formatDate = (val) => {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return val;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  };

  const openInspect = async (c) => {
    setSelected(c);
    setBaselineFacility(null);
    const currentStep = STATUS_SEQUENCE.indexOf(c.status);
    setForm({
      status: currentStep >= 0 && currentStep < STATUS_SEQUENCE.length - 1
        ? STATUS_SEQUENCE[currentStep + 1]
        : c.status,
      root_cause_category: c.root_cause_category || 'normal_wear',
      root_cause_note: c.root_cause_note || '',
      action_taken: c.action_taken || '',
      repair_cost: c.repair_cost ?? 0,
      comment: '',
    });

    if (c.room_id) {
      try {
        const res = await api.get(`/owner/rooms/${c.room_id}/facilities`);
        const rfList = res.data?.data || res.data?.room_facilities || res.data || [];
        const match = (Array.isArray(rfList) ? rfList : []).find(
          (rf) => Number(rf.facility_id) === Number(c.facility_id)
        );
        if (match) setBaselineFacility(match);
      } catch {
        // Baseline fasilitas opsional; form tetap bisa diisi tanpa data ini.
      }
    }
  };

  const handleSaveInspection = async (e) => {
    e.preventDefault();
    if (!selected) return;
    const statusChanged = form.status !== selected.status;
    if (!statusChanged && !form.comment.trim()) return;

    setSaving(true);
    try {
      // API hanya menerima satu langkah per transisi; jalankan berurutan sampai status tujuan.
      const steps = ['submitted', 'accepted', 'in_progress', 'resolved'];
      const actionFrom = { submitted: 'accept', accepted: 'start_processing', in_progress: 'resolve' };
      let current = steps.indexOf(selected.status);
      const target = steps.indexOf(form.status);
      while (current >= 0 && current < target) {
        const action = actionFrom[steps[current]];
        await api.post(`/complaints/${selected.id}/transition`, action === 'resolve'
          ? {
              action,
              root_cause_category: form.root_cause_category,
              root_cause_note: form.root_cause_note,
              action_taken: form.action_taken,
              repair_cost: Number(form.repair_cost),
            }
          : { action });
        current += 1;
      }

      if (form.comment.trim()) {
        await api.post(`/complaints/${selected.id}/comments`, {
          body: form.comment.trim(),
        });
      }

      await fetchComplaints();
      setSelected(null);
      notify(statusChanged
        ? form.status === 'resolved'
          ? 'Tiket ditandai selesai dan penghuni akan diminta melakukan konfirmasi.'
          : 'Status tiket berhasil diperbarui.'
        : 'Komentar berhasil dikirim ke penghuni.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memperbarui status keluhan.');
    } finally {
      setSaving(false);
    }
  };

  const categoryLabel = {
    facility_mismatch: 'Fasilitas tidak sesuai',
    damage: 'Kerusakan',
    cleanliness: 'Kebersihan',
    security: 'Keamanan',
    other: 'Lainnya',
  };

  const activeEmergencies = complaints.filter(
    (c) => c.urgency === 'emergency' && OPEN_STATUSES.includes(c.status),
  ).length;
  const completedCount = complaints.filter((c) => c.status === 'confirmed').length;
  const waitingConfirmationCount = complaints.filter((c) => c.status === 'resolved').length;
  const query = search.trim().toLocaleLowerCase('id-ID');
  const filtered = complaints.filter((c) => {
    const isOpen = OPEN_STATUSES.includes(c.status);
    const matchesFilter = filter === 'all'
      || (filter === 'action' && isOpen)
      || (filter === 'emergency' && c.urgency === 'emergency' && isOpen)
      || (filter === 'resolved' && c.status === 'resolved')
      || (filter === 'confirmed' && c.status === 'confirmed');
    const matchesSearch = !query || [
      c.title,
      c.description,
      c.user?.name,
      c.tenant_name,
      c.room?.number,
      c.room_number,
      c.facility?.name,
      c.facility_name,
    ].some((value) => String(value || '').toLocaleLowerCase('id-ID').includes(query));

    return matchesFilter && matchesSearch;
  });

  const filters = [
    { key: 'all', label: 'Semua tiket', count: complaints.length },
    { key: 'action', label: 'Perlu ditangani', count: complaints.filter((c) => OPEN_STATUSES.includes(c.status)).length },
    { key: 'emergency', label: 'Darurat aktif', count: activeEmergencies },
    { key: 'resolved', label: 'Menunggu konfirmasi', count: waitingConfirmationCount },
    { key: 'confirmed', label: 'Selesai', count: completedCount },
  ];
  const statusOptions = selected?.status === 'confirmed'
    ? ['confirmed']
    : STATUS_SEQUENCE.slice(Math.max(0, STATUS_SEQUENCE.indexOf(selected?.status)));
  const hasStatusChange = Boolean(selected && form.status !== selected.status);
  const canRecordResolution = Boolean(
    selected && form.status === 'resolved' && !['resolved', 'confirmed'].includes(selected.status),
  );
  const canSubmit = hasStatusChange || Boolean(form.comment.trim());

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-5 border-b border-[#E5E1D8] pb-6">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#1B6B3A]">
            <TicketCheck size={15} aria-hidden="true" />
            Pusat penanganan
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold leading-[1.15] tracking-tight text-[#112A1C]">
            Keluhan & Perbaikan
          </h1>
          <p className="mt-1.5 max-w-155 text-[14.5px] text-[#4B5850]">
            Pantau laporan penghuni, lanjutkan penanganan, dan catat hasil perbaikan dalam satu tempat.
          </p>
        </div>
        <div className="rounded-full border border-[#E5E1D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#4B5850]">
          {complaints.length} tiket tercatat
        </div>
      </div>

      <section aria-label="Ringkasan tiket keluhan" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5E1D8] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#657168]">Perlu ditangani</span>
            <span className="grid size-9 place-items-center rounded-xl bg-[#EAF3ED] text-[#14532D]">
              <Wrench size={17} aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums text-[#112A1C]">
            {complaints.filter((c) => OPEN_STATUSES.includes(c.status)).length}
          </p>
          <p className="mt-0.5 text-[11px] text-[#7A867E]">Masuk, diterima, atau diproses</p>
        </div>
        <div className="rounded-2xl border border-[#F2D2CE] bg-[#FFF9F8] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#8F3028]">Darurat aktif</span>
            <span className="grid size-9 place-items-center rounded-xl bg-[#FDE9E7] text-[#B42318]">
              <AlertTriangle size={17} aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums text-[#8F3028]">{activeEmergencies}</p>
          <p className="mt-0.5 text-[11px] text-[#9B6B66]">Prioritaskan untuk ditangani</p>
        </div>
        <div className="rounded-2xl border border-[#E5E1D8] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#657168]">Menunggu konfirmasi</span>
            <span className="grid size-9 place-items-center rounded-xl bg-[#F1EDFA] text-[#6D4EB2]">
              <Clock3 size={17} aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums text-[#112A1C]">{waitingConfirmationCount}</p>
          <p className="mt-0.5 text-[11px] text-[#7A867E]">Menunggu respons penghuni</p>
        </div>
        <div className="rounded-2xl border border-[#E5E1D8] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#657168]">Selesai</span>
            <span className="grid size-9 place-items-center rounded-xl bg-[#EAF3ED] text-[#14532D]">
              <CheckCircle2 size={17} aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums text-[#112A1C]">{completedCount}</p>
          <p className="mt-0.5 text-[11px] text-[#7A867E]">Sudah dikonfirmasi penghuni</p>
        </div>
      </section>

      <section aria-labelledby="complaint-list-title" className="overflow-hidden rounded-2xl border border-[#E5E1D8] bg-white">
        <div className="border-b border-[#E5E1D8] px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="complaint-list-title" className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Daftar tiket
              </h2>
              <p className="mt-1 text-xs text-[#7A867E]">
                Pilih tiket untuk melihat bukti dan memperbarui penanganan.
              </p>
            </div>
            <label className="relative block w-full sm:w-72">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7A867E]" />
              <span className="sr-only">Cari tiket keluhan</span>
              <input
                type="search"
                placeholder="Cari keluhan, penghuni, kamar..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-xl border border-[#D9D4C7] bg-[#FDFCF9] pl-9 pr-9 text-[13px] text-[#112A1C] outline-none transition placeholder:text-[#9AA39D] focus:border-[#1B6B3A] focus:bg-white focus:ring-3 focus:ring-[#1B6B3A]/10"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-[#7A867E] hover:bg-[#F1EDE3] hover:text-[#112A1C]"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </label>
          </div>
          <div className="-mb-5 mt-5 flex gap-2 overflow-x-auto pb-5" role="group" aria-label="Filter tiket keluhan">
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                  filter === item.key
                    ? 'border-[#14532D] bg-[#14532D] text-white shadow-sm'
                    : 'border-[#E5E1D8] bg-white text-[#526057] hover:border-[#A9B6AC] hover:bg-[#F9FAF8]'
                }`}
              >
                {item.label}
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                  filter === item.key ? 'bg-white/15 text-white' : 'bg-[#F1EDE3] text-[#526057]'
                }`}>
                  {item.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 bg-[#F9F8F4] p-3 sm:p-5">
          {loading ? (
            <div className="space-y-3" aria-busy="true" aria-label="Memuat tiket keluhan">
              {[1, 2, 3].map((item) => (
                <div key={item} className="h-36 animate-pulse rounded-2xl border border-[#E5E1D8] bg-white" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D9D4C7] bg-white px-5 py-12 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#F1EDE3] text-[#66736A]">
                <TicketCheck size={22} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-sm font-bold text-[#112A1C]">
                {complaints.length === 0 ? 'Belum ada tiket keluhan' : 'Tidak ada tiket yang cocok'}
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#7A867E]">
                {complaints.length === 0
                  ? 'Tiket dari penghuni akan muncul di sini dan siap ditinjau.'
                  : 'Coba ubah kata pencarian atau pilih filter yang lain.'}
              </p>
              {(search || filter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                  className="mt-4 rounded-lg px-3 py-2 text-xs font-bold text-[#14532D] hover:bg-[#EAF3ED]"
                >
                  Hapus filter
                </button>
              )}
            </div>
          ) : (
            filtered.map((c) => {
              const isOpen = OPEN_STATUSES.includes(c.status);
              const roomNum = c.room?.number || c.room_number || '-';
              const tenantName = c.user?.name || c.tenant_name || 'Penghuni';
              const facName = c.facility?.name || c.facility_name;
              const status = STATUS_META[c.status] || { label: c.status, className: 'bg-slate-100 text-slate-700 ring-slate-600/10' };
              const category = categoryLabel[c.category] || 'Keluhan umum';

              return (
                <article
                  key={c.id}
                  className={`rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(16,24,16,0.03)] transition hover:shadow-[0_8px_24px_-16px_rgba(16,24,16,0.22)] sm:p-5 ${
                    c.urgency === 'emergency' && isOpen ? 'border-[#F0C5C1] border-l-4 border-l-[#C43D33]' : 'border-[#E5E1D8]'
                  }`}
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                          c.urgency === 'emergency'
                            ? 'bg-[#FDE9E7] text-[#B42318]'
                            : 'bg-[#F1EDE3] text-[#5D675F]'
                        }`}>
                          {c.urgency === 'emergency' && <AlertTriangle size={12} aria-hidden="true" />}
                          {c.urgency === 'emergency' ? 'Darurat' : 'Normal'}
                        </span>
                        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold ring-1 ring-inset ${status.className}`}>
                          {status.label}
                        </span>
                        {c.created_at && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#7A867E]">
                            <CalendarDays size={13} aria-hidden="true" />
                            {formatDate(c.created_at)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-3 break-words text-[15px] font-bold leading-snug text-[#112A1C] sm:text-base">
                        {c.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-[#657168]">
                        {c.description || 'Tidak ada deskripsi tambahan.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openInspect(c)}
                      className={`inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] sm:w-auto ${
                        isOpen
                          ? 'bg-[#14532D] text-white hover:bg-[#0F3F22]'
                          : 'border border-[#D9D4C7] bg-white text-[#24382B] hover:border-[#14532D] hover:bg-[#F7FAF7]'
                      }`}
                    >
                      {isOpen ? <Wrench size={15} aria-hidden="true" /> : <TicketCheck size={15} aria-hidden="true" />}
                      {isOpen ? 'Tinjau & tangani' : 'Lihat detail'}
                    </button>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#F0EEE8] pt-3.5 text-[11.5px] text-[#657168]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#34463A]">
                      <UserRound size={14} aria-hidden="true" />
                      {tenantName}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="font-bold text-[#34463A]">Kamar {roomNum}</span>
                    </span>
                    <span>{category}{facName ? ` · ${facName}` : ''}</span>
                    {c.repair_cost !== null && c.repair_cost !== undefined && (
                      <span className="ml-auto font-bold tabular-nums text-[#34463A]">
                        Biaya {formatRp(c.repair_cost)}
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>

      {/* Drawer Side-by-Side Photo Comparison & Root Cause */}
      {selected && (
        <Modal
          bare
          size="lg"
          title={`Tiket #${selected.id} · Kamar ${selected.room?.number || selected.room_number || '-'}`}
          subtitle={`${selected.user?.name || selected.tenant_name || 'Penghuni'} · ${selected.title}`}
          onClose={() => setSelected(null)}
          dismissible={false}
        >
            <form onSubmit={handleSaveInspection} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl p-3.5 border border-[#E5E1D8] bg-[#FDFCF9]">
                    <div className="text-[11px] font-bold text-[#1B6B3A] mb-1">
                      Kondisi awal ({formatDate(baselineFacility?.recorded_at)})
                    </div>
                    <p className="text-[12.5px] text-[#4B5850]">
                      {baselineFacility?.note || 'Tidak ada catatan kondisi awal khusus untuk fasilitas ini.'}
                    </p>
                    {(baselineFacility?.photo_url || baselineFacility?.photo_path) && (
                      <button
 type="button"
 onClick={() => openFile(baselineFacility.photo_url).catch(() => notify('Gagal membuka foto.'))}
 className="inline-block mt-2 text-xs font-semibold text-[#1B6B3A] underline cursor-pointer"
 >
                        Lihat Foto Awal
                      </button>
                    )}
                  </div>
                  <div className="rounded-xl p-3.5 border border-[#FECACA] bg-[#FFF7F7]">
                    <div className="text-[11px] font-bold text-[#B91C1C] mb-1">
                      Bukti keluhan ({formatDate(selected.created_at)})
                    </div>
                    <p className="text-[12.5px] text-[#4B5850]">{selected.description}</p>
                    {Array.isArray(selected.photos) && selected.photos.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {selected.photos.map((p, idx) => (
                          <button
                            key={p.id || idx}
                            type="button"
                            onClick={() => openFile(p.url).catch(() => notify('Gagal membuka foto.'))}
                            className="text-xs font-semibold text-[#B91C1C] underline cursor-pointer"
                          >
                            Foto #{idx + 1}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="complaint-status" className="text-[13px] font-semibold text-[#112A1C]">
                      Status penanganan
                    </label>
                    <select
                      id="complaint-status"
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      disabled={['resolved', 'confirmed'].includes(selected.status)}
                      className="w-full rounded-lg border border-[#D9D4C7] bg-white px-3 py-2.5 text-[13.5px] text-[#112A1C] focus:border-[#1B6B3A] focus:outline-none focus:ring-3 focus:ring-[#1B6B3A]/15 disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]"
                    >
                      {statusOptions.map((statusValue) => (
                        <option key={statusValue} value={statusValue}>
                          {STATUS_META[statusValue]?.label || statusValue}
                          {statusValue === 'resolved' ? ' — minta konfirmasi penghuni' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="complaint-root-cause-category" className="text-[13px] font-semibold text-[#112A1C]">
                      Kategori Penyebab
                    </label>
                    <select
                      id="complaint-root-cause-category"
                      value={form.root_cause_category}
                      onChange={(e) => setForm({ ...form, root_cause_category: e.target.value })}
                      disabled={!canRecordResolution}
                      className="w-full rounded-lg border border-[#D9D4C7] bg-white px-3 py-2.5 text-[13.5px] text-[#112A1C] focus:border-[#1B6B3A] focus:outline-none focus:ring-3 focus:ring-[#1B6B3A]/15 disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]"
                    >
                      <option value="normal_wear">Usia / pemakaian wajar</option>
                      <option value="tenant_misuse">Kesalahan pemakaian penyewa</option>
                      <option value="quality_installation">Kualitas barang / pemasangan</option>
                      <option value="external">Faktor eksternal (listrik, cuaca)</option>
                      <option value="other">Lainnya</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="complaint-root-cause-note" className="text-[13px] font-semibold text-[#112A1C]">
                    Catatan Penyebab
                  </label>
                  <textarea
                    id="complaint-root-cause-note"
                    rows={2}
                    required={canRecordResolution}
                    disabled={!canRecordResolution}
                    placeholder="Contoh: Kapasitor kipas sudah lemah karena usia pemakaian."
                    value={form.root_cause_note}
                    onChange={(e) => setForm({ ...form, root_cause_note: e.target.value })}
                    className="w-full rounded-lg border border-[#D9D4C7] bg-white px-3 py-2.5 text-[13.5px] text-[#112A1C] focus:border-[#1B6B3A] focus:outline-none focus:ring-3 focus:ring-[#1B6B3A]/15 disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="complaint-action-taken" className="text-[13px] font-semibold text-[#112A1C]">
                    Tindakan Perbaikan yang Dilakukan
                  </label>
                  <textarea
                    id="complaint-action-taken"
                    rows={2}
                    required={canRecordResolution}
                    disabled={!canRecordResolution}
                    placeholder="Contoh: Selang pembuangan AC dibersihkan & dites."
                    value={form.action_taken}
                    onChange={(e) => setForm({ ...form, action_taken: e.target.value })}
                    className="w-full rounded-lg border border-[#D9D4C7] bg-white px-3 py-2.5 text-[13.5px] text-[#112A1C] focus:border-[#1B6B3A] focus:outline-none focus:ring-3 focus:ring-[#1B6B3A]/15 disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="complaint-repair-cost" className="text-[13px] font-semibold text-[#112A1C]">
                      Biaya perbaikan (Rp)
                    </label>
                    <input
                      id="complaint-repair-cost"
                      type="number"
                      required={canRecordResolution}
                      min={0}
                      disabled={!canRecordResolution}
                      value={form.repair_cost}
                      onChange={(e) => setForm({ ...form, repair_cost: e.target.value })}
                      className="w-full rounded-lg border border-[#D9D4C7] bg-white px-3 py-2.5 text-[13.5px] tabular-nums text-[#112A1C] focus:border-[#1B6B3A] focus:outline-none focus:ring-3 focus:ring-[#1B6B3A]/15 disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]"
                    />
                    {form.status === 'resolved' && selected.status !== 'resolved' && selected.status !== 'confirmed' && (
                      <p className="text-[11px] text-[#7A867E]">Isi catatan dan tindakan perbaikan sebelum menyelesaikan tiket.</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="complaint-comment" className="text-[13px] font-semibold text-[#112A1C]">
                      Pesan untuk penghuni <span className="font-normal text-[#7A867E]">(opsional)</span>
                    </label>
                    <input
                      id="complaint-comment"
                      type="text"
                      placeholder="Tulis kabar atau catatan tambahan..."
                      value={form.comment}
                      onChange={(e) => setForm({ ...form, comment: e.target.value })}
                      className="w-full rounded-lg border border-[#D9D4C7] bg-white px-3 py-2.5 text-[13.5px] text-[#112A1C] focus:border-[#1B6B3A] focus:outline-none focus:ring-3 focus:ring-[#1B6B3A]/15"
                    />
                  </div>
                </div>
              </div>
              <div className="sticky bottom-0 mt-auto px-6.5 py-4 border-t border-[#E5E1D8] bg-[#FBFAF7] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving || !canSubmit}
                  className="rounded-lg bg-[#14532D] px-4.5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#0F3F22] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving
                    ? 'Menyimpan...'
                    : hasStatusChange && form.status === 'resolved'
                      ? 'Selesaikan & beri kabar'
                      : hasStatusChange
                        ? 'Simpan perubahan status'
                        : 'Kirim komentar'}
                </button>
              </div>
            </form>
        </Modal>
      )}
    </>
  );
}
