import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import ActionMenu from '../../components/owner/ActionMenu';
import { api } from '../../lib/api';
import Modal from '../../components/owner/Modal';
import { formatDate } from '../../lib/format';

export default function OwnerRoomsPage() {
  const outlet = useOutletContext() || {};
  const navigate = useNavigate();
  const notify = outlet.notify || ((m) => alert(m));

  const [roomTypes, setRoomTypes] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [occupancies, setOccupancies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [floorFilter, setFloorFilter] = useState('all');
  // drawerOpen: 'addRoom' | 'editRoom' | 'addType' | 'editType'
  const [drawerOpen, setDrawerOpen] = useState(null);

  const [newRoom, setNewRoom] = useState({
    number: '',
    floor: 1,
    room_type_id: '',
    status: 'vacant',
  });

  const [editRoomForm, setEditRoomForm] = useState({
    id: null,
    number: '',
    floor: 1,
    room_type_id: '',
    status: 'vacant',
  });

  const [typeForm, setTypeForm] = useState({
    id: null,
    name: '',
    description: '',
    p1: '',
    p6: '',
    p12: '',
  });

  const normalizeRoomTypes = (rawList) => {
    return (Array.isArray(rawList) ? rawList : []).map((rt) => {
      const pricesMap = { 1: 0, 6: 0, 12: 0 };
      if (Array.isArray(rt.prices)) {
        rt.prices.forEach((p) => {
          pricesMap[Number(p.period_months)] = Number(p.price) || 0;
        });
      } else if (rt.prices && typeof rt.prices === 'object') {
        pricesMap[1] = Number(rt.prices[1]) || 0;
        pricesMap[6] = Number(rt.prices[6]) || 0;
        pricesMap[12] = Number(rt.prices[12]) || 0;
      }
      return {
        ...rt,
        pricesMap,
      };
    });
  };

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
      const [rtRes, roomsRes, occRes] = await Promise.all([
        api.get('/owner/room-types'),
        api.get('/owner/rooms'),
        api.get('/owner/occupancies').catch(() => ({ data: [] })),
      ]);

      const rawTypes = rtRes.data?.data || rtRes.data?.room_types || rtRes.data || [];
      const normalizedTypes = normalizeRoomTypes(rawTypes);
      setRoomTypes(normalizedTypes);

      if (normalizedTypes.length > 0) {
        setNewRoom((prev) => ({
          ...prev,
          room_type_id: prev.room_type_id || normalizedTypes[0].id,
        }));
      }

      const rawRooms = roomsRes.data?.data || roomsRes.data?.rooms || roomsRes.data || [];
      setRooms(Array.isArray(rawRooms) ? rawRooms : []);

      // /owner/occupancies mengembalikan paginator: daftarnya di data.data.
      const rawOcc = occRes.data?.data?.data || occRes.data?.data || [];
      setOccupancies(Array.isArray(rawOcc) ? rawOcc : []);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal memuat data kamar & tipe kamar.'));
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    Promise.resolve().then(fetchData);
  }, [fetchData]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  // === CRUD TIPE KAMAR & HARGA (F-ROOM-01) ===
  const openAddTypeDrawer = () => {
    setTypeForm({
      id: null,
      name: '',
      description: '',
      p1: '',
      p6: '',
      p12: '',
    });
    setDrawerOpen('addType');
  };

  const openEditTypeDrawer = (rt) => {
    if (!rt) return;
    setTypeForm({
      id: rt.id,
      name: rt.name,
      description: rt.description || '',
      p1: rt.pricesMap[1] ?? '',
      p6: rt.pricesMap[6] ?? '',
      p12: rt.pricesMap[12] ?? '',
    });
    setDrawerOpen('editType');
  };

  const handleSaveRoomType = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name: typeForm.name.trim(),
      description: typeForm.description.trim() || null,
      prices: [
        { period_months: 1, price: Number(typeForm.p1) },
        { period_months: 6, price: Number(typeForm.p6) },
        { period_months: 12, price: Number(typeForm.p12) },
      ],
    };

    try {
      if (drawerOpen === 'editType' && typeForm.id) {
        await api.put(`/owner/room-types/${typeForm.id}`, payload);
        notify('Tipe kamar & tarif baru disimpan! Tagihan terbit tetap memakai harga lama.');
      } else {
        await api.post('/owner/room-types', payload);
        notify('Tipe kamar & skema harga baru berhasil ditambahkan!');
      }
      await fetchData();
      setDrawerOpen(null);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menyimpan tipe kamar & harga.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoomType = async (rt) => {
    const usedCount = rooms.filter((r) => Number(r.room_type_id) === Number(rt.id)).length;
    if (usedCount > 0) {
      notify(`Tipe kamar "${rt.name}" masih digunakan oleh ${usedCount} unit kamar dan tidak dapat dihapus.`);
      return;
    }
    if (!window.confirm(`Hapus tipe kamar "${rt.name}" beserta skema harganya?`)) return;

    setSaving(true);
    try {
      await api.delete(`/owner/room-types/${rt.id}`);
      await fetchData();
      notify(`Tipe kamar "${rt.name}" berhasil dihapus.`);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menghapus tipe kamar.'));
    } finally {
      setSaving(false);
    }
  };

  // === CRUD UNIT KAMAR (F-ROOM-02) ===
  const openAddRoomDrawer = () => {
    setNewRoom({
      number: '',
      floor: 1,
      room_type_id: roomTypes[0]?.id || '',
      status: 'vacant',
    });
    setDrawerOpen('addRoom');
  };

  const openEditRoomDrawer = (room) => {
    setEditRoomForm({
      id: room.id,
      number: room.number,
      floor: Number(room.floor) || 1,
      room_type_id: Number(room.room_type_id),
      status: room.status,
    });
    setDrawerOpen('editRoom');
  };

  const handleAddRoom = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/owner/rooms', {
        number: newRoom.number.trim(),
        floor: Number(newRoom.floor),
        room_type_id: Number(newRoom.room_type_id),
        status: newRoom.status,
      });
      await fetchData();
      setDrawerOpen(null);
      notify('Unit kamar baru berhasil ditambahkan ke denah!');
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menambahkan unit kamar.'));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateRoom = async (e) => {
    e.preventDefault();
    if (!editRoomForm.id) return;
    setSaving(true);
    try {
      const payload = {
        number: editRoomForm.number.trim(),
        floor: Number(editRoomForm.floor),
        room_type_id: Number(editRoomForm.room_type_id),
      };
      // Backend RoomManagementController hanya menerima status 'vacant' atau 'maintenance'
      if (editRoomForm.status === 'vacant' || editRoomForm.status === 'maintenance') {
        payload.status = editRoomForm.status;
      }

      await api.put(`/owner/rooms/${editRoomForm.id}`, payload);
      await fetchData();
      setDrawerOpen(null);
      notify(`Data Kamar ${editRoomForm.number} berhasil diperbarui.`);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal memperbarui data kamar.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoom = async (room) => {
    if (room.status === 'occupied' || room.status === 'reserved') {
      notify(`Kamar ${room.number} sedang terisi atau dipesan dan tidak dapat dihapus.`);
      return;
    }
    if (!window.confirm(`Hapus unit Kamar ${room.number}? Kamar yang sudah punya riwayat hunian tidak bisa dihapus.`)) {
      return;
    }

    setSaving(true);
    try {
      await api.delete(`/owner/rooms/${room.id}`);
      await fetchData();
      notify(`Unit Kamar ${room.number} berhasil dihapus.`);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menghapus unit kamar.'));
    } finally {
      setSaving(false);
    }
  };

  const handleMarkVacant = async (room) => {
    try {
      await api.put(`/owner/rooms/${room.id}`, {
        number: room.number,
        floor: Number(room.floor),
        room_type_id: Number(room.room_type_id),
        status: 'vacant',
      });
      await fetchData();
      notify(`Status Kamar ${room.number} diubah menjadi Kosong & siap huni.`);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal mengubah status kamar.'));
    }
  };

  const activeOccupancyByRoom = {};
  occupancies
    .filter((o) => o.status === 'active')
    .forEach((o) => {
      activeOccupancyByRoom[o.room_id] = o;
    });

  const roomTypeById = {};
  roomTypes.forEach((rt) => {
    roomTypeById[rt.id] = rt;
  });

  const availableFloors = Array.from(new Set(rooms.map((r) => Number(r.floor)))).sort((a, b) => a - b);

  const filteredRooms = rooms.filter((r) => {
    const matchStatus = statusFilter === 'all' ? true : r.status === statusFilter;
    const matchFloor = floorFilter === 'all' ? true : String(r.floor) === String(floorFilter);
    return matchStatus && matchFloor;
  });

  const countVacant = rooms.filter((r) => r.status === 'vacant').length;
  const countReserved = rooms.filter((r) => r.status === 'reserved').length;
  const countOccupied = rooms.filter((r) => r.status === 'occupied').length;
  const countMaint = rooms.filter((r) => r.status === 'maintenance').length;

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-tight">
            Kamar, Tipe Kamar & Tarif Periode
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-155">
            Kelola tipe kamar beserta skema harga 1, 6, dan 12 bulan serta pantau dan ubah ketersediaan {rooms.length} unit kamar.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={openAddTypeDrawer}
            className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4] transition-all cursor-pointer"
          >
            Tambah tipe
          </button>
          <button
            type="button"
            onClick={openAddRoomDrawer}
            className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white hover:bg-[#0B331C] transition-all cursor-pointer"
          >
            Tambah kamar
          </button>
        </div>
      </div>

      {/* Pricing Tier Cards (CRUD Tipe Kamar & Harga) */}
      {loading ? (
        <div className="py-12 text-center text-sm text-[#4B5850]">Memuat tipe kamar & tarif...</div>
      ) : roomTypes.length === 0 ? (
        <div className="bg-white border border-dashed border-[#D3CEC2] rounded-2xl p-8 mb-7 text-center">
          <p className="text-[14px] font-bold text-[#112A1C]">Belum ada tipe kamar yang dibuat.</p>
          <p className="text-[13px] text-[#7A867E] mt-1 mb-4">
            Tambahkan tipe kamar terlebih dahulu sebelum mendaftarkan unit kamar.
          </p>
          <button
            type="button"
            onClick={openAddTypeDrawer}
            className="px-4.5 py-2 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white cursor-pointer"
          >
            Tambah tipe kamar pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5.5 mb-7">
          {roomTypes.map((rt) => {
            const p1 = rt.pricesMap[1] || 0;
            const p6 = rt.pricesMap[6] || 0;
            const p12 = rt.pricesMap[12] || 0;
            const save6 = p1 > 0 && p6 > 0 ? Math.round((1 - p6 / (p1 * 6)) * 100) : 0;
            const save12 = p1 > 0 && p12 > 0 ? Math.round((1 - p12 / (p1 * 12)) * 100) : 0;
            const roomCount = rooms.filter((r) => Number(r.room_type_id) === Number(rt.id)).length;

            return (
              <div
                key={rt.id}
                className="bg-white border border-[#E5E1D8] rounded-2xl p-6 sm:px-6.5 flex flex-col justify-between"
              >
                <div className="flex justify-between items-start gap-3 mb-3.5">
                  <div>
                    <p className="text-[12.5px] text-[#6B766F] mb-0.5">{roomCount} kamar</p>
                    <h2 className="font-['Fraunces',Georgia,serif] text-[22px] font-bold text-[#112A1C]">
                      Kamar {rt.name}
                    </h2>
                    <p className="text-[13px] text-[#7A867E] mt-0.5">{rt.description || '—'}</p>
                  </div>
                  <ActionMenu
                    label={`Aksi untuk tipe ${rt.name}`}
                    items={[
                      { label: 'Ubah tipe & harga', onSelect: () => openEditTypeDrawer(rt) },
                      // Tipe yang masih dipakai kamar ditolak backend; disembunyikan agar tidak memancing error.
                      { label: 'Hapus tipe', danger: true, hidden: roomCount > 0, onSelect: () => handleDeleteRoomType(rt) },
                    ]}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#F8F6F1] p-3.5 rounded-[14px] border border-[#E5E1D8]">
                  <div>
                    <span className="text-[12px] text-[#7A867E] block">1 Bulan</span>
                    <strong className="tabular-nums text-[15.5px] text-[#112A1C]">
                      {formatRp(p1)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[12px] text-[#7A867E] block">
                      6 Bulan {save6 > 0 ? `(Hemat ${save6}%)` : ''}
                    </span>
                    <strong className="tabular-nums text-[15.5px] text-[#14532D]">
                      {formatRp(p6)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[12px] text-[#7A867E] block">
                      12 Bulan {save12 > 0 ? `(Hemat ${save12}%)` : ''}
                    </span>
                    <strong className="tabular-nums text-[15.5px] text-[#14532D]">
                      {formatRp(p12)}
                    </strong>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Architectural Floorplan Grid (CRUD Unit Kamar) */}
      <div className="bg-white border border-[#E5E1D8] rounded-2xl overflow-hidden">
        <div className="px-6.5 py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <div>
            <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
              Denah & Manajemen Unit Kamar
            </h2>
            <p className="text-[12.5px] text-[#7A867E] mt-0.5">
              Klik Ubah untuk mengganti nomor, lantai, tipe, atau status perbaikan unit kamar.
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            {availableFloors.length > 1 && (
              <select
                value={floorFilter}
                onChange={(e) => setFloorFilter(e.target.value)}
                className="bg-white border border-[#D9D4C7] rounded-lg px-3 h-10 text-[13px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
              >
                <option value="all">Semua Lantai</option>
                {availableFloors.map((fl) => (
                  <option key={fl} value={fl}>
                    Lantai {fl}
                  </option>
                ))}
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-white border border-[#D9D4C7] rounded-lg px-3 h-10 text-[13px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
            >
              <option value="all">Semua Status ({rooms.length} Unit)</option>
              <option value="vacant">Kosong ({countVacant} Unit)</option>
              <option value="reserved">Dipesan ({countReserved} Unit)</option>
              <option value="occupied">Terisi ({countOccupied} Unit)</option>
              <option value="maintenance">Perbaikan ({countMaint} Unit)</option>
            </select>
          </div>
        </div>

        <div className="p-6 sm:px-6.5">
          {filteredRooms.length === 0 ? (
            <div className="py-10 text-center text-[13.5px] text-[#7A867E]">
              Tidak ada unit kamar yang sesuai filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {filteredRooms.map((room) => {
                const rt = room.room_type || roomTypeById[room.room_type_id];
                const typeName = rt?.name || room.type_name || 'Standard';
                const monthlyPrice = roomTypeById[room.room_type_id]?.pricesMap?.[1] || rt?.pricesMap?.[1] || 0;
                const occ = activeOccupancyByRoom[room.id];
                const tenantName = occ?.user?.name || room.tenant_name || 'Penghuni Aktif';

                const primary =
                  room.status === 'occupied'
                    ? { label: 'Lihat penyewa', to: '/owner/penghuni' }
                    : room.status === 'reserved'
                    ? { label: 'Lihat reservasi', to: '/owner/penghuni' }
                    : room.status === 'vacant'
                    ? { label: 'Tempatkan penyewa', to: '/owner/penghuni' }
                    : { label: 'Tandai siap huni', onClick: () => handleMarkVacant(room) };
                const primaryCls =
                  room.status === 'occupied' || room.status === 'reserved'
                    ? 'bg-white text-[#112A1C] border border-[#D9D4C7] hover:bg-[#F6F4EE]'
                    : 'bg-[#14532D] text-white hover:bg-[#0F3F22]';

                return (
                  <div
                    key={room.id}
                    className="bg-white border border-[#E5E1D8] rounded-2xl p-5 hover:border-[#C9C3B5] transition-colors flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[12.5px] text-[#6B766F]">
                          Lantai {room.floor} · {typeName}
                        </p>
                        <h3 className="font-['Fraunces',Georgia,serif] text-[22px] font-semibold text-[#112A1C] leading-tight mt-0.5">
                          {room.number}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1.5 text-[12.5px] font-semibold ${
                          room.status === 'vacant'
                            ? 'text-[#14532D]'
                            : room.status === 'occupied'
                            ? 'text-[#8A5300]'
                            : room.status === 'reserved'
                            ? 'text-[#1D4ED8]'
                            : 'text-[#B42318]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-full ${
                            room.status === 'vacant' ? 'bg-[#14532D]' : room.status === 'occupied' ? 'bg-[#C27803]' : room.status === 'reserved' ? 'bg-[#2563EB]' : 'bg-[#B42318]'
                          }`}
                        />
                        {room.status === 'vacant' ? 'Kosong' : room.status === 'occupied' ? 'Terisi' : room.status === 'reserved' ? 'Dipesan' : 'Perbaikan'}
                      </span>
                    </div>

                    <div className="mt-3 mb-4 text-[13.5px] min-h-10">
                      {room.status === 'occupied' ? (
                        <>
                          <p className="text-[#112A1C]">{tenantName}</p>
                          {occ?.start_date && <p className="text-[12.5px] text-[#6B766F]">sejak {formatDate(occ.start_date)}</p>}
                        </>
                      ) : room.status === 'vacant' ? (
                        <p className="text-[#112A1C] tabular-nums">
                          {formatRp(monthlyPrice)}
                          <span className="text-[#6B766F]"> / bulan</span>
                        </p>
                      ) : room.status === 'reserved' ? (
                        <p className="text-[#1D4ED8]">Menunggu penempatan dari reservasi DP.</p>
                      ) : (
                        <p className="text-[#6B766F]">Tidak bisa ditempati sampai perbaikan selesai.</p>
                      )}
                    </div>

                    <div className="mt-auto flex items-center gap-1.5">
                      {primary.to ? (
                        <Link to={primary.to} className={`flex-1 h-9 grid place-items-center rounded-lg text-[13px] font-semibold ${primaryCls}`}>
                          {primary.label}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={primary.onClick}
                          className={`flex-1 h-9 rounded-lg text-[13px] font-semibold cursor-pointer ${primaryCls}`}
                        >
                          {primary.label}
                        </button>
                      )}
                      <ActionMenu
                        label={`Aksi untuk kamar ${room.number}`}
                        items={[
                          { label: 'Fasilitas kamar', onSelect: () => navigate(`/owner/fasilitas?room=${room.number}`) },
                          { label: 'Ubah kamar', onSelect: () => openEditRoomDrawer(room) },
                          { label: 'Hapus kamar', danger: true, hidden: room.status === 'occupied' || room.status === 'reserved', onSelect: () => handleDeleteRoom(room) },
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Drawer Tambah Unit Kamar */}
      {drawerOpen === 'addRoom' && (
        <Modal bare size="md" title="Tambah kamar" onClose={() => setDrawerOpen(null)} dismissible={false}>
            <form onSubmit={handleAddRoom} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Nomor Kamar</label>
                    <input
                      type="text"
                      required
                      maxLength={10}
                      placeholder="Contoh: 206"
                      value={newRoom.number}
                      onChange={(e) => setNewRoom({ ...newRoom, number: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Lantai</label>
                    <input
                      type="number"
                      min={0}
                      max={255}
                      required
                      value={newRoom.floor}
                      onChange={(e) => setNewRoom({ ...newRoom, floor: Number(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Tipe Kamar</label>
                  <select
                    required
                    value={newRoom.room_type_id}
                    onChange={(e) => setNewRoom({ ...newRoom, room_type_id: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        Kamar {rt.name} — {formatRp(rt.pricesMap[1])}/bulan
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Status Awal</label>
                  <select
                    value={newRoom.status}
                    onChange={(e) => setNewRoom({ ...newRoom, status: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  >
                    <option value="vacant">Kosong (Siap ditempati)</option>
                    <option value="maintenance">Perbaikan</option>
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
                  disabled={saving || roomTypes.length === 0}
                  className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Unit'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {/* Drawer Edit Unit Kamar */}
      {drawerOpen === 'editRoom' && (
        <Modal bare size="md" title={`Ubah kamar ${editRoomForm.number}`} onClose={() => setDrawerOpen(null)} dismissible={false}>
            <form onSubmit={handleUpdateRoom} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Nomor Kamar</label>
                    <input
                      type="text"
                      required
                      maxLength={10}
                      value={editRoomForm.number}
                      onChange={(e) => setEditRoomForm({ ...editRoomForm, number: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Lantai</label>
                    <input
                      type="number"
                      min={0}
                      max={255}
                      required
                      value={editRoomForm.floor}
                      onChange={(e) => setEditRoomForm({ ...editRoomForm, floor: Number(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Tipe Kamar</label>
                  <select
                    required
                    value={editRoomForm.room_type_id}
                    onChange={(e) => setEditRoomForm({ ...editRoomForm, room_type_id: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        Kamar {rt.name} — {formatRp(rt.pricesMap[1])}/bulan
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Status Unit</label>
                  {editRoomForm.status === 'occupied' ? (
                    <div className="px-3.5 py-2.5 rounded-xl border border-[#F5D08A] bg-[#FDF0D5] text-[12.5px] text-[#9A5B00]">
                      Kamar berstatus <strong>Terisi</strong>. Perubahan status menjadi Kosong dilakukan melalui menu Keluar (Check-out) atau Pindah Kamar di halaman Penyewa.
                    </div>
                  ) : editRoomForm.status === 'reserved' ? (
                    <div className="px-3.5 py-2.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-[12.5px] text-[#1D4ED8]">
                      Kamar sedang ditahan oleh reservasi DP. Kelola penempatan atau pembatalan melalui halaman Penyewa.
                    </div>
                  ) : (
                    <select
                      value={editRoomForm.status}
                      onChange={(e) => setEditRoomForm({ ...editRoomForm, status: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    >
                      <option value="vacant">Kosong (Siap ditempati)</option>
                      <option value="maintenance">Perbaikan</option>
                    </select>
                  )}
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
                  {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {/* Drawer Tambah / Edit Tipe Kamar & Harga */}
      {(drawerOpen === 'addType' || drawerOpen === 'editType') && (
        <Modal bare size="md" title={drawerOpen === 'editType' ? 'Ubah tipe kamar' : 'Tambah tipe kamar'} onClose={() => setDrawerOpen(null)} dismissible={false}>
            <form onSubmit={handleSaveRoomType} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Nama Tipe Kamar</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    placeholder="Contoh: VIP AC"
                    value={typeForm.name}
                    onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Deskripsi Spesifikasi</label>
                  <textarea
                    rows={2}
                    placeholder="Ukuran kamar dan kelengkapan utama..."
                    value={typeForm.description}
                    onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Harga Paket 1 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={typeForm.p1}
                    onChange={(e) => setTypeForm({ ...typeForm, p1: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 tabular-nums text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Harga Paket 6 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={typeForm.p6}
                    onChange={(e) => setTypeForm({ ...typeForm, p6: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 tabular-nums text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">Harga Paket 12 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={typeForm.p12}
                    onChange={(e) => setTypeForm({ ...typeForm, p12: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 tabular-nums text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <p className="text-[12px] text-[#7A867E]">
                  Sesuai aturan F-ROOM-01, perubahan tarif hanya berlaku untuk tagihan baru dan tidak mengubah tagihan yang sudah terbit.
                </p>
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
                  {saving ? 'Menyimpan...' : 'Simpan Tipe & Tarif'}
                </button>
              </div>
            </form>
        </Modal>
      )}
    </>
  );
}
