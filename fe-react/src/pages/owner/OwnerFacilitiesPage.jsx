import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';

export default function OwnerFacilitiesPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [facilities, setFacilities] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [roomFacilities, setRoomFacilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [roomFilter, setRoomFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(null); // 'master' | 'editMaster' | 'baseline'
  const [masterForm, setMasterForm] = useState({ id: null, name: '', scope: 'room' });
  const [baselineForm, setBaselineForm] = useState({
    room_id: '',
    facility_id: '',
    condition_status: 'good',
    note: '',
    photo: null,
  });

  const fetchData = useCallback(async () => {
    try {
      const [facRes, roomsRes] = await Promise.all([
        api.get('/owner/facilities'),
        api.get('/owner/rooms'),
      ]);

      const facList = facRes.data?.data || facRes.data?.facilities || facRes.data || [];
      const roomList = roomsRes.data?.data || roomsRes.data?.rooms || roomsRes.data || [];

      const safeFac = Array.isArray(facList) ? facList : [];
      const safeRooms = Array.isArray(roomList) ? roomList : [];

      setFacilities(safeFac);
      setRooms(safeRooms);

      const roomScopedFac = safeFac.filter((f) => f.scope === 'room');
      setBaselineForm((prev) => ({
        ...prev,
        room_id: prev.room_id || safeRooms[0]?.id || '',
        facility_id: prev.facility_id || roomScopedFac[0]?.id || '',
      }));

      // Fetch room facilities per room from GET /owner/rooms/{room}/facilities
      const rfResponses = await Promise.allSettled(
        safeRooms.map((r) => api.get(`/owner/rooms/${r.id}/facilities`))
      );

      const mergedRf = [];
      rfResponses.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          const roomObj = safeRooms[idx];
          const items = res.value.data?.data || res.value.data?.room_facilities || res.value.data || [];
          (Array.isArray(items) ? items : []).forEach((item) => {
            mergedRf.push({
              ...item,
              room_id: item.room_id || roomObj.id,
              room_number: item.room?.number || roomObj.number,
              facility_name: item.facility?.name || item.facility_name || 'Fasilitas',
            });
          });
        }
      });

      setRoomFacilities(mergedRf);
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memuat data fasilitas.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchData);
  }, [fetchData]);

  const handleAddMaster = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/owner/facilities', {
        name: masterForm.name,
        scope: masterForm.scope,
      });
      setMasterForm({ id: null, name: '', scope: 'room' });
      await fetchData();
      setDrawerOpen(null);
      notify('Master fasilitas baru ditambahkan!');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal menambah master fasilitas.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateMaster = async (e) => {
    e.preventDefault();
    if (!masterForm.id) return;
    setSaving(true);
    try {
      await api.put(`/owner/facilities/${masterForm.id}`, {
        name: masterForm.name,
        scope: masterForm.scope,
      });
      setMasterForm({ id: null, name: '', scope: 'room' });
      await fetchData();
      setDrawerOpen(null);
      notify('Master fasilitas berhasil diperbarui!');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal mengubah master fasilitas.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBaseline = async (e) => {
    e.preventDefault();
    if (!baselineForm.room_id || !baselineForm.facility_id) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('facility_id', baselineForm.facility_id);
      fd.append('condition_status', baselineForm.condition_status);
      if (baselineForm.note) fd.append('note', baselineForm.note);
      if (baselineForm.photo) fd.append('photo', baselineForm.photo);

      await api.post(`/owner/rooms/${baselineForm.room_id}/facilities`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setBaselineForm((prev) => ({
        ...prev,
        condition_status: 'good',
        note: '',
        photo: null,
      }));
      await fetchData();
      setDrawerOpen(null);
      notify('Dokumentasi foto & kondisi awal berhasil direkam!');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal menyimpan kondisi awal fasilitas.');
    } finally {
      setSaving(false);
    }
  };

  const filteredLogs = roomFacilities.filter((rf) =>
    roomFilter === 'all' ? true : String(rf.room_number) === String(roomFilter)
  );

  const formatDate = (val) => {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return val;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-[26px] mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.1em] uppercase text-[#1B6B3A] mb-2">
            <span className="w-[18px] h-[2px] bg-[#F5A623] rounded-[2px]" />
            FACILITIES & BASELINE PHOTOS
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-[-0.025em]">
            Fasilitas & Dokumentasi Kondisi Awal
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-[620px]">
            Catat kondisi dan foto awal setiap fasilitas kamar sebagai bukti pembanding objektif bila terjadi keluhan kerusakan.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setMasterForm({ id: null, name: '', scope: 'room' });
              setDrawerOpen('master');
            }}
            className="px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4] cursor-pointer"
          >
            + Master Fasilitas
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen('baseline')}
            className="px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-[#14532D] text-white shadow-[0_4px_12px_rgba(20,83,45,0.18)] hover:bg-[#0B331C] cursor-pointer"
          >
            + Rekam Kondisi Awal
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#4B5850]">Memuat master fasilitas & kondisi kamar...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[22px]">
          {/* Master Fasilitas */}
          <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
            <div className="px-[26px] py-5 border-b border-[#E5E1D8]">
              <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
                Master Fasilitas (Kamar & Bersama)
              </h2>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                      Fasilitas
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                      Cakupan
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {facilities.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 px-[22px] text-center text-[13px] text-[#7A867E]">
                        Belum ada master fasilitas terdaftar.
                      </td>
                    </tr>
                  ) : (
                    facilities.map((f) => (
                      <tr key={f.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                        <td className="py-4 px-[22px] text-[13.5px] font-bold text-[#112A1C]">{f.name}</td>
                        <td className="py-4 px-[22px] text-[13.5px]">
                          {f.scope === 'room' ? (
                            <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                              Kamar
                            </span>
                          ) : (
                            <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                              Bersama
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-[22px] text-[13.5px]">
                          <button
                            type="button"
                            onClick={() => {
                              setMasterForm({ id: f.id, name: f.name, scope: f.scope });
                              setDrawerOpen('editMaster');
                            }}
                            className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                          >
                            Ubah
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Log Kondisi Awal per Kamar */}
          <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
            <div className="px-[26px] py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3">
              <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
                Log Kondisi Awal per Kamar
              </h2>
              <select
                value={roomFilter}
                onChange={(e) => setRoomFilter(e.target.value)}
                className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-4 py-2 text-[13px] text-[#112A1C] outline-none"
              >
                <option value="all">Semua Kamar ({rooms.length})</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.number}>
                    Kamar {r.number}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                      Unit & Item
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                      Kondisi
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                      Tanggal Rekam
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                      Foto
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 px-[22px] text-center text-[13px] text-[#7A867E]">
                        Belum ada catatan kondisi awal untuk filter kamar ini.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                        <td className="py-4 px-[22px] text-[13.5px]">
                          <span className="font-bold text-[#112A1C] block">
                            Kamar {item.room_number} · {item.facility_name}
                          </span>
                          <span className="text-[12px] text-[#7A867E] block mt-0.5">{item.note || '—'}</span>
                        </td>
                        <td className="py-4 px-[22px] text-[13.5px]">
                          {item.condition_status === 'good' && (
                            <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                              Baik
                            </span>
                          )}
                          {item.condition_status === 'fair' && (
                            <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                              Kurang baik
                            </span>
                          )}
                          {item.condition_status === 'damaged' && (
                            <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                              Rusak
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-[22px] text-[13.5px] font-['JetBrains_Mono',monospace]">
                          {formatDate(item.recorded_at || item.created_at)}
                        </td>
                        <td className="py-4 px-[22px] text-[13.5px]">
                          {item.photo_url || item.photo_path ? (
                            <a
                              href={item.photo_url || `/storage/${item.photo_path}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D]"
                            >
                              Lihat Foto
                            </a>
                          ) : (
                            <span className="text-[12px] text-[#7A867E]">Tanpa foto</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Master Fasilitas (Tambah / Edit) */}
      {(drawerOpen === 'master' || drawerOpen === 'editMaster') && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                {drawerOpen === 'editMaster' ? 'Ubah Master Fasilitas' : 'Tambah Master Fasilitas'}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form
              onSubmit={drawerOpen === 'editMaster' ? handleUpdateMaster : handleAddMaster}
              className="flex-1 flex flex-col"
            >
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Nama Fasilitas</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Water Heater"
                    value={masterForm.name}
                    onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Cakupan (Scope)</label>
                  <select
                    value={masterForm.scope}
                    onChange={(e) => setMasterForm({ ...masterForm, scope: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    <option value="room">Kamar (Inventaris di dalam unit kamar)</option>
                    <option value="shared">Bersama (Fasilitas umum seluruh penghuni)</option>
                  </select>
                </div>
              </div>
              <div className="px-[26px] py-[18px] border-t border-[#E5E1D8] bg-[#FDFCF9] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-[18px] py-2.5 rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-[18px] py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Fasilitas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Kondisi Awal */}
      {drawerOpen === 'baseline' && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Rekam Kondisi Awal Fasilitas Kamar
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveBaseline} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Unit Kamar</label>
                    <select
                      required
                      value={baselineForm.room_id}
                      onChange={(e) => setBaselineForm({ ...baselineForm, room_id: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    >
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          Kamar {r.number}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Fasilitas</label>
                    <select
                      required
                      value={baselineForm.facility_id}
                      onChange={(e) => setBaselineForm({ ...baselineForm, facility_id: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    >
                      {facilities
                        .filter((f) => f.scope === 'room')
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Kondisi Awal</label>
                  <select
                    value={baselineForm.condition_status}
                    onChange={(e) => setBaselineForm({ ...baselineForm, condition_status: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    <option value="good">Baik</option>
                    <option value="fair">Kurang baik</option>
                    <option value="damaged">Rusak</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Unggah Foto Pembanding</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setBaselineForm({ ...baselineForm, photo: e.target.files?.[0] || null })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Catatan Kondisi</label>
                  <textarea
                    rows={3}
                    placeholder="Deskripsikan kondisi fisik saat dicek..."
                    value={baselineForm.note}
                    onChange={(e) => setBaselineForm({ ...baselineForm, note: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
              </div>
              <div className="px-[26px] py-[18px] border-t border-[#E5E1D8] bg-[#FDFCF9] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-[18px] py-2.5 rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-[18px] py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Dokumentasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
