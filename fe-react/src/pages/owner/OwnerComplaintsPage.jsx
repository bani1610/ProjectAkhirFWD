import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, openFile } from '../../lib/api';

export default function OwnerComplaintsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [filter, setFilter] = useState('all');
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
    setForm({
      status: c.status === 'confirmed' || c.status === 'resolved' ? c.status : 'resolved',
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
      notify('Keluhan diperbarui beserta catatan akar masalah & biaya perbaikan!');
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

  const filtered = complaints.filter((c) => {
    if (filter === 'all') return true;
    if (filter === 'emergency') return c.urgency === 'emergency';
    return c.status === filter;
  });

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-widest uppercase text-[#1B6B3A] mb-2">
            <span className="w-4.5 h-0.5 bg-[#F5A623] rounded-xs" />
            COMPLAINTS & ROOT CAUSE LOG
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-tight">
            Keluhan Penghuni & Akar Masalah
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-155">
            Bandingkan foto kondisi awal dengan foto keluhan penyewa, lalu dokumentasikan penyebab dan biaya perbaikan.
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#E5E1D8] rounded-3xl shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
        <div className="px-6.5 py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
            Daftar Tiket Keluhan
          </h2>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-4 py-2 text-[13px] text-[#112A1C] outline-none"
          >
            <option value="all">Semua Tiket</option>
            <option value="emergency">Urgensi Darurat</option>
            <option value="submitted">Dikirim</option>
            <option value="accepted">Diterima</option>
            <option value="in_progress">Diproses</option>
            <option value="resolved">Selesai</option>
            <option value="confirmed">Dikonfirmasi</option>
          </select>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5.5 border-b border-[#E5E1D8] text-left">
                  Urgensi
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5.5 border-b border-[#E5E1D8] text-left">
                  Unit & Pelapor
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5.5 border-b border-[#E5E1D8] text-left">
                  Keluhan & Fasilitas
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5.5 border-b border-[#E5E1D8] text-left">
                  Status
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5.5 border-b border-[#E5E1D8] text-left">
                  Biaya
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5.5 border-b border-[#E5E1D8] text-left">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5.5 text-center text-[13.5px] text-[#4B5850]">
                    Memuat tiket keluhan...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5.5 text-center text-[13.5px] text-[#7A867E]">
                    Belum ada tiket keluhan yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isOpen = ['submitted', 'accepted', 'in_progress'].includes(c.status);
                  const roomNum = c.room?.number || c.room_number || '-';
                  const tenantName = c.user?.name || c.tenant_name || 'Penghuni';
                  const facName = c.facility?.name || c.facility_name;
                  const subText = c.action_taken
                    ? `Tindakan: ${c.action_taken}`
                    : `${categoryLabel[c.category] || c.category}${facName ? ` · ${facName}` : ''}`;

                  return (
                    <tr key={c.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                      <td className="py-4 px-5.5 text-[13.5px]">
                        {c.urgency === 'emergency' ? (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                            Darurat
                          </span>
                        ) : (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#F1EDE3] text-[#4B5850]">
                            Biasa
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        <span className="font-bold text-[#112A1C] block">Kamar {roomNum}</span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">{tenantName}</span>
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        <span className="font-bold text-[#112A1C] block">{c.title}</span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">{subText}</span>
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        {c.status === 'submitted' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#F1EDE3] text-[#4B5850]">
                            Dikirim
                          </span>
                        )}
                        {c.status === 'accepted' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                            Diterima
                          </span>
                        )}
                        {c.status === 'in_progress' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                            Diproses
                          </span>
                        )}
                        {c.status === 'resolved' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                            Selesai (Tunggu Konfirmasi)
                          </span>
                        )}
                        {c.status === 'confirmed' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                            Dikonfirmasi
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px] font-['JetBrains_Mono',monospace] font-bold text-[#112A1C]">
                        {c.repair_cost === null || c.repair_cost === undefined
                          ? '—'
                          : formatRp(c.repair_cost)}
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        <button
                          type="button"
                          onClick={() => openInspect(c)}
                          className={`px-3.25 py-1.5 rounded-full text-[12px] font-bold cursor-pointer ${
                            isOpen
                              ? 'bg-[#14532D] text-white'
                              : 'bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D]'
                          }`}
                        >
                          {isOpen ? 'Bandingkan Foto & Selesaikan' : 'Detail Log'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Drawer Side-by-Side Photo Comparison & Root Cause */}
      {selected && (
        <div className="fixed inset-0 z-200 bg-[#0B331C]/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-155 bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-6.5 py-5.5 border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Inspeksi & Penyelesaian Keluhan — Kamar {selected.room?.number || selected.room_number || '-'}
              </h3>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="w-8.5 h-8.5 rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveInspection} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl p-3.5 border border-[#E5E1D8] bg-[#FDFCF9]">
                    <div className="text-[11px] font-bold text-[#1B6B3A] mb-1">
                      KONDISI AWAL ({formatDate(baselineFacility?.recorded_at)})
                    </div>
                    <p className="text-[12.5px] text-[#4B5850]">
                      {baselineFacility?.note || 'Tidak ada catatan kondisi awal khusus untuk fasilitas ini.'}
                    </p>
                    {(baselineFacility?.photo_url || baselineFacility?.photo_path) && (
                      <button
 type="button"
 onClick={() => openFile(baselineFacility.photo_url).catch(() => notify('Gagal membuka foto.'))}
 className="inline-block mt-2 text-xs font-bold text-[#1B6B3A] underline cursor-pointer"
 >
                        Lihat Foto Awal →
                      </button>
                    )}
                  </div>
                  <div className="rounded-xl p-3.5 border border-[#FECACA] bg-[#FFF7F7]">
                    <div className="text-[11px] font-bold text-[#B91C1C] mb-1">
                      BUKTI KELUHAN ({formatDate(selected.created_at)})
                    </div>
                    <p className="text-[12.5px] text-[#4B5850]">{selected.description}</p>
                    {Array.isArray(selected.photos) && selected.photos.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {selected.photos.map((p, idx) => (
                          <button
                            key={p.id || idx}
                            type="button"
                            onClick={() => openFile(p.url).catch(() => notify('Gagal membuka foto.'))}
                            className="text-xs font-bold text-[#B91C1C] underline cursor-pointer"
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
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Status Penanganan</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    >
                      <option value="resolved">Selesai (Minta Konfirmasi Penyewa)</option>
                      <option value="in_progress">Diproses</option>
                      <option value="accepted">Diterima</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">
                      Kategori Penyebab (Root Cause)
                    </label>
                    <select
                      value={form.root_cause_category}
                      onChange={(e) => setForm({ ...form, root_cause_category: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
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
                  <label className="text-[12.5px] font-bold text-[#112A1C]">
                    Catatan Penyebab (Root Cause Note)
                  </label>
                  <textarea
                    rows={2}
                    required={form.status === 'resolved'}
                    placeholder="Contoh: Kapasitor kipas sudah lemah karena usia pemakaian."
                    value={form.root_cause_note}
                    onChange={(e) => setForm({ ...form, root_cause_note: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">
                    Tindakan Perbaikan yang Dilakukan
                  </label>
                  <textarea
                    rows={2}
                    required={form.status === 'resolved'}
                    placeholder="Contoh: Selang pembuangan AC dibersihkan & dites."
                    value={form.action_taken}
                    onChange={(e) => setForm({ ...form, action_taken: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">
                      Biaya Perbaikan (Rp, boleh 0)
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={form.repair_cost}
                      onChange={(e) => setForm({ ...form, repair_cost: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">
                      Komentar untuk Penyewa
                    </label>
                    <input
                      type="text"
                      placeholder="Pesan konfirmasi ke penyewa..."
                      value={form.comment}
                      onChange={(e) => setForm({ ...form, comment: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>
              </div>
              <div className="px-6.5 py-4.5 border-t border-[#E5E1D8] bg-[#FDFCF9] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan & Tandai Selesai'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
