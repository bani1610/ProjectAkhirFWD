import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';

export default function OwnerTenantsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [occupancies, setOccupancies] = useState([]);
  const [vacantRooms, setVacantRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(null); // 'onboarding' | 'move' | 'checkout'
  const [selectedOcc, setSelectedOcc] = useState(null);

  const [onboardForm, setOnboardForm] = useState({
    name: '',
    phone: '',
    occupation: '',
    temp_password: '',
    emergency_name: '',
    emergency_relation: 'Ibu',
    emergency_phone: '',
    room_id: '',
    start_date: new Date().toISOString().slice(0, 10),
    period_months: 1,
    deposit_amount: 500000,
    deposit_status: 'received',
    photo: null,
  });

  const [moveForm, setMoveForm] = useState({
    target_room_id: '',
    move_date: new Date().toISOString().slice(0, 10),
    note: '',
  });

  const [checkoutForm, setCheckoutForm] = useState({
    end_date: new Date().toISOString().slice(0, 10),
    deposit_status: 'refunded',
    deposit_note: '',
  });

  const fetchData = useCallback(async () => {
    try {
      const [occRes, roomsRes] = await Promise.all([
        api.get('/owner/occupancies'),
        api.get('/owner/rooms'),
      ]);

      const occList = occRes.data?.data || occRes.data?.occupancies || occRes.data || [];
      const roomList = roomsRes.data?.data || roomsRes.data?.rooms || roomsRes.data || [];

      const safeOcc = Array.isArray(occList) ? occList : [];
      const safeVacant = (Array.isArray(roomList) ? roomList : []).filter(
        (r) => r.status === 'vacant'
      );

      setOccupancies(safeOcc);
      setVacantRooms(safeVacant);

      if (safeVacant.length > 0) {
        setOnboardForm((prev) => ({
          ...prev,
          room_id: prev.room_id || safeVacant[0].id,
        }));
        setMoveForm((prev) => ({
          ...prev,
          target_room_id: prev.target_room_id || safeVacant[0].id,
        }));
      }
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memuat data penyewa & hunian.');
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

  const handleOnboarding = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', onboardForm.name);
      fd.append('phone', onboardForm.phone);
      fd.append('occupation', onboardForm.occupation);
      fd.append('password', onboardForm.temp_password);
      fd.append('emergency_name', onboardForm.emergency_name);
      fd.append('emergency_relation', onboardForm.emergency_relation);
      fd.append('emergency_phone', onboardForm.emergency_phone);
      fd.append('room_id', onboardForm.room_id);
      fd.append('start_date', onboardForm.start_date);
      fd.append('period_months', onboardForm.period_months);
      fd.append('deposit_amount', onboardForm.deposit_amount);
      fd.append('deposit_status', onboardForm.deposit_status);
      if (onboardForm.photo) fd.append('photo', onboardForm.photo);

      await api.post('/owner/occupancies', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setOnboardForm({
        name: '',
        phone: '',
        occupation: '',
        temp_password: '',
        emergency_name: '',
        emergency_relation: 'Ibu',
        emergency_phone: '',
        room_id: vacantRooms[0]?.id || '',
        start_date: new Date().toISOString().slice(0, 10),
        period_months: 1,
        deposit_amount: 500000,
        deposit_status: 'received',
        photo: null,
      });
      await fetchData();
      setDrawerOpen(null);
      notify('Akun penyewa dibuat (wajib ganti password saat login pertama) & tagihan pertama langsung diterbitkan!');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal mendaftarkan & menempatkan penyewa.');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveRoom = async (e) => {
    e.preventDefault();
    if (!selectedOcc) return;
    setSaving(true);
    try {
      await api.post(`/owner/occupancies/${selectedOcc.id}/move`, {
        room_id: Number(moveForm.target_room_id),
        move_date: moveForm.move_date,
        note: moveForm.note,
      });
      await fetchData();
      setDrawerOpen(null);
      notify('Hunian lama ditutup & hunian baru dibuka. Harga kamar baru berlaku pada periode berikutnya.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memproses pindah kamar.');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (!selectedOcc) return;
    setSaving(true);
    try {
      await api.post(`/owner/occupancies/${selectedOcc.id}/checkout`, {
        end_date: checkoutForm.end_date,
        deposit_status: checkoutForm.deposit_status,
        deposit_note: checkoutForm.deposit_note,
      });
      await fetchData();
      setDrawerOpen(null);
      notify('Masa sewa diakhiri, kamar kembali berstatus Kosong, dan akun penyewa dinonaktifkan.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal mengakhiri masa sewa.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (occ) => {
    const tenantId = occ.user?.id || occ.user_id;
    if (!tenantId) return;
    try {
      const res = await api.post(`/owner/tenants/${tenantId}/reset-password`);
      const tempPw = res.data?.temporary_password || res.data?.data?.temporary_password;
      notify(
        tempPw
          ? `Password sementara baru untuk ${occ.user?.name || 'penyewa'}: ${tempPw}`
          : `Password sementara baru telah dibuat untuk ${occ.user?.name || 'penyewa'}.`
      );
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal mereset password penyewa.');
    }
  };

  const depositStatusLabel = (occ) => {
    const map = {
      pending: 'Belum Diterima',
      received: 'Diterima',
      refunded: 'Dikembalikan Penuh',
      deducted: 'Dipotong',
      forfeited: 'Hangus',
    };
    const base = map[occ.deposit_status] || occ.deposit_status || '-';
    return occ.deposit_note ? `${base} (${occ.deposit_note})` : base;
  };

  const filteredOccupancies = occupancies.filter((occ) => {
    const matchStatus = statusFilter === 'all' ? true : occ.status === statusFilter;
    const q = search.toLowerCase();
    const name = (occ.user?.name || occ.tenant_name || '').toLowerCase();
    const phone = (occ.user?.phone || occ.tenant_phone || '').toLowerCase();
    const roomNum = String(occ.room?.number || occ.room_number || '').toLowerCase();
    const matchSearch = !q || name.includes(q) || phone.includes(q) || roomNum.includes(q);
    return matchStatus && matchSearch;
  });

  return (
    <>
      <div className="flex items-end justify-between flex-wrap gap-5 pb-[26px] mb-7 border-b border-[#E5E1D8]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.1em] uppercase text-[#1B6B3A] mb-2">
            <span className="w-[18px] h-[2px] bg-[#F5A623] rounded-[2px]" />
            TENANTS & OCCUPANCY LIFECYCLE
          </div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-[-0.025em]">
            Penyewa & Manajemen Hunian
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-[620px]">
            Daftarkan akun penyewa baru ke kamar kosong, proses pindah kamar, atau selesaikan masa sewa beserta depositnya.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen('onboarding')}
            className="px-[18px] py-[10px] rounded-full text-[13px] font-bold bg-[#14532D] text-white shadow-[0_4px_12px_rgba(20,83,45,0.18)] hover:bg-[#0B331C] cursor-pointer"
          >
            + Onboarding Penyewa Baru
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E5E1D8] rounded-[24px] shadow-[0_1px_2px_rgba(17,42,28,0.04),0_6px_16px_rgba(17,42,28,0.03)] overflow-hidden">
        <div className="px-[26px] py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
            Direktori Penghuni & Riwayat Hunian
          </h2>
          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              type="text"
              placeholder="Cari nama, nomor HP, atau kamar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-4 py-2 text-[13px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#F8F6F1] border border-[#E5E1D8] rounded-full px-4 py-2 text-[13px] text-[#112A1C] outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="moved">Pindah Kamar</option>
              <option value="ended">Keluar (Nonaktif)</option>
            </select>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Penghuni & No. HP
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Pekerjaan & Kontak Darurat
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Unit & Siklus Bayar
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Deposit
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Status
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[11px] font-bold uppercase tracking-[0.06em] py-[13px] px-[22px] border-b border-[#E5E1D8] text-left">
                  Tindakan Hunian
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 px-[22px] text-center text-[13.5px] text-[#4B5850]">
                    Memuat data penghuni & hunian...
                  </td>
                </tr>
              ) : filteredOccupancies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-[22px] text-center text-[13.5px] text-[#7A867E]">
                    Belum ada data hunian yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredOccupancies.map((occ) => {
                  const user = occ.user || {};
                  const profile = user.tenant_profile || user.profile || occ.tenant_profile || {};
                  const roomNum = occ.room?.number || occ.room_number || '-';

                  return (
                    <tr key={occ.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span className="font-bold text-[#112A1C] block">{user.name || occ.tenant_name}</span>
                        <span className="text-[12px] text-[#7A867E] font-['JetBrains_Mono',monospace] block mt-0.5">
                          {user.phone || occ.tenant_phone}
                        </span>
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span>{profile.occupation || '—'}</span>
                        {profile.emergency_name && (
                          <span className="text-[12px] text-[#7A867E] block mt-0.5">
                            Darurat: {profile.emergency_name} ({profile.emergency_relation} · {profile.emergency_phone})
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span
                          className={`inline-flex items-center px-[11px] py-1 rounded-full text-[11.5px] font-bold font-['JetBrains_Mono',monospace] ${
                            occ.status === 'active'
                              ? 'bg-[#E5F1EA] text-[#14532D]'
                              : 'bg-[#F1EDE3] text-[#4B5850]'
                          }`}
                        >
                          {occ.status === 'active' ? `Kamar ${roomNum}` : `Ex ${roomNum}`}
                        </span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">
                          {occ.status === 'active'
                            ? `Masuk ${occ.start_date} · Siklus ${occ.next_period_months} bln`
                            : `${occ.start_date} – ${occ.end_date || 'Selesai'}`}
                        </span>
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        <span className="font-['JetBrains_Mono',monospace] font-bold text-[#112A1C] block">
                          {formatRp(occ.deposit_amount)}
                        </span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">{depositStatusLabel(occ)}</span>
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        {occ.status === 'active' && (
                          <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                            Aktif
                          </span>
                        )}
                        {occ.status === 'moved' && (
                          <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                            Pindah
                          </span>
                        )}
                        {occ.status === 'ended' && (
                          <span className="px-[11px] py-1 rounded-full text-[11.5px] font-bold bg-[#F1EDE3] text-[#4B5850]">
                            Keluar
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-[22px] text-[13.5px]">
                        {occ.status === 'active' ? (
                          <div className="flex gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedOcc(occ);
                                setDrawerOpen('move');
                              }}
                              className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                            >
                              Pindah Kamar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedOcc(occ);
                                setDrawerOpen('checkout');
                              }}
                              className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-[#FEE2E2] text-[#B91C1C] cursor-pointer"
                            >
                              Akhiri Sewa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetPassword(occ)}
                              className="px-[13px] py-1.5 rounded-full text-[12px] font-bold bg-white text-[#112A1C] border border-[#D3CEC2] hover:border-[#14532D] cursor-pointer"
                            >
                              Reset PW
                            </button>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[#7A867E]">Riwayat Terarsip</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Drawer Onboarding Penyewa */}
      {drawerOpen === 'onboarding' && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Onboarding & Penempatan Penyewa
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleOnboarding} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Nama Lengkap</label>
                    <input
                      type="text"
                      required
                      placeholder="Nama penyewa"
                      value={onboardForm.name}
                      onChange={(e) => setOnboardForm({ ...onboardForm, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Nomor HP (Login)</label>
                    <input
                      type="tel"
                      required
                      placeholder="0813xxxxxxxx"
                      value={onboardForm.phone}
                      onChange={(e) => setOnboardForm({ ...onboardForm, phone: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Pekerjaan</label>
                    <input
                      type="text"
                      required
                      placeholder="Mahasiswa / Karyawan"
                      value={onboardForm.occupation}
                      onChange={(e) => setOnboardForm({ ...onboardForm, occupation: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Password Sementara</label>
                    <input
                      type="text"
                      required
                      placeholder="Minimal 8 karakter"
                      value={onboardForm.temp_password}
                      onChange={(e) => setOnboardForm({ ...onboardForm, temp_password: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Foto Diri Penyewa</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setOnboardForm({ ...onboardForm, photo: e.target.files?.[0] || null })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13px] text-[#112A1C]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Kontak Darurat</label>
                    <input
                      type="text"
                      required
                      placeholder="Nama wali"
                      value={onboardForm.emergency_name}
                      onChange={(e) => setOnboardForm({ ...onboardForm, emergency_name: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Hubungan</label>
                    <input
                      type="text"
                      required
                      placeholder="Ibu / Ayah / Kakak"
                      value={onboardForm.emergency_relation}
                      onChange={(e) => setOnboardForm({ ...onboardForm, emergency_relation: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">No. HP Darurat</label>
                    <input
                      type="tel"
                      required
                      placeholder="0813xxxx"
                      value={onboardForm.emergency_phone}
                      onChange={(e) => setOnboardForm({ ...onboardForm, emergency_phone: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Kamar Kosong</label>
                    <select
                      required
                      value={onboardForm.room_id}
                      onChange={(e) => setOnboardForm({ ...onboardForm, room_id: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    >
                      {vacantRooms.length === 0 ? (
                        <option value="">Tidak ada kamar kosong</option>
                      ) : (
                        vacantRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Kamar {r.number} ({r.room_type?.name || 'Unit'})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Tanggal Masuk</label>
                    <input
                      type="date"
                      required
                      value={onboardForm.start_date}
                      onChange={(e) => setOnboardForm({ ...onboardForm, start_date: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Periode Awal</label>
                    <select
                      value={onboardForm.period_months}
                      onChange={(e) => setOnboardForm({ ...onboardForm, period_months: Number(e.target.value) })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    >
                      <option value={1}>1 Bulan</option>
                      <option value={6}>6 Bulan</option>
                      <option value={12}>12 Bulan</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Nominal Deposit (Rp)</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={onboardForm.deposit_amount}
                      onChange={(e) => setOnboardForm({ ...onboardForm, deposit_amount: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] font-['JetBrains_Mono',monospace] text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-bold text-[#112A1C]">Status Deposit</label>
                    <select
                      value={onboardForm.deposit_status}
                      onChange={(e) => setOnboardForm({ ...onboardForm, deposit_status: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                    >
                      <option value="received">Diterima</option>
                      <option value="pending">Belum Diterima</option>
                    </select>
                  </div>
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
                  disabled={saving || vacantRooms.length === 0}
                  className="px-[18px] py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan & Terbitkan Tagihan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Pindah Kamar */}
      {drawerOpen === 'move' && selectedOcc && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Pindah Kamar — {selectedOcc.user?.name || selectedOcc.tenant_name}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleMoveRoom} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">
                    Kamar Tujuan (Hanya Kamar Kosong)
                  </label>
                  <select
                    required
                    value={moveForm.target_room_id}
                    onChange={(e) => setMoveForm({ ...moveForm, target_room_id: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    {vacantRooms.length === 0 ? (
                      <option value="">Tidak ada kamar kosong</option>
                    ) : (
                      vacantRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          Kamar {r.number} ({r.room_type?.name || 'Unit'})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Tanggal Efektif Pindah</label>
                  <input
                    type="date"
                    required
                    value={moveForm.move_date}
                    onChange={(e) => setMoveForm({ ...moveForm, move_date: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">
                    Catatan Selisih Harga / Penyesuaian
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Catat bila ada selisih tarif antar tipe kamar..."
                    value={moveForm.note}
                    onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })}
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
                  disabled={saving || vacantRooms.length === 0}
                  className="px-[18px] py-2.5 rounded-full text-[13px] font-bold bg-[#14532D] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Memproses...' : 'Proses Pindah Kamar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Akhiri Sewa */}
      {drawerOpen === 'checkout' && selectedOcc && (
        <div className="fixed inset-0 z-[200] bg-[#0B331C]/40 backdrop-blur-[4px] flex justify-end">
          <div className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-[0_18px_40px_-10px_rgba(11,51,28,0.16)] flex flex-col">
            <div className="px-[26px] py-[22px] border-b border-[#E5E1D8] flex items-center justify-between bg-[#FDFCF9]">
              <h3 className="font-['Fraunces',Georgia,serif] text-[20px] font-bold text-[#112A1C]">
                Akhiri Sewa — {selectedOcc.user?.name || selectedOcc.tenant_name}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="w-[34px] h-[34px] rounded-full border border-[#E5E1D8] bg-white text-[#112A1C] text-[18px] cursor-pointer"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleCheckout} className="flex-1 flex flex-col">
              <div className="p-6 sm:px-[26px] flex-1 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">Tanggal Keluar</label>
                  <input
                    type="date"
                    required
                    value={checkoutForm.end_date}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, end_date: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">
                    Status Penyelesaian Deposit
                  </label>
                  <select
                    value={checkoutForm.deposit_status}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, deposit_status: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border border-[#E5E1D8] bg-[#F8F6F1] text-[13.5px] text-[#112A1C]"
                  >
                    <option value="refunded">Dikembalikan Penuh (100%)</option>
                    <option value="deducted">Dipotong dengan Alasan</option>
                    <option value="forfeited">Hangus</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-[#112A1C]">
                    Alasan / Rincian Deposit
                  </label>
                  <textarea
                    rows={3}
                    required={checkoutForm.deposit_status !== 'refunded'}
                    placeholder="Wajib diisi jika deposit dipotong atau hangus..."
                    value={checkoutForm.deposit_note}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, deposit_note: e.target.value })}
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
                  className="px-[18px] py-2.5 rounded-full text-[13px] font-bold bg-[#FEE2E2] text-[#B91C1C] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Memproses...' : 'Akhiri Sewa & Nonaktifkan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
