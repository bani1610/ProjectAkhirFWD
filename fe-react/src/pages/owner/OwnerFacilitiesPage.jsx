import { useState, useEffect, useCallback } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';

export default function OwnerFacilitiesPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));
  const [searchParams] = useSearchParams();

  const [facilities, setFacilities] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [roomFacilities, setRoomFacilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [roomFilter, setRoomFilter] = useState(() => searchParams.get('room') || 'all');
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'room' | 'shared'
  // drawerOpen: 'master' | 'editMaster' | 'baseline' | 'editBaseline'
  const [drawerOpen, setDrawerOpen] = useState(null);

  const [masterForm, setMasterForm] = useState({ id: null, name: '', scope: 'room' });
  const [baselineForm, setBaselineForm] = useState({
    id: null,
    room_id: '',
    room_number: '',
    facility_id: '',
    facility_name: '',
    condition_status: 'good',
    photo_path: '',
    note: '',
    recorded_at: new Date().toISOString().slice(0, 10),
  });

  const getApiErrorMessage = (err, fallback) => {
    const data = err?.response?.data;
    if (data?.errors && typeof data.errors === 'object') {
      const firstErr = Object.values(data.errors).flat()[0];
      if (firstErr) return firstErr;
    }
    return data?.message || fallback;
  };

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

      // Ambil pencatatan fasilitas per kamar dari GET /owner/rooms/{room}/facilities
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
      notify(getApiErrorMessage(err, 'Gagal memuat data fasilitas.'));
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    Promise.resolve().then(fetchData);
  }, [fetchData]);

  // === CRUD MASTER FASILITAS (F-ROOM-03) ===
  const handleAddMaster = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/owner/facilities', {
        name: masterForm.name.trim(),
        scope: masterForm.scope,
      });
      setMasterForm({ id: null, name: '', scope: 'room' });
      setDrawerOpen(null);
      notify('Master fasilitas baru ditambahkan!');
      fetchData();
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menambah master fasilitas.'));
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
        name: masterForm.name.trim(),
        scope: masterForm.scope,
      });
      setMasterForm({ id: null, name: '', scope: 'room' });
      setDrawerOpen(null);
      notify('Master fasilitas berhasil diperbarui!');
      fetchData();
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal mengubah master fasilitas.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMaster = async (facility) => {
    if (!window.confirm(`Hapus master fasilitas "${facility.name}"?`)) return;
    setSaving(true);
    try {
      await api.delete(`/owner/facilities/${facility.id}`);
      notify(`Master fasilitas "${facility.name}" berhasil dihapus.`);
      fetchData();
    } catch (err) {
      notify(getApiErrorMessage(err, 'Fasilitas tidak dapat dihapus karena masih digunakan pada kamar.'));
    } finally {
      setSaving(false);
    }
  };

  // === CRUD KONDISI AWAL FASILITAS KAMAR (F-ROOM-04) ===
  // Catatan Backend: RoomFacilityManagementController menerima JSON (facility_id, condition_status, photo_path, note, recorded_at)
  const openAddBaselineDrawer = () => {
    const roomScopedFac = facilities.filter((f) => f.scope === 'room');
    const preselectedRoom =
      roomFilter !== 'all'
        ? rooms.find((r) => String(r.number) === String(roomFilter))
        : rooms[0];

    setBaselineForm({
      id: null,
      room_id: preselectedRoom?.id || rooms[0]?.id || '',
      room_number: preselectedRoom?.number || '',
      facility_id: roomScopedFac[0]?.id || '',
      facility_name: roomScopedFac[0]?.name || '',
      condition_status: 'good',
      photo_path: '',
      note: '',
      recorded_at: new Date().toISOString().slice(0, 10),
    });
    setDrawerOpen('baseline');
  };

  const openEditBaselineDrawer = (item) => {
    const dateVal = item.recorded_at
      ? String(item.recorded_at).slice(0, 10)
      : new Date().toISOString().slice(0, 10);

    setBaselineForm({
      id: item.id,
      room_id: item.room_id,
      room_number: item.room_number,
      facility_id: item.facility_id,
      facility_name: item.facility_name,
      condition_status: item.condition_status || 'good',
      photo_path: item.photo_path || '',
      note: item.note || '',
      recorded_at: dateVal,
    });
    setDrawerOpen('editBaseline');
  };

  const handleSaveBaseline = async (e) => {
    e.preventDefault();
    if (!baselineForm.room_id || !baselineForm.facility_id) {
      notify('Pilih unit kamar dan fasilitas terlebih dahulu.');
      return;
    }
    setSaving(true);

    try {
      const payload = {
        condition_status: baselineForm.condition_status,
        photo_path: baselineForm.photo_path.trim() || null,
        note: baselineForm.note.trim() || null,
        recorded_at: baselineForm.recorded_at || null,
      };

      if (drawerOpen === 'editBaseline' && baselineForm.id) {
        await api.put(
          `/owner/rooms/${baselineForm.room_id}/facilities/${baselineForm.id}`,
          payload
        );
        setDrawerOpen(null);
        notify('Catatan kondisi fasilitas kamar berhasil diperbarui!');
      } else {
        await api.post(`/owner/rooms/${baselineForm.room_id}/facilities`, {
          facility_id: Number(baselineForm.facility_id),
          ...payload,
        });
        setDrawerOpen(null);
        notify('Kondisi awal fasilitas kamar berhasil direkam!');
      }

      fetchData();
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menyimpan kondisi awal fasilitas.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBaseline = async (item) => {
    if (!window.confirm(`Hapus pencatatan "${item.facility_name}" dari Kamar ${item.room_number}?`)) return;
    setSaving(true);
    try {
      await api.delete(`/owner/rooms/${item.room_id}/facilities/${item.id}`);
      notify(`Pencatatan ${item.facility_name} di Kamar ${item.room_number} dihapus.`);
      fetchData();
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menghapus pencatatan fasilitas kamar.'));
    } finally {
      setSaving(false);
    }
  };

  const filteredMaster = facilities.filter((f) =>
    scopeFilter === 'all' ? true : f.scope === scopeFilter
  );

  const filteredLogs = roomFacilities.filter((rf) =>
    roomFilter === 'all' ? true : String(rf.room_number) === String(roomFilter)
  );

  const formatDate = (val) => {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return val;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const resolvePhotoHref = (path) => {
    if (!path) return null;
    if (/^https?:\/\//i.test(path)) return path;
    if (path.startsWith('/')) return path;
    return `/storage/${path}`;
  };

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-widest uppercase text-[#1B6B3A] mb-2">
            <span className="w-4.5 h-0.5 bg-[#F5A623] rounded-xs" />
            FACILITIES & BASELINE RECORDS (F-ROOM-03 · F-ROOM-04)
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-tight">
            Fasilitas & Dokumentasi Kondisi Awal
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-155">
            Kelola master fasilitas (Kamar & Bersama) serta catat kondisi awal tiap inventaris kamar sebagai pembanding saat ada keluhan.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setMasterForm({ id: null, name: '', scope: 'room' });
              setDrawerOpen('master');
            }}
            className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4] cursor-pointer"
          >
            + Master Fasilitas
          </button>
          <button
            type="button"
            onClick={openAddBaselineDrawer}
            className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white shadow-[0_4px_12px_rgba(20,83,45,0.18)] hover:bg-[#0B331C] cursor-pointer"
          >
            + Rekam Kondisi Awal
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#4B5850]">Memuat master fasilitas & kondisi kamar...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1.25fr] gap-5.5">
          {/* Master Fasilitas (CRUD) */}
          <div className="bg-white border border-[#E5E1D8] rounded-3xl shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden self-start">
            <div className="px-6.5 py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3">
              <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
                Master Fasilitas ({facilities.length})
              </h2>
              <select
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value)}
                className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-3.5 py-1.5 text-[12.5px] text-[#112A1C] outline-none"
              >
                <option value="all">Semua Cakupan</option>
                <option value="room">Kamar</option>
                <option value="shared">Bersama</option>
              </select>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5 border-b border-[#E5E1D8] text-left">
                      Fasilitas
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5 border-b border-[#E5E1D8] text-left">
                      Cakupan
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5 border-b border-[#E5E1D8] text-right">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMaster.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 px-5 text-center text-[13px] text-[#7A867E]">
                        Belum ada master fasilitas terdaftar.
                      </td>
                    </tr>
                  ) : (
                    filteredMaster.map((f) => (
                      <tr key={f.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                        <td className="py-3.5 px-5 text-[13.5px] font-bold text-[#112A1C]">{f.name}</td>
                        <td className="py-3.5 px-5 text-[13.5px]">
                          {f.scope === 'room' ? (
                            <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                              Kamar
                            </span>
                          ) : (
                            <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                              Bersama
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-[13.5px] text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setMasterForm({ id: f.id, name: f.name, scope: f.scope });
                                setDrawerOpen('editMaster');
                              }}
                              className="px-3 py-1 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMaster(f)}
                              disabled={saving}
                              className="px-3 py-1 rounded-full text-[12px] font-bold bg-white text-[#B91C1C] border border-[#FCA5A5] hover:bg-[#FEE2E2] cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Log Kondisi Awal per Kamar (CRUD) */}
          <div className="bg-white border border-[#E5E1D8] rounded-3xl shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
            <div className="px-6.5 py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
                  Inventaris & Kondisi Awal per Kamar
                </h2>
                <p className="text-[12px] text-[#7A867E] mt-0.5">
                  Menampilkan {filteredLogs.length} pencatatan fasilitas kamar
                </p>
              </div>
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
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5 border-b border-[#E5E1D8] text-left">
                      Unit & Item
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5 border-b border-[#E5E1D8] text-left">
                      Kondisi
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5 border-b border-[#E5E1D8] text-left">
                      Tanggal & Foto
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-3.25 px-5 border-b border-[#E5E1D8] text-right">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 px-5 text-center text-[13px] text-[#7A867E]">
                        Belum ada catatan kondisi awal untuk filter kamar ini.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((item) => {
                      const photoHref = resolvePhotoHref(item.photo_url || item.photo_path);
                      return (
                        <tr key={item.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                          <td className="py-4 px-5 text-[13.5px]">
                            <span className="font-bold text-[#112A1C] block">
                              Kamar {item.room_number} · {item.facility_name}
                            </span>
                            <span className="text-[12px] text-[#7A867E] block mt-0.5">{item.note || '—'}</span>
                          </td>
                          <td className="py-4 px-5 text-[13.5px] whitespace-nowrap">
                            {item.condition_status === 'good' && (
                              <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                                Baik
                              </span>
                            )}
                            {item.condition_status === 'fair' && (
                              <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                                Kurang baik
                              </span>
                            )}
                            {item.condition_status === 'damaged' && (
                              <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                                Rusak
                              </span>
                            )}
                          </td>
                          <td className="py-4 px-5 text-[12.5px]">
                            <span className="font-['JetBrains_Mono',monospace] text-[#112A1C] block">
                              {formatDate(item.recorded_at || item.created_at)}
                            </span>
                            {photoHref ? (
                              <a
                                href={photoHref}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-block mt-1 text-[11.5px] font-bold text-[#1B6B3A] underline"
                              >
                                Lihat Foto Pembanding →
                              </a>
                            ) : (
                              <span className="text-[11.5px] text-[#7A867E]">Tanpa foto</span>
                            )}
                          </td>
                          <td className="py-4 px-5 text-[13.5px] text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditBaselineDrawer(item)}
                                className="px-3 py-1 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                              >
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteBaseline(item)}
                                disabled={saving}
                                className="px-3 py-1 rounded-full text-[12px] font-bold bg-white text-[#B91C1C] border border-[#FCA5A5] hover:bg-[#FEE2E2] cursor-pointer"
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Master Fasilitas (Tambah / Edit) */}
      {(drawerOpen === 'master' || drawerOpen === 'editMaster') && (
        <div className="fixed inset-0 z-200 bg-[#0B331C]/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-135 bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-6.5 py-5.5 border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                {drawerOpen === 'editMaster' ? 'Ubah Master Fasilitas' : 'Tambah Master Fasilitas'}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-8.5 h-8.5 rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form
              onSubmit={drawerOpen === 'editMaster' ? handleUpdateMaster : handleAddMaster}
              className="flex-1 flex flex-col"
            >
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Nama Fasilitas</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    placeholder="Contoh: Water Heater"
                    value={masterForm.name}
                    onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Cakupan (Scope)</label>
                  <select
                    value={masterForm.scope}
                    onChange={(e) => setMasterForm({ ...masterForm, scope: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    <option value="room">Kamar (Inventaris di dalam unit kamar)</option>
                    <option value="shared">Bersama (Fasilitas umum seluruh penghuni)</option>
                  </select>
                </div>
              </div>
              <div className="px-6.5 py-4.5 border-t border-[#E5E1D8] bg-[#FDFCF9] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Fasilitas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Kondisi Awal (Tambah / Edit) */}
      {(drawerOpen === 'baseline' || drawerOpen === 'editBaseline') && (
        <div className="fixed inset-0 z-200 bg-[#0B331C]/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-135 bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-6.5 py-5.5 border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                {drawerOpen === 'editBaseline'
                  ? `Ubah Kondisi — Kamar ${baselineForm.room_number} (${baselineForm.facility_name})`
                  : 'Rekam Kondisi Awal Fasilitas Kamar'}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-8.5 h-8.5 rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveBaseline} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                {drawerOpen === 'baseline' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[12.5px] font-bold text-[#112A1C]">Unit Kamar</label>
                      <select
                        required
                        value={baselineForm.room_id}
                        onChange={(e) => setBaselineForm({ ...baselineForm, room_id: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                      >
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Kamar {r.number}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[12.5px] font-bold text-[#112A1C]">Fasilitas (Cakupan Kamar)</label>
                      <select
                        required
                        value={baselineForm.facility_id}
                        onChange={(e) => setBaselineForm({ ...baselineForm, facility_id: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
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
                ) : (
                  <div className="px-4 py-3 rounded-xl bg-[#F8F6F1] border border-[#E5E1D8] text-[13px] text-[#112A1C]">
                    Unit: <strong>Kamar {baselineForm.room_number}</strong> · Fasilitas:{' '}
                    <strong>{baselineForm.facility_name}</strong>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Kondisi Awal</label>
                    <select
                      value={baselineForm.condition_status}
                      onChange={(e) => setBaselineForm({ ...baselineForm, condition_status: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    >
                      <option value="good">Baik</option>
                      <option value="fair">Kurang baik</option>
                      <option value="damaged">Rusak</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Tanggal Rekam</label>
                    <input
                      type="date"
                      value={baselineForm.recorded_at}
                      onChange={(e) => setBaselineForm({ ...baselineForm, recorded_at: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">
                    Path / URL Foto Kondisi Awal (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={255}
                    placeholder="Contoh: facilities/kamar-101-ac.jpg atau https://..."
                    value={baselineForm.photo_path}
                    onChange={(e) => setBaselineForm({ ...baselineForm, photo_path: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[12.5px] text-[#112A1C]"
                  />
                  <span className="text-[11.5px] text-[#7A867E]">
                    Sesuai kontrak API backend (<code>photo_path</code> berupa teks path/URL gambar).
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Catatan Kondisi</label>
                  <textarea
                    rows={3}
                    placeholder="Deskripsikan kondisi fisik saat dicek..."
                    value={baselineForm.note}
                    onChange={(e) => setBaselineForm({ ...baselineForm, note: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
              </div>
              <div className="px-6.5 py-4.5 border-t border-[#E5E1D8] bg-[#FDFCF9] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4.5 py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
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
