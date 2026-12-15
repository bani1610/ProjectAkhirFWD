import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import ActionMenu from '../../components/owner/ActionMenu';
import { api } from '../../lib/api';
import { panel, panelList, panelRow, panelBody } from '../../components/surface';
import { LoadingState } from '../../components/states';
import Modal from '../../components/owner/Modal';
import { formatDate } from '../../lib/format';
import { btn } from '../../components/owner/modalStyles';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const filterField = `h-10 max-sm:min-h-11 rounded-md border border-[#7A867E] bg-white px-3 text-sm max-sm:text-base text-[#112A1C] ${focusRing}`;

// Status kamar: titik warna + label. Warna sama dengan denah di dashboard (hijau = terisi, kuning = dipesan).
const ROOM_STATUS = {
  vacant: { label: 'Kosong', dot: 'bg-[#7A867E]', text: 'text-[#4B5850]' },
  occupied: { label: 'Terisi', dot: 'bg-[#14532D]', text: 'text-[#14532D]' },
  reserved: { label: 'Dipesan', dot: 'bg-[#C27803]', text: 'text-[#8A5300]' },
  maintenance: { label: 'Perbaikan', dot: 'bg-[#B42318]', text: 'text-[#B42318]' },
};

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
  // Galat submit tampil di dalam dialog (role="alert"); toast hanya untuk pesan sukses.
  const [formError, setFormError] = useState('');
  const closeDrawer = () => {
    setFormError('');
    setDrawerOpen(null);
  };
  // Isi form saat dialog dibuka; Esc/klik latar hanya menutup selama isinya belum berubah.
  const [pristine, setPristine] = useState('');

  const [newRoom, setNewRoom] = useState({
    number: '',
    floor: 1,
    room_type_id: '',
    status: 'vacant',
  });

  const [roomFormError, setRoomFormError] = useState('');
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
      notify(getApiErrorMessage(err, 'Gagal memuat data kamar dan tipe kamar.'));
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
    const form = { id: null, name: '', description: '', p1: '', p6: '', p12: '' };
    setTypeForm(form);
    setPristine(JSON.stringify(form));
    setDrawerOpen('addType');
  };

  const openEditTypeDrawer = (rt) => {
    if (!rt) return;
    const form = {
      id: rt.id,
      name: rt.name,
      description: rt.description || '',
      p1: rt.pricesMap[1] ?? '',
      p6: rt.pricesMap[6] ?? '',
      p12: rt.pricesMap[12] ?? '',
    };
    setTypeForm(form);
    setPristine(JSON.stringify(form));
    setDrawerOpen('editType');
  };

  const handleSaveRoomType = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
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
        notify('Tipe kamar dan tarif disimpan. Tagihan yang sudah terbit tetap memakai tarif lama.');
      } else {
        await api.post('/owner/room-types', payload);
        notify('Tipe kamar dan tarifnya ditambahkan.');
      }
      await fetchData();
      closeDrawer();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Tipe kamar belum tersimpan. Periksa koneksi, lalu coba lagi.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoomType = async (rt) => {
    const usedCount = rooms.filter((r) => Number(r.room_type_id) === Number(rt.id)).length;
    if (usedCount > 0) {
      notify(`Tipe kamar "${rt.name}" masih dipakai ${usedCount} kamar dan tidak dapat dihapus.`);
      return;
    }
    if (!window.confirm(`Hapus tipe kamar "${rt.name}" beserta tarifnya?`)) return;

    setSaving(true);
    try {
      await api.delete(`/owner/room-types/${rt.id}`);
      await fetchData();
      notify(`Tipe kamar "${rt.name}" dihapus.`);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menghapus tipe kamar.'));
    } finally {
      setSaving(false);
    }
  };

  // === CRUD UNIT KAMAR (F-ROOM-02) ===
  const openAddRoomDrawer = () => {
    setRoomFormError('');
    const form = {
      number: '',
      floor: 1,
      room_type_id: roomTypes[0]?.id || '',
      status: 'vacant',
    };
    setNewRoom(form);
    setPristine(JSON.stringify(form));
    setDrawerOpen('addRoom');
  };

  const openEditRoomDrawer = (room) => {
    const form = {
      id: room.id,
      number: room.number,
      floor: Number(room.floor) || 1,
      room_type_id: Number(room.room_type_id),
      status: room.status,
    };
    setEditRoomForm(form);
    setPristine(JSON.stringify(form));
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
      closeDrawer();
      setRoomFormError('');
      notify(`Kamar ${newRoom.number.trim()} ditambahkan.`);
    } catch (err) {
      const message =
        err?.response?.data?.errors?.number?.[0] || getApiErrorMessage(err, 'Gagal menambahkan kamar.');
      setRoomFormError(message);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateRoom = async (e) => {
    e.preventDefault();
    if (!editRoomForm.id) return;
    setSaving(true);
    setFormError('');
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
      closeDrawer();
      notify(`Data kamar ${editRoomForm.number} diperbarui.`);
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Perubahan kamar belum tersimpan. Periksa koneksi, lalu coba lagi.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoom = async (room) => {
    if (room.status === 'occupied' || room.status === 'reserved') {
      notify(`Kamar ${room.number} sedang terisi atau dipesan dan tidak dapat dihapus.`);
      return;
    }
    if (!window.confirm(`Hapus kamar ${room.number}? Kamar yang sudah punya riwayat hunian tidak bisa dihapus.`)) {
      return;
    }

    setSaving(true);
    try {
      await api.delete(`/owner/rooms/${room.id}`);
      await fetchData();
      notify(`Kamar ${room.number} dihapus.`);
    } catch (err) {
      notify(getApiErrorMessage(err, 'Gagal menghapus kamar.'));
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
      notify(`Kamar ${room.number} kini kosong dan siap huni.`);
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
      <header className="flex flex-wrap items-end justify-between gap-5 page-hero">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Kamar dan tarif
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Kelola tipe kamar beserta tarif 1, 6, dan 12 bulan, lalu pantau dan ubah ketersediaan {rooms.length} kamar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={openAddTypeDrawer} className={btn.secondary}>
            Tambah tipe
          </button>
          <button type="button" onClick={openAddRoomDrawer} className={btn.primary}>
            Tambah kamar
          </button>
        </div>
      </header>

      {/* Tipe kamar dan tarif per periode */}
      <section aria-labelledby="tipe-kamar" className="mt-8">
        <h2 id="tipe-kamar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Tipe kamar dan tarif</h2>
        {loading ? (
          <div className={`mt-3 ${panel} ${panelBody}`}><LoadingState rows={3} label="Memuat tipe kamar dan tarif…" /></div>
        ) : roomTypes.length === 0 ? (
          <div className={`mt-3 ${panel} ${panelBody}`}>
            <p className="text-sm font-semibold text-[#112A1C]">Belum ada tipe kamar yang dibuat.</p>
            <p className="mb-4 mt-1 text-sm text-[#5F6B63]">
              Tambahkan tipe kamar terlebih dahulu sebelum mendaftarkan kamar.
            </p>
            <button type="button" onClick={openAddTypeDrawer} className={btn.primary}>
              Tambah tipe kamar pertama
            </button>
          </div>
        ) : (
          <ul className={`mt-3 ${panel} ${panelList}`}>
            {roomTypes.map((rt) => {
              const p1 = rt.pricesMap[1] || 0;
              const p6 = rt.pricesMap[6] || 0;
              const p12 = rt.pricesMap[12] || 0;
              const save6 = p1 > 0 && p6 > 0 ? Math.round((1 - p6 / (p1 * 6)) * 100) : 0;
              const save12 = p1 > 0 && p12 > 0 ? Math.round((1 - p12 / (p1 * 12)) * 100) : 0;
              const roomCount = rooms.filter((r) => Number(r.room_type_id) === Number(rt.id)).length;

              return (
                <li
                  key={rt.id}
                  className={`relative grid gap-x-8 gap-y-3 ${panelRow} md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto] md:items-center`}
                >
                  <div className="max-md:pr-10">
                    <h3 className={`${headingFont} text-lg font-bold text-[#112A1C]`}>Kamar {rt.name}</h3>
                    <p className="text-sm text-[#4B5850]">
                      {roomCount} kamar{rt.description ? `. ${rt.description}` : ''}
                    </p>
                  </div>
                  {/* Di HP tarif jadi baris label–harga agar angka panjang tidak keluar kartu. */}
                  <dl className="grid gap-3 text-sm max-sm:gap-0 max-sm:divide-y max-sm:divide-[#EEEAE2] sm:grid-cols-3">
                    <div className="max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 max-sm:py-2">
                      <dt className="text-[#5F6B63]">1 bulan</dt>
                      <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-[#112A1C]">{formatRp(p1)}</dd>
                    </div>
                    <div className="max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 max-sm:py-2">
                      <dt className="text-[#5F6B63]">6 bulan {save6 > 0 ? `(hemat ${save6}%)` : ''}</dt>
                      <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-[#14532D]">{formatRp(p6)}</dd>
                    </div>
                    <div className="max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3 max-sm:py-2">
                      <dt className="text-[#5F6B63]">12 bulan {save12 > 0 ? `(hemat ${save12}%)` : ''}</dt>
                      <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-[#14532D]">{formatRp(p12)}</dd>
                    </div>
                  </dl>
                  <div className="max-md:absolute max-md:right-2 max-md:top-2">
                  <ActionMenu
                    label={`Aksi untuk tipe ${rt.name}`}
                    items={[
                      { label: 'Ubah tipe dan tarif', onSelect: () => openEditTypeDrawer(rt) },
                      // Tipe yang masih dipakai kamar ditolak backend; disembunyikan agar tidak memancing error.
                      { label: 'Hapus tipe', danger: true, hidden: roomCount > 0, onSelect: () => handleDeleteRoomType(rt) },
                    ]}
                  />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Unit kamar */}
      <section aria-labelledby="unit-kamar" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="unit-kamar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Daftar kamar
            </h2>
            <p className="mt-1 text-sm text-[#5F6B63]">
              Ubah nomor, lantai, tipe, atau status perbaikan lewat menu aksi di tiap kamar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {availableFloors.length > 1 && (
              <>
                <label htmlFor="filter-lantai" className="sr-only">Filter lantai</label>
                <select
                  id="filter-lantai"
                  value={floorFilter}
                  onChange={(e) => setFloorFilter(e.target.value)}
                  className={filterField}
                >
                  <option value="all">Semua lantai</option>
                  {availableFloors.map((fl) => (
                    <option key={fl} value={fl}>
                      Lantai {fl}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label htmlFor="filter-status-kamar" className="sr-only">Filter status kamar</label>
            <select
              id="filter-status-kamar"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={filterField}
            >
              <option value="all">Semua status ({rooms.length} kamar)</option>
              <option value="vacant">Kosong ({countVacant})</option>
              <option value="reserved">Dipesan ({countReserved})</option>
              <option value="occupied">Terisi ({countOccupied})</option>
              <option value="maintenance">Perbaikan ({countMaint})</option>
            </select>
          </div>
        </div>

        {filteredRooms.length === 0 ? (
          <div className={`mt-3 ${panel} py-10 text-center text-sm text-[#5F6B63]`}>Tidak ada kamar yang sesuai filter.</div>
        ) : (
          <ul className={`mt-3 ${panel} ${panelList}`}>
            {filteredRooms.map((room) => {
              const rt = room.room_type || roomTypeById[room.room_type_id];
              const typeName = rt?.name || room.type_name || 'Standar';
              const monthlyPrice = roomTypeById[room.room_type_id]?.pricesMap?.[1] || rt?.pricesMap?.[1] || 0;
              const occ = activeOccupancyByRoom[room.id];
              const tenantName = occ?.user?.name || room.tenant_name || 'Penyewa';
              const status = ROOM_STATUS[room.status] ?? ROOM_STATUS.maintenance;

              const primary =
                room.status === 'occupied'
                  ? { label: 'Lihat penyewa', to: '/owner/penghuni' }
                  : room.status === 'reserved'
                  ? { label: 'Lihat reservasi', to: '/owner/penghuni' }
                  : room.status === 'vacant'
                  ? { label: 'Tempatkan penyewa', to: '/owner/penghuni' }
                  : { label: 'Tandai siap huni', onClick: () => handleMarkVacant(room) };
              const primaryCls = room.status === 'occupied' || room.status === 'reserved' ? btn.secondary : btn.primary;

              return (
                <li
                  key={room.id}
                  className={`grid gap-x-6 gap-y-2 ${panelRow} sm:grid-cols-[5rem_minmax(0,1fr)_auto] sm:items-center`}
                >
                  <div>
                    <h3 className={`${headingFont} text-2xl font-semibold leading-tight text-[#112A1C]`}>{room.number}</h3>
                    <p className="text-xs text-[#5F6B63]">
                      Lantai {room.floor}, {typeName}
                    </p>
                  </div>
                  <div className="text-sm">
                    <p className={`inline-flex items-center gap-2 font-semibold ${status.text}`}>
                      <span aria-hidden="true" className={`size-2 rounded-full ${status.dot}`} />
                      {status.label}
                    </p>
                    {room.status === 'occupied' ? (
                      <p className="mt-0.5 text-[#4B5850]">
                        {tenantName}
                        {occ?.start_date && <span className="text-[#5F6B63]">, sejak {formatDate(occ.start_date)}</span>}
                      </p>
                    ) : room.status === 'vacant' ? (
                      <p className="mt-0.5 tabular-nums text-[#4B5850]">
                        {formatRp(monthlyPrice)}
                        <span className="text-[#5F6B63]"> / bulan</span>
                      </p>
                    ) : room.status === 'reserved' ? (
                      <p className="mt-0.5 text-[#8A5300]">Menunggu penempatan dari reservasi DP.</p>
                    ) : (
                      <p className="mt-0.5 text-[#5F6B63]">Tidak bisa ditempati sampai perbaikan selesai.</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {primary.to ? (
                      <Link to={primary.to} className={primaryCls}>
                        {primary.label}
                      </Link>
                    ) : (
                      <button type="button" onClick={primary.onClick} className={primaryCls}>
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
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Drawer Tambah Unit Kamar */}
      {drawerOpen === 'addRoom' && (
        <Modal bare size="md" title="Tambah kamar" onClose={() => closeDrawer()} dismissible={JSON.stringify(newRoom) === pristine}>
            <form onSubmit={handleAddRoom} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rooms-f1" className="text-[13px] font-semibold text-[#112A1C]">Nomor kamar</label>
                    <input id="rooms-f1"
                      type="text"
                      required
                      maxLength={10}
                      placeholder="Contoh: 206"
                      value={newRoom.number}
                      onChange={(e) => {
                        setNewRoom({ ...newRoom, number: e.target.value });
                        if (roomFormError) setRoomFormError('');
                      }}
                      aria-invalid={Boolean(roomFormError)}
                      className={`w-full px-3 py-2.5 rounded-md border bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C] ${
                        roomFormError ? 'border-[#B42318]' : 'border-[#7A867E]'
                      }`}
                    />
                    {roomFormError && (
                      <p role="alert" className="text-xs font-semibold text-[#B42318]">
                        {roomFormError}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rooms-f2" className="text-[13px] font-semibold text-[#112A1C]">Lantai</label>
                    <input id="rooms-f2"
                      type="number"
                      min={0}
                      max={255}
                      required
                      value={newRoom.floor}
                      onChange={(e) => setNewRoom({ ...newRoom, floor: Number(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f3" className="text-[13px] font-semibold text-[#112A1C]">Tipe kamar</label>
                  <select id="rooms-f3"
                    required
                    value={newRoom.room_type_id}
                    onChange={(e) => setNewRoom({ ...newRoom, room_type_id: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        Kamar {rt.name} — {formatRp(rt.pricesMap[1])}/bulan
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f4" className="text-[13px] font-semibold text-[#112A1C]">Status awal</label>
                  <select id="rooms-f4"
                    value={newRoom.status}
                    onChange={(e) => setNewRoom({ ...newRoom, status: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  >
                    <option value="vacant">Kosong (siap ditempati)</option>
                    <option value="maintenance">Perbaikan</option>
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
                  disabled={saving || roomTypes.length === 0}
                  className={btn.primary}
                >
                  {saving ? 'Menyimpan…' : 'Simpan kamar'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {/* Drawer Edit Unit Kamar */}
      {drawerOpen === 'editRoom' && (
        <Modal bare size="md" title={`Ubah kamar ${editRoomForm.number}`} onClose={() => closeDrawer()} dismissible={JSON.stringify(editRoomForm) === pristine} error={formError}>
            <form onSubmit={handleUpdateRoom} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rooms-f5" className="text-[13px] font-semibold text-[#112A1C]">Nomor kamar</label>
                    <input id="rooms-f5"
                      type="text"
                      required
                      maxLength={10}
                      value={editRoomForm.number}
                      onChange={(e) => setEditRoomForm({ ...editRoomForm, number: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rooms-f6" className="text-[13px] font-semibold text-[#112A1C]">Lantai</label>
                    <input id="rooms-f6"
                      type="number"
                      min={0}
                      max={255}
                      required
                      value={editRoomForm.floor}
                      onChange={(e) => setEditRoomForm({ ...editRoomForm, floor: Number(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f7" className="text-[13px] font-semibold text-[#112A1C]">Tipe kamar</label>
                  <select id="rooms-f7"
                    required
                    value={editRoomForm.room_type_id}
                    onChange={(e) => setEditRoomForm({ ...editRoomForm, room_type_id: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        Kamar {rt.name} — {formatRp(rt.pricesMap[1])}/bulan
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-status" className="text-[13px] font-semibold text-[#112A1C]">Status kamar</label>
                  {editRoomForm.status === 'occupied' ? (
                    <div className="px-3.5 py-2.5 rounded-xl border border-[#F5D08A] bg-[#FDF0D5] text-[12.5px] text-[#8A5300]">
                      Kamar berstatus <strong>Terisi</strong>. Untuk mengosongkannya, pakai menu Akhiri sewa atau Pindah kamar di halaman Penyewa.
                    </div>
                  ) : editRoomForm.status === 'reserved' ? (
                    <div className="px-3.5 py-2.5 rounded-xl border border-[#F5D08A] bg-[#FDF0D5] text-[12.5px] text-[#8A5300]">
                      Kamar sedang ditahan oleh reservasi DP. Kelola penempatan atau pembatalan melalui halaman Penyewa.
                    </div>
                  ) : (
                    <select
                      id="rooms-status"
                      value={editRoomForm.status}
                      onChange={(e) => setEditRoomForm({ ...editRoomForm, status: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                    >
                      <option value="vacant">Kosong (siap ditempati)</option>
                      <option value="maintenance">Perbaikan</option>
                    </select>
                  )}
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
                  {saving ? 'Menyimpan…' : 'Simpan perubahan'}
                </button>
              </div>
            </form>
        </Modal>
      )}

      {/* Drawer Tambah / Edit Tipe Kamar & Harga */}
      {(drawerOpen === 'addType' || drawerOpen === 'editType') && (
        <Modal bare size="md" title={drawerOpen === 'editType' ? 'Ubah tipe kamar' : 'Tambah tipe kamar'} onClose={() => closeDrawer()} dismissible={JSON.stringify(typeForm) === pristine} error={formError}>
            <form onSubmit={handleSaveRoomType} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-6.5 flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f8" className="text-[13px] font-semibold text-[#112A1C]">Nama tipe kamar</label>
                  <input id="rooms-f8"
                    type="text"
                    required
                    maxLength={50}
                    placeholder="Contoh: VIP AC"
                    value={typeForm.name}
                    onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f9" className="text-[13px] font-semibold text-[#112A1C]">Deskripsi</label>
                  <textarea id="rooms-f9"
                    rows={2}
                    placeholder="Ukuran kamar dan kelengkapan utama"
                    value={typeForm.description}
                    onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] text-[13.5px] max-sm:text-base text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f10" className="text-[13px] font-semibold text-[#112A1C]">Tarif 1 bulan (Rp)</label>
                  <input id="rooms-f10"
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={typeForm.p1}
                    onChange={(e) => setTypeForm({ ...typeForm, p1: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] tabular-nums text-[13.5px] max-sm:text-base text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f11" className="text-[13px] font-semibold text-[#112A1C]">Tarif 6 bulan (Rp)</label>
                  <input id="rooms-f11"
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={typeForm.p6}
                    onChange={(e) => setTypeForm({ ...typeForm, p6: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] tabular-nums text-[13.5px] max-sm:text-base text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rooms-f12" className="text-[13px] font-semibold text-[#112A1C]">Tarif 12 bulan (Rp)</label>
                  <input id="rooms-f12"
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={typeForm.p12}
                    onChange={(e) => setTypeForm({ ...typeForm, p12: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] tabular-nums text-[13.5px] max-sm:text-base text-[#112A1C]"
                  />
                </div>
                <p className="text-[12px] text-[#5F6B63]">
                  Perubahan tarif hanya berlaku untuk tagihan baru. Tagihan yang sudah terbit tidak berubah.
                </p>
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
                  {saving ? 'Menyimpan…' : 'Simpan tipe dan tarif'}
                </button>
              </div>
            </form>
        </Modal>
      )}
    </>
  );
}
