import { Fragment, useState, useEffect, useCallback } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { api, openFile } from '../../lib/api';
import Modal from '../../components/owner/Modal';
import ActionMenu from '../../components/owner/ActionMenu';
import ConditionHistoryModal from '../../components/owner/ConditionHistoryModal';
import PhotoPicker from '../../components/owner/PhotoPicker';

const CONDITION_LABEL = { good: 'Baik', fair: 'Kurang baik', damaged: 'Rusak' };
const CONDITION_DOT = { good: 'bg-[#14532D]', fair: 'bg-[#C27803]', damaged: 'bg-[#B42318]' };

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
  const [history, setHistory] = useState(null); // { title, url } drawer riwayat kondisi

  const [masterForm, setMasterForm] = useState({ id: null, name: '', scope: 'room' });
  const [baselineForm, setBaselineForm] = useState({
    id: null,
    room_id: '',
    room_number: '',
    facility_id: '',
    facility_name: '',
    condition_status: 'good',
    photo: null, // File yang dipilih untuk diunggah
    has_photo: false,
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
  // Catatan Backend: data teks lewat JSON (facility_id, condition_status, note, recorded_at).
  // Foto diunggah terpisah sebagai file ke POST /owner/rooms/{room}/facilities/{id}/photo (field: photo).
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
      photo: null,
      has_photo: false,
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
      photo: null,
      has_photo: Boolean(item.photo_url || item.photo_path),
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
        note: baselineForm.note.trim() || null,
        recorded_at: baselineForm.recorded_at || null,
      };

      let recordId = baselineForm.id;
      const isEdit = drawerOpen === 'editBaseline' && baselineForm.id;

      if (isEdit) {
        await api.put(
          `/owner/rooms/${baselineForm.room_id}/facilities/${baselineForm.id}`,
          payload
        );
      } else {
        const res = await api.post(`/owner/rooms/${baselineForm.room_id}/facilities`, {
          facility_id: Number(baselineForm.facility_id),
          ...payload,
        });
        recordId = res.data?.data?.id;
      }

      // Data teks sudah tersimpan. Foto (kalau ada) diunggah sebagai file terpisah.
      let photoFailed = false;
      if (baselineForm.photo && recordId) {
        try {
          const fd = new FormData();
          fd.append('photo', baselineForm.photo);
          await api.post(`/owner/rooms/${baselineForm.room_id}/facilities/${recordId}/photo`, fd);
        } catch (photoErr) {
          photoFailed = true;
          notify(getApiErrorMessage(photoErr, 'Data tersimpan, tetapi foto gagal diunggah. Buka lagi catatan ini untuk mengunggah ulang.'));
        }
      }

      setDrawerOpen(null);
      if (!photoFailed) {
        notify(isEdit ? 'Catatan kondisi fasilitas kamar berhasil diperbarui!' : 'Kondisi awal fasilitas kamar berhasil direkam!');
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
  )
    // Diurutkan per kamar supaya baris judul kelompok kamar muncul sekali.
    .sort((a, b) => String(a.room_number).localeCompare(String(b.room_number), 'id', { numeric: true }));

  const formatDate = (val) => {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return val;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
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
            className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4] cursor-pointer"
          >
            Tambah fasilitas
          </button>
          <button
            type="button"
            onClick={openAddBaselineDrawer}
            className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white hover:bg-[#0B331C] cursor-pointer"
          >
            Catat kondisi awal
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#4B5850]">Memuat master fasilitas & kondisi kamar...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1.25fr] gap-5.5">
          {/* Master Fasilitas (CRUD) */}
          <div className="bg-white border border-[#E5E1D8] rounded-2xl overflow-hidden self-start">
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
            <div className="relative w-full overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5 border-b border-[#E5E1D8] text-left">
                      Fasilitas
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5 border-b border-[#E5E1D8] text-left">
                      Cakupan
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5 border-b border-[#E5E1D8] text-right">
                      <span className="sr-only">Aksi</span>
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
                        <td className="py-2 pl-2 pr-3 text-right">
                          <ActionMenu
                            label={`Aksi untuk ${f.name}`}
                            items={[
                              {
                                label: 'Riwayat kondisi',
                                hidden: f.scope !== 'shared',
                                onSelect: () =>
                                  setHistory({
                                    title: f.name,
                                    subtitle: 'Fasilitas bersama',
                                    url: `/owner/shared-facilities/${f.id}/condition-histories`,
                                  }),
                              },
                              {
                                label: 'Ubah',
                                onSelect: () => {
                                  setMasterForm({ id: f.id, name: f.name, scope: f.scope });
                                  setDrawerOpen('editMaster');
                                },
                              },
                              { label: 'Hapus', danger: true, onSelect: () => handleDeleteMaster(f) },
                            ]}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Log Kondisi Awal per Kamar (CRUD) */}
          <div className="bg-white border border-[#E5E1D8] rounded-2xl overflow-hidden">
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
                className="bg-white border border-[#D9D4C7] rounded-lg px-3 h-10 text-[13px] text-[#112A1C] outline-none"
              >
                <option value="all">Semua Kamar ({rooms.length})</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.number}>
                    Kamar {r.number}
                  </option>
                ))}
              </select>
            </div>
            <div className="relative w-full overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5 border-b border-[#E5E1D8] text-left">
                      Fasilitas
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5 border-b border-[#E5E1D8] text-left">
                      Kondisi
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5 border-b border-[#E5E1D8] text-left">
                      Dicatat
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5 border-b border-[#E5E1D8] text-right">
                      <span className="sr-only">Aksi</span>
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
                    filteredLogs.map((item, i) => {
                      const openHistory = () =>
                        setHistory({
                          title: item.facility_name,
                          subtitle: `Kamar ${item.room_number}`,
                          url: `/owner/rooms/${item.room_id}/facilities/${item.facility_id}/condition-histories`,
                        });
                      const newRoom = i === 0 || filteredLogs[i - 1].room_number !== item.room_number;
                      return (
                        <Fragment key={item.id}>
                          {newRoom && (
                            <tr>
                              <th colSpan={4} scope="colgroup" className="text-left bg-[#F6F4EE] px-5 py-2 text-[13px] font-semibold text-[#112A1C] border-b border-[#E5E1D8]">
                                Kamar {item.room_number}
                              </th>
                            </tr>
                          )}
                          <tr onClick={openHistory} className="hover:bg-[#FBFAF7] border-b border-[#ECE8DF] last:border-b-0 cursor-pointer">
                            <td className="py-3 px-5 text-[13.5px]">
                              <span className="text-[#112A1C] block">{item.facility_name}</span>
                              {item.note && item.note !== 'Kondisi awal saat pendataan.' && (
                                <span className="text-[12.5px] text-[#6B766F] block mt-0.5">{item.note}</span>
                              )}
                            </td>
                            <td className="py-3 px-5 text-[13.5px] whitespace-nowrap">
                              <span className="inline-flex items-center gap-2">
                                <span aria-hidden="true" className={`w-2 h-2 rounded-full ${CONDITION_DOT[item.condition_status] || 'bg-[#C9C3B5]'}`} />
                                {CONDITION_LABEL[item.condition_status] || item.condition_status}
                              </span>
                            </td>
                            <td className="py-3 px-5 text-[13px] text-[#6B766F] whitespace-nowrap">
                              {formatDate(item.recorded_at || item.created_at)}
                              {item.photo_url && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openFile(item.photo_url).catch(() => notify('Gagal membuka foto.'));
                                  }}
                                  className="ml-2 font-semibold text-[#14532D] hover:underline cursor-pointer"
                                >
                                  Foto
                                </button>
                              )}
                            </td>
                            <td className="py-2 pl-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                              <ActionMenu
                                label={`Aksi untuk ${item.facility_name} kamar ${item.room_number}`}
                                items={[
                                  { label: 'Riwayat kondisi', onSelect: openHistory },
                                  { label: 'Ubah kondisi awal', onSelect: () => openEditBaselineDrawer(item) },
                                  { label: 'Hapus', danger: true, onSelect: () => handleDeleteBaseline(item) },
                                ]}
                              />
                            </td>
                          </tr>
                        </Fragment>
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
        <Modal bare size="md" title={drawerOpen === 'editMaster' ? 'Ubah fasilitas' : 'Tambah fasilitas'} onClose={() => setDrawerOpen(null)} dismissible={false}>
            <form
              onSubmit={drawerOpen === 'editMaster' ? handleUpdateMaster : handleAddMaster}
              className="flex-1 flex flex-col"
            >
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Nama Fasilitas</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    placeholder="Contoh: Water Heater"
                    value={masterForm.name}
                    onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Cakupan (Scope)</label>
                  <select
                    value={masterForm.scope}
                    onChange={(e) => setMasterForm({ ...masterForm, scope: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  >
                    <option value="room">Kamar (Inventaris di dalam unit kamar)</option>
                    <option value="shared">Bersama (Fasilitas umum seluruh penghuni)</option>
                  </select>
                </div>
              </div>
              <div className="sticky bottom-0 mt-auto px-6.5 py-4 border-t border-[#E5E1D8] bg-[#FBFAF7] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Fasilitas'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {/* Drawer Kondisi Awal (Tambah / Edit) */}
      {(drawerOpen === 'baseline' || drawerOpen === 'editBaseline') && (
        <Modal bare size="md" title={<>{drawerOpen === 'editBaseline'
                  ? `Ubah kondisi awal · ${baselineForm.facility_name}, kamar ${baselineForm.room_number}`
                  : 'Catat kondisi awal'}</>} onClose={() => setDrawerOpen(null)} dismissible={false}>
            <form onSubmit={handleSaveBaseline} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                {drawerOpen === 'baseline' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[13px] font-semibold text-[#112A1C]">Unit Kamar</label>
                      <select
                        required
                        value={baselineForm.room_id}
                        onChange={(e) => setBaselineForm({ ...baselineForm, room_id: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                      >
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Kamar {r.number}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[13px] font-semibold text-[#112A1C]">Fasilitas (Cakupan Kamar)</label>
                      <select
                        required
                        value={baselineForm.facility_id}
                        onChange={(e) => setBaselineForm({ ...baselineForm, facility_id: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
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
                    <label className="text-[13px] font-semibold text-[#112A1C]">Kondisi Awal</label>
                    <select
                      value={baselineForm.condition_status}
                      onChange={(e) => setBaselineForm({ ...baselineForm, condition_status: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    >
                      <option value="good">Baik</option>
                      <option value="fair">Kurang baik</option>
                      <option value="damaged">Rusak</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Tanggal Rekam</label>
                    <input
                      type="date"
                      value={baselineForm.recorded_at}
                      onChange={(e) => setBaselineForm({ ...baselineForm, recorded_at: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>

                <PhotoPicker
                  label="Foto Kondisi Awal (Opsional)"
                  file={baselineForm.photo}
                  hasPhoto={baselineForm.has_photo}
                  onChange={(file) => setBaselineForm({ ...baselineForm, photo: file })}
                  onError={notify}
                />

                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Catatan Kondisi</label>
                  <textarea
                    rows={3}
                    placeholder="Deskripsikan kondisi fisik saat dicek..."
                    value={baselineForm.note}
                    onChange={(e) => setBaselineForm({ ...baselineForm, note: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  />
                </div>
              </div>
              <div className="sticky bottom-0 mt-auto px-6.5 py-4 border-t border-[#E5E1D8] bg-[#FBFAF7] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(null)}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Dokumentasi'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {history && (
        <ConditionHistoryModal
          title={history.title}
          subtitle={history.subtitle}
          url={history.url}
          notify={notify}
          onClose={() => setHistory(null)}
          // Kondisi terkini fasilitas kamar ikut berubah, jadi tabel dimuat ulang.
          onSaved={fetchData}
        />
      )}
    </>
  );
}
