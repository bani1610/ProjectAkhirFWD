import { Fragment, useState, useEffect, useCallback } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { api, openFile } from '../../lib/api';
import { panel } from '../../components/surface';
import { LoadingState } from '../../components/states';
import Modal from '../../components/owner/Modal';
import ActionMenu from '../../components/owner/ActionMenu';
import ConditionHistoryModal from '../../components/owner/ConditionHistoryModal';
import PhotoPicker from '../../components/owner/PhotoPicker';
import { btn } from '../../components/owner/modalStyles';
import { compressImage } from '../../lib/compressImage';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const filterField = `h-10 max-sm:min-h-11 rounded-md border border-[#7A867E] bg-white px-3 text-sm max-sm:text-base text-[#112A1C] ${focusRing}`;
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

  // null = belum dipilih; setelah daftar kamar dimuat diisi kamar pertama supaya tabel tidak memuat semua kamar sekaligus.
  const [roomFilter, setRoomFilter] = useState(() => searchParams.get('room') || null);
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'room' | 'shared'
  // drawerOpen: 'master' | 'editMaster' | 'baseline' | 'editBaseline'
  const [drawerOpen, setDrawerOpen] = useState(null);
  // Galat submit tampil di dalam dialog (role="alert"); toast hanya untuk pesan sukses.
  const [formError, setFormError] = useState('');
  const closeDrawer = () => {
    setFormError('');
    setDrawerOpen(null);
  };
  const [history, setHistory] = useState(null); // { title, url } drawer riwayat kondisi
  // Isi form saat dialog dibuka; Esc/klik latar hanya menutup selama isinya belum berubah.
  const [pristine, setPristine] = useState('');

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
    recorded_at: new Date().toLocaleDateString('en-CA'),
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
      setRoomFilter((current) => current ?? (safeRooms[0] ? String(safeRooms[0].number) : 'all'));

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
    setFormError('');
    try {
      await api.post('/owner/facilities', {
        name: masterForm.name.trim(),
        scope: masterForm.scope,
      });
      setMasterForm({ id: null, name: '', scope: 'room' });
      closeDrawer();
      notify(`Fasilitas "${masterForm.name.trim()}" ditambahkan.`);
      fetchData();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Fasilitas belum tersimpan. Periksa koneksi, lalu coba lagi.'));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateMaster = async (e) => {
    e.preventDefault();
    if (!masterForm.id) return;
    setSaving(true);
    setFormError('');
    try {
      await api.put(`/owner/facilities/${masterForm.id}`, {
        name: masterForm.name.trim(),
        scope: masterForm.scope,
      });
      setMasterForm({ id: null, name: '', scope: 'room' });
      closeDrawer();
      notify('Fasilitas diperbarui.');
      fetchData();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Perubahan fasilitas belum tersimpan. Periksa koneksi, lalu coba lagi.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMaster = async (facility) => {
    if (!window.confirm(`Hapus fasilitas "${facility.name}"?`)) return;
    setSaving(true);
    try {
      await api.delete(`/owner/facilities/${facility.id}`);
      notify(`Fasilitas "${facility.name}" dihapus.`);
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

    const form = {
      id: null,
      room_id: preselectedRoom?.id || rooms[0]?.id || '',
      room_number: preselectedRoom?.number || '',
      facility_id: roomScopedFac[0]?.id || '',
      facility_name: roomScopedFac[0]?.name || '',
      condition_status: 'good',
      photo: null,
      has_photo: false,
      note: '',
      recorded_at: new Date().toLocaleDateString('en-CA'),
    };
    setBaselineForm(form);
    setPristine(JSON.stringify(form));
    setDrawerOpen('baseline');
  };

  const openEditBaselineDrawer = (item) => {
    const dateVal = item.recorded_at
      ? String(item.recorded_at).slice(0, 10)
      : new Date().toLocaleDateString('en-CA');

    const form = {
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
    };
    setBaselineForm(form);
    setPristine(JSON.stringify(form));
    setDrawerOpen('editBaseline');
  };

  const handleSaveBaseline = async (e) => {
    e.preventDefault();
    if (!baselineForm.room_id || !baselineForm.facility_id) {
      setFormError('Pilih kamar dan fasilitas terlebih dahulu.');
      return;
    }
    setSaving(true);
    setFormError('');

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
          fd.append('photo', await compressImage(baselineForm.photo));
          await api.post(`/owner/rooms/${baselineForm.room_id}/facilities/${recordId}/photo`, fd);
        } catch (photoErr) {
          photoFailed = true;
          notify(getApiErrorMessage(photoErr, 'Data tersimpan, tetapi foto gagal diunggah. Buka lagi catatan ini untuk mengunggah ulang.'));
        }
      }

      closeDrawer();
      if (!photoFailed) {
        notify(isEdit ? 'Catatan kondisi awal diperbarui.' : 'Kondisi awal dicatat.');
      }

      fetchData();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Kondisi awal belum tersimpan. Periksa koneksi, lalu coba lagi.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBaseline = async (item) => {
    if (!window.confirm(`Hapus catatan "${item.facility_name}" dari kamar ${item.room_number}?`)) return;
    setSaving(true);
    try {
      await api.delete(`/owner/rooms/${item.room_id}/facilities/${item.id}`);
      notify(`Catatan ${item.facility_name} di kamar ${item.room_number} dihapus.`);
      fetchData();
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menghapus catatan fasilitas kamar.'));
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
      <header className="flex flex-wrap items-end justify-between gap-5 page-hero">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Fasilitas
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Kelola daftar fasilitas (kamar dan bersama) serta catat kondisi awal tiap fasilitas kamar sebagai pembanding saat ada keluhan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              const form = { id: null, name: '', scope: 'room' };
              setMasterForm(form);
              setPristine(JSON.stringify(form));
              setDrawerOpen('master');
            }}
            className={btn.secondary}
          >
            Tambah fasilitas
          </button>
          <button type="button" onClick={openAddBaselineDrawer} className={btn.primary}>
            Catat kondisi awal
          </button>
        </div>
      </header>

      {loading ? (
        <div className={`mt-8 ${panel} p-4 sm:p-5`}><LoadingState rows={4} label="Memuat fasilitas dan kondisi kamar…" /></div>
      ) : (
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)]">
          {/* Master fasilitas */}
          <section aria-labelledby="master-fasilitas" className="self-start">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="master-fasilitas" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                Daftar fasilitas ({facilities.length})
              </h2>
              <label htmlFor="filter-cakupan" className="sr-only">Filter letak fasilitas</label>
              <select
                id="filter-cakupan"
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value)}
                className={filterField}
              >
                <option value="all">Semua letak</option>
                <option value="room">Kamar</option>
                <option value="shared">Bersama</option>
              </select>
            </div>
            <div className={`mt-3 overflow-hidden ${panel}`}>
            <div className="relative w-full overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E5E1D8] bg-[#F8F6F1] text-[#5F6B63]">
                    <th scope="col" className="py-3 pl-4 pr-3 text-left font-medium sm:pl-5">Fasilitas</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">Letak</th>
                    <th scope="col" className="py-3 pl-3 pr-4 text-right font-medium sm:pr-5">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E1D8]">
                  {filteredMaster.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-8 text-center text-[#5F6B63]">
                        Belum ada fasilitas terdaftar.
                      </td>
                    </tr>
                  ) : (
                    filteredMaster.map((f) => (
                      <tr key={f.id} className="hover:bg-[#FBFAF7]">
                        <td className="py-3 pl-4 pr-3 font-semibold text-[#112A1C] sm:pl-5">{f.name}</td>
                        <td className="px-3 py-3">
                          <span className="inline-flex items-center gap-2 text-[#112A1C]">
                            <span
                              aria-hidden="true"
                              className={`size-2 rounded-full ${f.scope === 'room' ? 'bg-[#14532D]' : 'bg-[#C27803]'}`}
                            />
                            {f.scope === 'room' ? 'Kamar' : 'Bersama'}
                          </span>
                        </td>
                        <td className="py-2 pl-2 pr-4 text-right sm:pr-5">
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
                                  const form = { id: f.id, name: f.name, scope: f.scope };
                                  setMasterForm(form);
                                  setPristine(JSON.stringify(form));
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
          </section>

          {/* Inventaris dan kondisi awal per kamar */}
          <section aria-labelledby="inventaris-kamar">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="inventaris-kamar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
                  Kondisi awal fasilitas per kamar
                </h2>
                <p className="mt-0.5 text-xs text-[#5F6B63]">
                  {filteredLogs.length} catatan kondisi awal
                </p>
              </div>
              <label htmlFor="filter-kamar-fasilitas" className="sr-only">Filter kamar</label>
              <select
                id="filter-kamar-fasilitas"
                value={roomFilter ?? 'all'}
                onChange={(e) => setRoomFilter(e.target.value)}
                className={filterField}
              >
                <option value="all">Semua kamar ({rooms.length})</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.number}>
                    Kamar {r.number}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-2 text-xs text-[#5F6B63] sm:hidden">Geser tabel ke samping untuk melihat kolom lain.</p>
            <div className={`mt-2 overflow-hidden sm:mt-3 ${panel}`}>
            <div
              role="region"
              aria-labelledby="inventaris-kamar"
              tabIndex={0}
              className={`relative w-full overflow-x-auto ${focusRing}`}
            >
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E5E1D8] bg-[#F8F6F1] text-[#5F6B63]">
                    <th scope="col" className="py-3 pl-4 pr-3 text-left font-medium sm:pl-5">Fasilitas</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">Kondisi</th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">Dicatat</th>
                    <th scope="col" className="py-3 pl-3 pr-4 text-right font-medium sm:pr-5">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-8 text-center text-[#5F6B63]">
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
                              <th
                                colSpan={4}
                                scope="colgroup"
                                className={`${headingFont} border-b border-[#E5E1D8] px-4 pb-2 text-left sm:px-5 text-base font-bold text-[#112A1C] ${
                                  i === 0 ? 'pt-3' : 'pt-7'
                                }`}
                              >
                                Kamar {item.room_number}
                              </th>
                            </tr>
                          )}
                          <tr onClick={openHistory} className="cursor-pointer border-b border-[#ECE8DF] last:border-b-0 hover:bg-[#FBFAF7]">
                            <td className="py-3 pl-4 pr-3 sm:pl-5">
                              <span className="block font-semibold text-[#112A1C]">{item.facility_name}</span>
                              {item.note && item.note !== 'Kondisi awal saat pendataan.' && (
                                <span className="mt-0.5 block text-xs text-[#5F6B63]">{item.note}</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span className="inline-flex items-center gap-2">
                                <span aria-hidden="true" className={`size-2 rounded-full ${CONDITION_DOT[item.condition_status] || 'bg-[#C9C3B5]'}`} />
                                {CONDITION_LABEL[item.condition_status] || item.condition_status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-xs text-[#5F6B63]">
                              {formatDate(item.recorded_at || item.created_at)}
                              {item.photo_url && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openFile(item.photo_url).catch(() => notify('Gagal membuka foto.'));
                                  }}
                                  className={`ml-2 cursor-pointer font-semibold text-[#14532D] hover:underline ${focusRing}`}
                                >
                                  Foto
                                </button>
                              )}
                            </td>
                            <td className="py-2 pl-2 pr-4 text-right sm:pr-5" onClick={(e) => e.stopPropagation()}>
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
          </section>
        </div>
      )}

      {/* Drawer Master Fasilitas (Tambah / Edit) */}
      {(drawerOpen === 'master' || drawerOpen === 'editMaster') && (
        <Modal bare size="md" title={drawerOpen === 'editMaster' ? 'Ubah fasilitas' : 'Tambah fasilitas'} onClose={() => closeDrawer()} dismissible={JSON.stringify(masterForm) === pristine} error={formError}>
            <form
              onSubmit={drawerOpen === 'editMaster' ? handleUpdateMaster : handleAddMaster}
              className="flex-1 flex flex-col"
            >
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="facilities-f1" className="text-[13px] font-semibold text-[#112A1C]">Nama fasilitas</label>
                  <input id="facilities-f1"
                    type="text"
                    required
                    maxLength={100}
                    placeholder="Contoh: Pemanas air"
                    value={masterForm.name}
                    onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="facilities-f2" className="text-[13px] font-semibold text-[#112A1C]">Letak fasilitas</label>
                  <select id="facilities-f2"
                    value={masterForm.scope}
                    onChange={(e) => setMasterForm({ ...masterForm, scope: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  >
                    <option value="room">Kamar (ada di dalam kamar)</option>
                    <option value="shared">Bersama (dipakai semua penyewa)</option>
                  </select>
                </div>
              </div>
              <div className="sticky bottom-0 mt-auto px-6.5 py-4 border-t border-[#E5E1D8] bg-[#FBFAF7] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => closeDrawer()}
                  className={btn.secondary}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={btn.primary}
                >
                  {saving ? 'Menyimpan…' : 'Simpan fasilitas'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {/* Drawer Kondisi Awal (Tambah / Edit) */}
      {(drawerOpen === 'baseline' || drawerOpen === 'editBaseline') && (
        <Modal bare size="md" title={<>{drawerOpen === 'editBaseline'
                  ? `Ubah kondisi awal · ${baselineForm.facility_name}, kamar ${baselineForm.room_number}`
                  : 'Catat kondisi awal'}</>} onClose={() => closeDrawer()} dismissible={JSON.stringify(baselineForm) === pristine && !baselineForm.photo} error={formError}>
            <form onSubmit={handleSaveBaseline} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                {drawerOpen === 'baseline' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="facilities-f3" className="text-[13px] font-semibold text-[#112A1C]">Kamar</label>
                      <select id="facilities-f3"
                        required
                        value={baselineForm.room_id}
                        onChange={(e) => setBaselineForm({ ...baselineForm, room_id: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                      >
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Kamar {r.number}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="facilities-f4" className="text-[13px] font-semibold text-[#112A1C]">Fasilitas kamar</label>
                      <select id="facilities-f4"
                        required
                        value={baselineForm.facility_id}
                        onChange={(e) => setBaselineForm({ ...baselineForm, facility_id: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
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
                    Lokasi: <strong>Kamar {baselineForm.room_number}</strong> · Fasilitas:{' '}
                    <strong>{baselineForm.facility_name}</strong>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="facilities-f5" className="text-[13px] font-semibold text-[#112A1C]">Kondisi awal</label>
                    <select id="facilities-f5"
                      value={baselineForm.condition_status}
                      onChange={(e) => setBaselineForm({ ...baselineForm, condition_status: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                    >
                      <option value="good">Baik</option>
                      <option value="fair">Kurang baik</option>
                      <option value="damaged">Rusak</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="facilities-f6" className="text-[13px] font-semibold text-[#112A1C]">Tanggal dicatat</label>
                    <input id="facilities-f6"
                      type="date"
                      value={baselineForm.recorded_at}
                      onChange={(e) => setBaselineForm({ ...baselineForm, recorded_at: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                    />
                  </div>
                </div>

                <PhotoPicker
                  label="Foto kondisi awal (opsional)"
                  file={baselineForm.photo}
                  hasPhoto={baselineForm.has_photo}
                  onChange={(file) => setBaselineForm({ ...baselineForm, photo: file })}
                  onError={notify}
                />

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="facilities-f7" className="text-[13px] font-semibold text-[#112A1C]">Catatan kondisi</label>
                  <textarea id="facilities-f7"
                    rows={3}
                    placeholder="Kondisi fisik saat dicek, misalnya: ada goresan di pintu"
                    value={baselineForm.note}
                    onChange={(e) => setBaselineForm({ ...baselineForm, note: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  />
                </div>
              </div>
              <div className="sticky bottom-0 mt-auto px-6.5 py-4 border-t border-[#E5E1D8] bg-[#FBFAF7] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => closeDrawer()}
                  className={btn.secondary}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={btn.primary}
                >
                  {saving ? 'Menyimpan…' : 'Simpan kondisi awal'}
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
