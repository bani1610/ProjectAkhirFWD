import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, openFile } from '../../lib/api';
import Modal from '../../components/owner/Modal';
import { btn, field } from '../../components/owner/modalStyles';

const OPEN_STATUSES = ['submitted', 'accepted', 'in_progress'];
const STATUS_SEQUENCE = ['submitted', 'accepted', 'in_progress', 'resolved'];
const STATUS_META = {
  submitted: { label: 'Baru masuk', dot: 'bg-[#7A867E]' },
  accepted: { label: 'Diterima', dot: 'bg-[#2F5D9E]' },
  in_progress: { label: 'Sedang ditangani', dot: 'bg-[#C27803]' },
  resolved: { label: 'Menunggu konfirmasi', dot: 'bg-[#6D4EB2]' },
  confirmed: { label: 'Selesai', dot: 'bg-[#14532D]' },
};
const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const filterField = `h-10 w-full rounded-md border border-[#CFC9BC] bg-white px-3 text-sm text-[#112A1C] ${focusRing}`;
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
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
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

  useEffect(() => {
    const target = window.location.hash?.slice(1);
    if (!target) return;
    const element = document.getElementById(target);
    if (element) {
      setTimeout(() => element.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    }
  }, [complaints]);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-[#E5E1D8] pb-6">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>Keluhan dan perbaikan</h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Pantau laporan penghuni, lanjutkan penanganan, dan catat hasil perbaikan dalam satu tempat.
          </p>
        </div>
        <p className="text-sm text-[#4B5850]">{complaints.length} tiket tercatat</p>
      </header>

      <section aria-labelledby="complaint-list-title" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="complaint-list-title" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Daftar tiket
            </h2>
            <p className="mt-1 text-sm text-[#7A867E]">Pilih tiket untuk melihat bukti dan memperbarui penanganan.</p>
          </div>
          <label className="block w-full sm:w-72">
            <span className="sr-only">Cari tiket keluhan</span>
            <input
              type="search"
              placeholder="Cari keluhan, penghuni, atau kamar"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={filterField}
            />
          </label>
        </div>

        {/* Filter: tab teks dengan garis bawah untuk yang aktif */}
        <div
          className="mt-5 flex gap-x-6 overflow-x-auto border-b border-[#E5E1D8]"
          role="group"
          aria-label="Filter tiket keluhan"
        >
          {filters.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
              className={`-mb-px shrink-0 cursor-pointer border-b-2 pb-3 text-sm transition ${focusRing} ${
                filter === item.key
                  ? 'border-[#14532D] font-semibold text-[#112A1C]'
                  : 'border-transparent text-[#4B5850] hover:text-[#112A1C]'
              }`}
            >
              {item.label} <span className="tabular-nums text-[#7A867E]">{item.count}</span>
            </button>
          ))}
        </div>

        {loading ? (
          <div className="mt-4 space-y-3" aria-busy="true" aria-label="Memuat tiket keluhan">
            {[1, 2, 3].map((item) => (
              <div key={item} className="h-24 animate-pulse rounded-md bg-[#EDEAE0]" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <h3 className="text-sm font-semibold text-[#112A1C]">
              {complaints.length === 0 ? 'Belum ada tiket keluhan' : 'Tidak ada tiket yang cocok'}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[#7A867E]">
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
                className={`mt-3 cursor-pointer text-sm font-semibold text-[#1B6B3A] underline underline-offset-4 ${focusRing}`}
              >
                Hapus filter
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[#E5E1D8]">
            {filtered.map((c) => {
              const isOpen = OPEN_STATUSES.includes(c.status);
              const roomNum = c.room?.number || c.room_number || '-';
              const tenantName = c.user?.name || c.tenant_name || 'Penghuni';
              const facName = c.facility?.name || c.facility_name;
              const status = STATUS_META[c.status] || { label: c.status, dot: 'bg-[#7A867E]' };
              const category = categoryLabel[c.category] || 'Keluhan umum';
              const urgent = c.urgency === 'emergency' && isOpen;

              return (
                <li key={c.id} id={`complaint-${c.id}`} className="scroll-mt-24">
                  <article
                    className={`grid gap-x-6 gap-y-3 py-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start ${
                      urgent ? 'border-l-4 border-[#B42318] pl-4' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        {c.urgency === 'emergency' && <span className="font-semibold text-[#B42318]">Darurat</span>}
                        <span className="inline-flex items-center gap-2 text-[#112A1C]">
                          <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                          {status.label}
                        </span>
                        {c.created_at && <span className="text-[#7A867E]">{formatDate(c.created_at)}</span>}
                      </p>
                      <h3 className={`${headingFont} mt-2 break-words text-lg font-bold leading-snug text-[#112A1C]`}>
                        {c.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
                        {c.description || 'Tidak ada deskripsi tambahan.'}
                      </p>
                      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#4B5850]">
                        <span className="font-semibold text-[#112A1C]">{tenantName}</span>
                        <span>Kamar {roomNum}</span>
                        <span>
                          {category}
                          {facName ? `, ${facName}` : ''}
                        </span>
                        {c.repair_cost !== null && c.repair_cost !== undefined && (
                          <span className="font-semibold tabular-nums text-[#112A1C]">
                            Biaya {formatRp(c.repair_cost)}
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openInspect(c)}
                      className={isOpen ? btn.primary : btn.secondary}
                    >
                      {isOpen ? 'Tinjau & tangani' : 'Lihat detail'}
                    </button>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Dialog: kondisi awal dibandingkan dengan bukti keluhan, lalu catatan penanganan */}
      {selected && (
        <Modal
          bare
          size="lg"
          title={`Tiket #${selected.id}, Kamar ${selected.room?.number || selected.room_number || '-'}`}
          subtitle={`${selected.user?.name || selected.tenant_name || 'Penghuni'}, ${selected.title}`}
          onClose={() => setSelected(null)}
          dismissible={false}
        >
          <form onSubmit={handleSaveInspection} className="flex flex-1 flex-col">
            <div className="flex flex-1 flex-col gap-5 px-6 py-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="border-l-2 border-[#14532D] pl-4">
                  <h3 className="text-sm font-semibold text-[#112A1C]">
                    Kondisi awal ({formatDate(baselineFacility?.recorded_at)})
                  </h3>
                  <p className="mt-1 text-sm text-[#4B5850]">
                    {baselineFacility?.note || 'Tidak ada catatan kondisi awal khusus untuk fasilitas ini.'}
                  </p>
                  {(baselineFacility?.photo_url || baselineFacility?.photo_path) && (
                    <button
                      type="button"
                      onClick={() => openFile(baselineFacility.photo_url).catch(() => notify('Gagal membuka foto.'))}
                      className={`mt-2 cursor-pointer text-sm font-semibold text-[#1B6B3A] underline underline-offset-4 ${focusRing}`}
                    >
                      Lihat Foto Awal
                    </button>
                  )}
                </div>
                <div className="border-l-2 border-[#B42318] pl-4">
                  <h3 className="text-sm font-semibold text-[#112A1C]">
                    Bukti keluhan ({formatDate(selected.created_at)})
                  </h3>
                  <p className="mt-1 text-sm text-[#4B5850]">{selected.description}</p>
                  {Array.isArray(selected.photos) && selected.photos.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                      {selected.photos.map((p, idx) => (
                        <button
                          key={p.id || idx}
                          type="button"
                          onClick={() => openFile(p.url).catch(() => notify('Gagal membuka foto.'))}
                          className={`cursor-pointer text-sm font-semibold text-[#B42318] underline underline-offset-4 ${focusRing}`}
                        >
                          Foto #{idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="complaint-status" className={field.label}>Status penanganan</label>
                  <select
                    id="complaint-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    disabled={['resolved', 'confirmed'].includes(selected.status)}
                    className={`${field.input} disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]`}
                  >
                    {statusOptions.map((statusValue) => (
                      <option key={statusValue} value={statusValue}>
                        {STATUS_META[statusValue]?.label || statusValue}
                        {statusValue === 'resolved' ? ' — minta konfirmasi penghuni' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="complaint-root-cause-category" className={field.label}>Kategori Penyebab</label>
                  <select
                    id="complaint-root-cause-category"
                    value={form.root_cause_category}
                    onChange={(e) => setForm({ ...form, root_cause_category: e.target.value })}
                    disabled={!canRecordResolution}
                    className={`${field.input} disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]`}
                  >
                    <option value="normal_wear">Usia / pemakaian wajar</option>
                    <option value="tenant_misuse">Kesalahan pemakaian penyewa</option>
                    <option value="quality_installation">Kualitas barang / pemasangan</option>
                    <option value="external">Faktor eksternal (listrik, cuaca)</option>
                    <option value="other">Lainnya</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="complaint-root-cause-note" className={field.label}>Catatan Penyebab</label>
                <textarea
                  id="complaint-root-cause-note"
                  rows={2}
                  required={canRecordResolution}
                  disabled={!canRecordResolution}
                  placeholder="Contoh: Kapasitor kipas sudah lemah karena usia pemakaian."
                  value={form.root_cause_note}
                  onChange={(e) => setForm({ ...form, root_cause_note: e.target.value })}
                  className={`${field.textarea} disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]`}
                />
              </div>

              <div>
                <label htmlFor="complaint-action-taken" className={field.label}>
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
                  className={`${field.textarea} disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]`}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="complaint-repair-cost" className={field.label}>Biaya perbaikan (Rp)</label>
                  <input
                    id="complaint-repair-cost"
                    type="number"
                    required={canRecordResolution}
                    min={0}
                    disabled={!canRecordResolution}
                    value={form.repair_cost}
                    onChange={(e) => setForm({ ...form, repair_cost: e.target.value })}
                    className={`${field.input} tabular-nums disabled:cursor-not-allowed disabled:bg-[#F6F4EF] disabled:text-[#68736B]`}
                  />
                  {form.status === 'resolved' && selected.status !== 'resolved' && selected.status !== 'confirmed' && (
                    <p className={field.hint}>Isi catatan dan tindakan perbaikan sebelum menyelesaikan tiket.</p>
                  )}
                </div>
                {(selected.comments || []).length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-[#112A1C]">Riwayat diskusi</h3>
                    <ul className="mt-2 space-y-2">
                      {(selected.comments || []).map((comment) => (
                        <li
                          key={comment.id}
                          className={`border-l-2 py-0.5 pl-3 text-sm text-[#112A1C] ${
                            comment.role === 'owner' ? 'border-[#14532D]' : 'border-[#CFC9BC]'
                          }`}
                        >
                          <span className="font-semibold">{comment.author}: </span>
                          <span>{comment.body}</span>
                          {comment.created_at && (
                            <span className="ml-2 text-xs text-[#7A867E]">
                              {formatDate(comment.created_at)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <label htmlFor="complaint-comment" className={field.label}>
                    Pesan untuk penghuni <span className="font-normal text-[#7A867E]">(opsional)</span>
                  </label>
                  <input
                    id="complaint-comment"
                    type="text"
                    placeholder="Tulis kabar atau catatan tambahan"
                    value={form.comment}
                    onChange={(e) => setForm({ ...form, comment: e.target.value })}
                    className={field.input}
                  />
                </div>
              </div>
            </div>
            <div className="sticky bottom-0 mt-auto flex justify-end gap-2.5 border-t border-[#ECE8DF] bg-[#FBFAF7] px-6 py-3.5">
              <button type="button" onClick={() => setSelected(null)} className={btn.secondary}>
                Tutup
              </button>
              <button type="submit" disabled={saving || !canSubmit} className={btn.primary}>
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
