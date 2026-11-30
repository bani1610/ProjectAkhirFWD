import { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';

export default function OwnerRoomsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [roomTypes, setRoomTypes] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [occupancies, setOccupancies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(null); // 'addRoom' | 'editTarif' | 'addType'
  const [newRoom, setNewRoom] = useState({ number: '', floor: 1, room_type_id: '', status: 'vacant' });
  const [tarifForm, setTarifForm] = useState({
    room_type_id: '',
    name: '',
    description: '',
    p1: '',
    p6: '',
    p12: '',
  });
  const [newTypeForm, setNewTypeForm] = useState({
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

      const rawOcc = occRes.data?.data || occRes.data?.occupancies || occRes.data || [];
      setOccupancies(Array.isArray(rawOcc) ? rawOcc : []);
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memuat data kamar & tipe kamar.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchData);
  }, [fetchData]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  const openTarifDrawer = (rt) => {
    if (!rt) return;
    setTarifForm({
      room_type_id: rt.id,
      name: rt.name,
      description: rt.description || '',
      p1: rt.pricesMap[1] || '',
      p6: rt.pricesMap[6] || '',
      p12: rt.pricesMap[12] || '',
    });
    setDrawerOpen('editTarif');
  };

  const handleSaveTarif = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/owner/room-types/${tarifForm.room_type_id}`, {
        name: tarifForm.name,
        description: tarifForm.description,
        prices: [
          { period_months: 1, price: Number(tarifForm.p1) },
          { period_months: 6, price: Number(tarifForm.p6) },
          { period_months: 12, price: Number(tarifForm.p12) },
        ],
      });
      await fetchData();
      setDrawerOpen(null);
      notify('Tarif baru disimpan! Tagihan yang sudah terbit tetap memakai harga lama.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memperbarui tarif kamar.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRoomType = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/owner/room-types', {
        name: newTypeForm.name,
        description: newTypeForm.description,
        prices: [
          { period_months: 1, price: Number(newTypeForm.p1) },
          { period_months: 6, price: Number(newTypeForm.p6) },
          { period_months: 12, price: Number(newTypeForm.p12) },
        ],
      });
      setNewTypeForm({ name: '', description: '', p1: '', p6: '', p12: '' });
      await fetchData();
      setDrawerOpen(null);
      notify('Tipe kamar & skema harga baru berhasil ditambahkan!');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal menambah tipe kamar.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRoom = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/owner/rooms', {
        number: newRoom.number,
        floor: Number(newRoom.floor),
        room_type_id: Number(newRoom.room_type_id),
        status: newRoom.status,
      });
      setNewRoom({
        number: '',
        floor: 1,
        room_type_id: roomTypes[0]?.id || '',
        status: 'vacant',
      });
      await fetchData();
      setDrawerOpen(null);
      notify('Unit kamar baru berhasil ditambahkan ke denah!');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal menambahkan unit kamar.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkVacant = async (room) => {
    try {
      await api.put(`/owner/rooms/${room.id}`, {
        number: room.number,
        floor: room.floor,
        room_type_id: room.room_type_id,
        status: 'vacant',
      });
      await fetchData();
      notify(`Status Kamar ${room.number} diubah menjadi Kosong & siap huni.`);
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal mengubah status kamar.');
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

  const filteredRooms = rooms.filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter));
  const countVacant = rooms.filter((r) => r.status === 'vacant').length;
  const countOccupied = rooms.filter((r) => r.status === 'occupied').length;
  const countMaint = rooms.filter((r) => r.status === 'maintenance').length;

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-[26px] mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.1em] uppercase text-[#1B6B3A] mb-2">
            <span className="w-[18px] h-[2px] bg-[#F5A623] rounded-[2px]" />
            UNIT & PRICING TIERS
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-[-0.025em]">
            Kamar, Denah Unit & Tarif Periode
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-[620px]">
            Atur harga paket 1, 6, dan 12 bulan untuk setiap tipe kamar serta pantau ketersediaan {rooms.length} unit secara visual.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setDrawerOpen('addType')}
            className="px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4] transition-all cursor-pointer"
          >
            + Tipe Kamar
          </button>
          {roomTypes.length > 0 && (
            <button
              type="button"
              onClick={() => openTarifDrawer(roomTypes[0])}
              className="px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] hover:bg-[#F2F8F4] transition-all cursor-pointer"
            >
              Ubah Tarif Periode
            </button>
          )}
          <button
            type="button"
            onClick={() => setDrawerOpen('addRoom')}
            className="px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-[#14532D] text-white shadow-[0_4px_12px_rgba(20,83,45,0.18)] hover:bg-[#0B331C] transition-all cursor-pointer"
          >
            + Tambah Unit Kamar
          </button>
        </div>
      </div>

      {/* Pricing Tier Cards */}
      {loading ? (
        <div className="py-12 text-center text-sm text-[#4B5850]">Memuat tipe kamar & tarif...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[22px] mb-7">
          {roomTypes.map((rt, idx) => {
            const p1 = rt.pricesMap[1] || 0;
            const p6 = rt.pricesMap[6] || 0;
            const p12 = rt.pricesMap[12] || 0;
            const save6 = p1 > 0 && p6 > 0 ? Math.round((1 - p6 / (p1 * 6)) * 100) : 0;
            const save12 = p1 > 0 && p12 > 0 ? Math.round((1 - p12 / (p1 * 12)) * 100) : 0;

            return (
              <div
                key={rt.id}
                className="bg-white border border-[#E5E1D8] rounded-[24px] p-6 sm:px-[26px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] flex flex-col justify-between"
              >
                <div className="flex justify-between items-start mb-3.5">
                  <div>
                    <span
                      className={`inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold mb-2 ${
                        idx % 2 === 0 ? 'bg-[#E5F1EA] text-[#14532D]' : 'bg-[#F1EDE3] text-[#4B5850]'
                      }`}
                    >
                      Tipe Kamar 0{idx + 1}
                    </span>
                    <h2 className="font-['Fraunces',Georgia,serif] text-[22px] font-bold text-[#112A1C]">
                      Kamar {rt.name}
                    </h2>
                    <p className="text-[13px] text-[#7A867E]">{rt.description || '—'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openTarifDrawer(rt)}
                    className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                  >
                    Edit Harga
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 bg-[#F8F6F1] p-3.5 rounded-[14px] border border-[#E5E1D8]">
                  <div>
                    <span className="text-[12px] text-[#7A867E] block">1 Bulan</span>
                    <strong className="font-['JetBrains_Mono',monospace] text-[16px] text-[#112A1C]">
                      {formatRp(p1)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[12px] text-[#7A867E] block">
                      6 Bulan {save6 > 0 ? `(Hemat ${save6}%)` : ''}
                    </span>
                    <strong className="font-['JetBrains_Mono',monospace] text-[16px] text-[#14532D]">
                      {formatRp(p6)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[12px] text-[#7A867E] block">
                      12 Bulan {save12 > 0 ? `(Hemat ${save12}%)` : ''}
                    </span>
                    <strong className="font-['JetBrains_Mono',monospace] text-[16px] text-[#14532D]">
                      {formatRp(p12)}
                    </strong>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Architectural Floorplan Grid */}
      <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
        <div className="px-[26px] py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
            Denah & Status Unit Kamar
          </h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-4 py-2 text-[13px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
          >
            <option value="all">Semua Status ({rooms.length} Unit)</option>
            <option value="vacant">Kosong ({countVacant} Unit)</option>
            <option value="occupied">Terisi ({countOccupied} Unit)</option>
            <option value="maintenance">Perbaikan ({countMaint} Unit)</option>
          </select>
        </div>

        <div className="p-6 sm:px-[26px]">
          {filteredRooms.length === 0 ? (
            <div className="py-10 text-center text-[13.5px] text-[#7A867E]">
              Tidak ada unit kamar yang sesuai filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {filteredRooms.map((room) => {
                const rt = room.room_type || roomTypeById[room.room_type_id];
                const typeName = rt?.name || room.type_name || 'Standard';
                const monthlyPrice = rt?.pricesMap?.[1] || room.monthly_price || 0;
                const occ = activeOccupancyByRoom[room.id];
                const tenantName = occ?.user?.name || room.tenant_name || 'Penghuni Aktif';

                const borderLeft =
                  room.status === 'vacant'
                    ? 'border-l-4 border-l-[#1B6B3A]'
                    : room.status === 'occupied'
                    ? 'border-l-4 border-l-[#F5A623]'
                    : 'border-l-4 border-l-[#B91C1C]';

                return (
                  <div
                    key={room.id}
                    className={`bg-white border border-[#E5E1D8] ${borderLeft} rounded-[18px] p-[18px] px-5 shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] hover:border-[#1B6B3A] hover:-translate-y-0.5 transition-all`}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                        Kamar {room.number}
                      </span>
                      {room.status === 'vacant' && (
                        <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                          Kosong
                        </span>
                      )}
                      {room.status === 'occupied' && (
                        <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                          Terisi
                        </span>
                      )}
                      {room.status === 'maintenance' && (
                        <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
                          Perbaikan
                        </span>
                      )}
                    </div>

                    {room.status === 'occupied' ? (
                      <>
                        <div className="text-[12.5px] text-[#112A1C] font-bold">{tenantName}</div>
                        <div className="text-[12px] text-[#7A867E] mb-3.5">
                          Lantai {room.floor} · {typeName}
                          {occ?.start_date ? ` · Masuk ${occ.start_date}` : ''}
                        </div>
                        <div className="flex gap-2">
                          <Link
                            to="/owner/penyewa"
                            className="flex-1 text-center px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D]"
                          >
                            Detail Hunian
                          </Link>
                          <Link
                            to="/owner/fasilitas"
                            className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D]"
                          >
                            Fasilitas
                          </Link>
                        </div>
                      </>
                    ) : room.status === 'vacant' ? (
                      <>
                        <div className="text-[12.5px] text-[#7A867E] mb-3.5">
                          Lantai {room.floor} · {typeName} · {formatRp(monthlyPrice)}/bln
                        </div>
                        <div className="flex gap-2">
                          <Link
                            to="/owner/penyewa"
                            className="flex-1 text-center px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-[#14532D] text-white hover:bg-[#0B331C]"
                          >
                            Tempatkan
                          </Link>
                          <Link
                            to="/owner/fasilitas"
                            className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D]"
                          >
                            Fasilitas
                          </Link>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-[12.5px] text-[#7A867E] mb-3.5">
                          Lantai {room.floor} · {typeName} · Dalam perbaikan
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleMarkVacant(room)}
                            className="flex-1 px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                          >
                            Tandai Kosong
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Drawer Tambah Unit Kamar */}
      {drawerOpen === 'addRoom' && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Tambah Unit Kamar Baru
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleAddRoom} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Nomor Kamar</label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: 206"
                      value={newRoom.number}
                      onChange={(e) => setNewRoom({ ...newRoom, number: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Lantai</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={newRoom.floor}
                      onChange={(e) => setNewRoom({ ...newRoom, floor: Number(e.target.value) })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Tipe Kamar</label>
                  <select
                    required
                    value={newRoom.room_type_id}
                    onChange={(e) => setNewRoom({ ...newRoom, room_type_id: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        Kamar {rt.name} — {formatRp(rt.pricesMap[1])}/bulan
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Status Awal</label>
                  <select
                    value={newRoom.status}
                    onChange={(e) => setNewRoom({ ...newRoom, status: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    <option value="vacant">Kosong (Siap ditempati)</option>
                    <option value="maintenance">Perbaikan</option>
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
                  {saving ? 'Menyimpan...' : 'Simpan Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Tambah Tipe Kamar */}
      {drawerOpen === 'addType' && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Tambah Tipe Kamar & Harga
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateRoomType} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Nama Tipe Kamar</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: VIP AC"
                    value={newTypeForm.name}
                    onChange={(e) => setNewTypeForm({ ...newTypeForm, name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Deskripsi Spesifikasi</label>
                  <textarea
                    rows={2}
                    placeholder="Ukuran kamar dan kelengkapan utama..."
                    value={newTypeForm.description}
                    onChange={(e) => setNewTypeForm({ ...newTypeForm, description: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Harga Paket 1 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newTypeForm.p1}
                    onChange={(e) => setNewTypeForm({ ...newTypeForm, p1: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Harga Paket 6 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newTypeForm.p6}
                    onChange={(e) => setNewTypeForm({ ...newTypeForm, p6: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Harga Paket 12 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newTypeForm.p12}
                    onChange={(e) => setNewTypeForm({ ...newTypeForm, p12: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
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
                  {saving ? 'Menyimpan...' : 'Simpan Tipe Kamar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Ubah Tarif */}
      {drawerOpen === 'editTarif' && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Ubah Tarif Periode Kamar
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveTarif} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Tipe Kamar</label>
                  <select
                    value={tarifForm.room_type_id}
                    onChange={(e) => {
                      const rt = roomTypes.find((t) => t.id === Number(e.target.value));
                      if (rt) {
                        setTarifForm({
                          room_type_id: rt.id,
                          name: rt.name,
                          description: rt.description || '',
                          p1: rt.pricesMap[1],
                          p6: rt.pricesMap[6],
                          p12: rt.pricesMap[12],
                        });
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        Kamar {rt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Harga Paket 1 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={tarifForm.p1}
                    onChange={(e) => setTarifForm({ ...tarifForm, p1: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Harga Paket 6 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={tarifForm.p6}
                    onChange={(e) => setTarifForm({ ...tarifForm, p6: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Harga Paket 12 Bulan (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={tarifForm.p12}
                    onChange={(e) => setTarifForm({ ...tarifForm, p12: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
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
                  {saving ? 'Menyimpan...' : 'Perbarui Tarif'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
