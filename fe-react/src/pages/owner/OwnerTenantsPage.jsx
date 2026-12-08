import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';
import ActionMenu from '../../components/owner/ActionMenu';
import TenantDetailModal from '../../components/owner/TenantDetailModal';
import Modal from '../../components/owner/Modal';
import { btn, field } from '../../components/owner/modalStyles';

const formatDate = (val) => {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function OwnerTenantsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [occupancies, setOccupancies] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [vacantRooms, setVacantRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [drawerOpen, setDrawerOpen] = useState(null); // 'onboarding' | 'move' | 'checkout'
  const [selectedReservation, setSelectedReservation] = useState(null);
  const [selectedOcc, setSelectedOcc] = useState(null);
  const [detail, setDetail] = useState(null); // { tenantId }
  const [resetTarget, setResetTarget] = useState(null); // { id, name, password? }
  // Aksi dari modal detail: pakai baris tabel (berisi user & room) bila ada.
  const openAction = (mode, occ) => {
    setSelectedOcc(occupancies.find((o) => o.id === occ.id) || occ);
    setDetail(null);
    setDrawerOpen(mode);
  };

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
    reservation_id: '',
    photo: null,
  });

  const [moveForm, setMoveForm] = useState({
    target_room_id: '',
    move_date: new Date().toISOString().slice(0, 10),
    note: '',
  });

  const [checkoutForm, setCheckoutForm] = useState({
    end_date: new Date().toISOString().slice(0, 10),
  });

  const fetchData = useCallback(async () => {
    try {
      const [occRes, roomsRes, reservationsRes] = await Promise.all([
        api.get('/owner/occupancies'),
        api.get('/owner/rooms'),
        api.get('/owner/reservations'),
      ]);

      // Backend mengembalikan paginator: daftar ada di data.data.
      const occList = occRes.data?.data?.data || occRes.data?.data || [];
      const roomList = roomsRes.data?.data?.data || roomsRes.data?.data || [];

      const safeOcc = Array.isArray(occList) ? occList : [];
      const safeVacant = (Array.isArray(roomList) ? roomList : []).filter(
        (r) => r.status === 'vacant'
      );

      setOccupancies(safeOcc);
      setVacantRooms(safeVacant);
      setReservations(reservationsRes.data?.data || []);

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
      fd.append('next_period_months', onboardForm.period_months);
      if (onboardForm.reservation_id) fd.append('reservation_id', onboardForm.reservation_id);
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
        reservation_id: '',
        photo: null,
      });
      setSelectedReservation(null);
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
        start_date: moveForm.move_date,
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

  const confirmResetPassword = async () => {
    setSaving(true);
    try {
      const res = await api.post(`/owner/tenants/${resetTarget.id}/reset-password`);
      const password = res.data?.data?.temporary_password || res.data?.temporary_password;
      if (password) {
        setResetTarget({ ...resetTarget, password });
      } else {
        setResetTarget(null);
        notify(`Sandi ${resetTarget.name} sudah direset.`);
      }
    } catch (err) {
      notify(err?.response?.data?.message || 'Sandi gagal direset.');
    } finally {
      setSaving(false);
    }
  };

  const openReservation = (reservation) => {
    setSelectedReservation(reservation);
    setOnboardForm((prev) => ({
      ...prev,
      name: reservation.guest_name,
      phone: reservation.guest_phone,
      room_id: String(reservation.room_id),
      start_date: reservation.start_date?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      period_months: reservation.period_months,
      reservation_id: String(reservation.id),
    }));
    setDrawerOpen('onboarding');
  };

  const cancelReservation = async (reservation) => {
    if (!window.confirm(`Batalkan reservasi Kamar ${reservation.room?.number}? DP yang dibayar akan hangus.`)) return;
    try {
      await api.post(`/owner/reservations/${reservation.id}/cancel`);
      await fetchData();
      notify('Reservasi dibatalkan dan kamar kembali tersedia. DP hangus.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal membatalkan reservasi.');
    }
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
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-tight">
            Penyewa & Manajemen Hunian
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-155">
            Tinjau reservasi DP, tempatkan penyewa, proses pindah kamar, dan pantau saldo kredit sewa.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setSelectedReservation(null);
              setOnboardForm((prev) => ({ ...prev, reservation_id: '' }));
              setDrawerOpen('onboarding');
            }}
            className={btn.primary}
          >
            Tambah penyewa
          </button>
        </div>
      </div>

      {reservations.length > 0 && (
        <section className="mb-7 rounded-2xl border border-[#E5E1D8] bg-white p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">Reservasi kamar</h2>
            <p className="mt-1 text-[13px] text-[#6B766F]">DP yang sudah dibayar akan menjadi kredit pada tagihan sewa.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {reservations.map((reservation) => (
              <article key={reservation.id} className="rounded-xl border border-[#E5E1D8] bg-[#FDFCF9] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#112A1C]">{reservation.guest_name}</p>
                    <p className="text-[12.5px] text-[#6B766F]">{reservation.guest_phone}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    reservation.status === 'paid' ? 'bg-[#E5F1EA] text-[#14532D]' : reservation.status === 'payment_conflict' ? 'bg-[#FEE2E2] text-[#B42318]' : 'bg-[#FEF3C7] text-[#92400E]'
                  }`}>
                    {reservation.status === 'paid' ? 'DP dibayar' : reservation.status === 'payment_conflict' ? 'Perlu tindak lanjut' : 'Menunggu pembayaran'}
                  </span>
                </div>
                <p className="mt-3 text-[13px] text-[#3F4A43]">
                  Kamar {reservation.room?.number} · {reservation.period_months} bulan · masuk {formatDate(reservation.start_date)}
                </p>
                <p className="mt-1 text-[12px] text-[#6B766F]">DP Rp500.000</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {reservation.status === 'paid' ? (
                    <>
                      <button type="button" onClick={() => openReservation(reservation)} className={btn.primary}>
                        Buat akun & tempatkan
                      </button>
                      <button type="button" onClick={() => cancelReservation(reservation)} className={btn.secondary}>
                        Batalkan (DP hangus)
                      </button>
                    </>
                  ) : reservation.status === 'payment_conflict' ? (
                    <span className="text-[12px] font-semibold text-[#B42318]">Pembayaran diterima setelah reservasi berakhir; periksa dan tindak lanjuti secara manual.</span>
                  ) : (
                    <span className="text-[12px] text-[#92400E]">Kamar ditahan sampai {formatDate(reservation.expires_at)}</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="bg-white border border-[#E5E1D8] rounded-2xl overflow-hidden">
        <div className="px-6.5 py-5 border-b border-[#E5E1D8] flex items-center justify-between flex-wrap gap-3.5">
          <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
            Daftar Penyewa
          </h2>
          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              type="text"
              placeholder="Cari nama, nomor HP, atau kamar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-white border border-[#D9D4C7] rounded-lg px-3 h-10 text-[13px] text-[#112A1C] outline-none focus:border-[#1B6B3A] focus:bg-white"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-white border border-[#D9D4C7] rounded-lg px-3 h-10 text-[13px] text-[#112A1C] outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="moved">Pindah Kamar</option>
              <option value="ended">Keluar (Nonaktif)</option>
            </select>
          </div>
        </div>

        <div className="relative w-full overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Penyewa
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Pekerjaan / Kontak Darurat
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Kamar
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Kredit Sewa
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  Status
                </th>
                <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5.5 text-center text-[13.5px] text-[#4B5850]">
                    Memuat data penghuni & hunian...
                  </td>
                </tr>
              ) : filteredOccupancies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5.5 text-center text-[13.5px] text-[#7A867E]">
                    Belum ada data hunian yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredOccupancies.map((occ) => {
                  const user = occ.user || {};
                  const profile = user.tenant_profile || user.profile || occ.tenant_profile || {};
                  const roomNum = occ.room?.number || occ.room_number || '-';

                  return (
                    <tr
                      key={occ.id}
                      onClick={() => setDetail({ tenantId: user.id || occ.user_id })}
                      className="hover:bg-[#FBFAF7] border-b border-[#E5E1D8] last:border-b-0 cursor-pointer"
                    >
                      <td className="py-4 px-5.5 text-[13.5px]">
                        <button
                          type="button"
                          onClick={() => setDetail({ tenantId: user.id || occ.user_id })}
                          className="font-semibold text-[#112A1C] block text-left hover:text-[#1B6B3A] hover:underline cursor-pointer"
                        >
                          {user.name || occ.tenant_name}
                        </button>
                        <span className="text-[12px] text-[#7A867E] tabular-nums block mt-0.5">
                          {user.phone || occ.tenant_phone}
                        </span>
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        <span className={profile.occupation ? '' : 'text-[#7A867E]'}>
                          {profile.occupation || 'Belum diisi'}
                        </span>
                        {profile.emergency_name && (
                          <span className="text-[12px] text-[#7A867E] block mt-0.5">
                            {profile.emergency_name} ({profile.emergency_relation}) · {profile.emergency_phone}
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        <span
                          className={`inline-flex items-center px-2.75 py-1 rounded-full text-[11.5px] font-bold tabular-nums ${
                            occ.status === 'active'
                              ? 'bg-[#E5F1EA] text-[#14532D]'
                              : 'bg-[#F1EDE3] text-[#4B5850]'
                          }`}
                        >
                          Kamar {roomNum}
                        </span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">
                          {occ.status === 'active'
                            ? `Sejak ${formatDate(occ.start_date)}`
                            : `${formatDate(occ.start_date)} – ${formatDate(occ.end_date) || 'selesai'}`}
                        </span>
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        <span className="tabular-nums font-bold text-[#112A1C] block">
                          {formatRp(occ.rent_credit_balance)}
                        </span>
                        <span className="text-[12px] text-[#7A867E] block mt-0.5">Sisa DP/deposit yang siap mengurangi tagihan</span>
                      </td>
                      <td className="py-4 px-5.5 text-[13.5px]">
                        {occ.status === 'active' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                            Aktif
                          </span>
                        )}
                        {occ.status === 'moved' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#FDF0D5] text-[#9A5B00]">
                            Pindah
                          </span>
                        )}
                        {occ.status === 'ended' && (
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#F1EDE3] text-[#4B5850]">
                            Keluar
                          </span>
                        )}
                      </td>
                      <td className="py-4 pl-2 pr-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          label={`Aksi untuk ${user.name || occ.tenant_name}`}
                          items={[
                            { label: 'Lihat detail', onSelect: () => setDetail({ tenantId: user.id || occ.user_id }) },
                            { label: 'Pindah kamar', hidden: occ.status !== 'active', onSelect: () => openAction('move', occ) },
                            {
                              label: 'Reset sandi',
                              hidden: occ.status !== 'active',
                              onSelect: () => setResetTarget({ id: user.id || occ.user_id, name: user.name || occ.tenant_name }),
                            },
                            { label: 'Akhiri sewa', danger: true, hidden: occ.status !== 'active', onSelect: () => openAction('checkout', occ) },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {drawerOpen === 'onboarding' && (
        <Modal
          title={selectedReservation ? 'Tempatkan penyewa reservasi' : 'Tambah penyewa'}
          subtitle={selectedReservation ? 'DP reservasi akan otomatis mengurangi tagihan sewa.' : 'Akun login dibuat dan tagihan pertama langsung terbit.'}
          size="lg"
          dismissible={false}
          onClose={() => setDrawerOpen(null)}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => {
                setSelectedReservation(null);
                setOnboardForm((prev) => ({ ...prev, reservation_id: '' }));
                setDrawerOpen(null);
              }}>
                Batal
              </button>
              <button type="submit" form="onboard-form" className={btn.primary} disabled={saving || (!selectedReservation && vacantRooms.length === 0)}>
                {saving ? 'Menyimpan…' : 'Buat akun & terbitkan tagihan'}
              </button>
            </>
          }
        >
          <form id="onboard-form" onSubmit={handleOnboarding} className="space-y-7">
            <fieldset className="space-y-4">
              <legend className="text-[14px] font-semibold text-[#112A1C] mb-3">Data penyewa</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="ob-name" className={field.label}>Nama lengkap</label>
                  <input id="ob-name" type="text" required autoComplete="off" value={onboardForm.name}
                    readOnly={Boolean(selectedReservation)}
                    onChange={(e) => setOnboardForm({ ...onboardForm, name: e.target.value })} className={field.input} />
                </div>
                <div>
                  <label htmlFor="ob-phone" className={field.label}>Nomor HP</label>
                  <input id="ob-phone" type="tel" inputMode="numeric" required placeholder="08xxxxxxxxxx" value={onboardForm.phone}
                    readOnly={Boolean(selectedReservation)}
                    onChange={(e) => setOnboardForm({ ...onboardForm, phone: e.target.value })} className={field.input} />
                  <p className={field.hint}>Dipakai penyewa untuk masuk.</p>
                </div>
                <div>
                  <label htmlFor="ob-pw" className={field.label}>Sandi sementara</label>
                  <input id="ob-pw" type="text" required minLength={8} autoComplete="new-password" value={onboardForm.temp_password}
                    onChange={(e) => setOnboardForm({ ...onboardForm, temp_password: e.target.value })} className={field.input} />
                  <p className={field.hint}>Minimal 8 karakter. Penyewa wajib menggantinya saat masuk pertama.</p>
                </div>
                <div>
                  <label htmlFor="ob-job" className={field.label}>Pekerjaan</label>
                  <input id="ob-job" type="text" required value={onboardForm.occupation}
                    onChange={(e) => setOnboardForm({ ...onboardForm, occupation: e.target.value })} className={field.input} />
                </div>
                <div>
                  <label htmlFor="ob-photo" className={field.label}>
                    Foto penyewa <span className="font-normal text-[#6B766F]">(opsional)</span>
                  </label>
                  <input id="ob-photo" type="file" accept="image/*"
                    onChange={(e) => setOnboardForm({ ...onboardForm, photo: e.target.files?.[0] || null })}
                    className="block w-full text-[13px] text-[#3F4A43] file:mr-3 file:h-10 file:px-3 file:rounded-lg file:border file:border-[#D9D4C7] file:bg-white file:text-[13px] file:font-semibold file:text-[#112A1C] hover:file:bg-[#F6F4EE] file:cursor-pointer" />
                </div>
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-[14px] font-semibold text-[#112A1C] mb-3">Kontak darurat</legend>
              <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr] gap-4">
                <div>
                  <label htmlFor="ob-ename" className={field.label}>Nama</label>
                  <input id="ob-ename" type="text" required value={onboardForm.emergency_name}
                    onChange={(e) => setOnboardForm({ ...onboardForm, emergency_name: e.target.value })} className={field.input} />
                </div>
                <div>
                  <label htmlFor="ob-erel" className={field.label}>Hubungan</label>
                  <input id="ob-erel" type="text" required list="ob-erel-list" value={onboardForm.emergency_relation}
                    onChange={(e) => setOnboardForm({ ...onboardForm, emergency_relation: e.target.value })} className={field.input} />
                  <datalist id="ob-erel-list">
                    {['Ibu', 'Ayah', 'Kakak', 'Adik', 'Suami', 'Istri', 'Wali'].map((r) => <option key={r} value={r} />)}
                  </datalist>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="ob-ephone" className={field.label}>Nomor HP</label>
                  <input id="ob-ephone" type="tel" inputMode="numeric" required placeholder="08xxxxxxxxxx" value={onboardForm.emergency_phone}
                    onChange={(e) => setOnboardForm({ ...onboardForm, emergency_phone: e.target.value })} className={field.input + ' sm:max-w-[50%]'} />
                </div>
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-[14px] font-semibold text-[#112A1C] mb-3">Kamar & skema sewa</legend>
              {selectedReservation ? (
                <div className="rounded-xl border border-[#CFE0D4] bg-[#F0F7F2] p-4 text-[13px] text-[#14532D]">
                  <p className="font-semibold">Kamar {selectedReservation.room?.number} · {selectedReservation.period_months} bulan</p>
                  <p className="mt-1">Tanggal masuk: {formatDate(selectedReservation.start_date)} · Kredit DP: Rp500.000</p>
                  <p className="mt-1 text-[12px]">DP akan digunakan untuk tagihan pertama dan saldo berlebih menjadi kredit sewa berikutnya.</p>
                </div>
              ) : vacantRooms.length === 0 ? (
                <p className="rounded-lg bg-[#FEF6E7] text-[#8A5300] text-[13.5px] px-4 py-3">
                  Semua kamar sedang terisi. Kosongkan kamar dulu sebelum menambah penyewa.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="ob-room" className={field.label}>Kamar</label>
                    <select id="ob-room" required value={onboardForm.room_id}
                      onChange={(e) => setOnboardForm({ ...onboardForm, room_id: e.target.value })} className={field.input}>
                      {vacantRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.number}{r.room_type?.name ? ` · ${r.room_type.name}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-start" className={field.label}>Tanggal masuk</label>
                    <input id="ob-start" type="date" required value={onboardForm.start_date}
                      onChange={(e) => setOnboardForm({ ...onboardForm, start_date: e.target.value })} className={field.input} />
                  </div>
                  <div>
                    <label htmlFor="ob-period" className={field.label}>Bayar per</label>
                    <select id="ob-period" value={onboardForm.period_months}
                      onChange={(e) => setOnboardForm({ ...onboardForm, period_months: Number(e.target.value) })} className={field.input}>
                      <option value={1}>1 bulan</option>
                      <option value={6}>6 bulan</option>
                      <option value={12}>12 bulan</option>
                    </select>
                  </div>
                </div>
              )}
              {!selectedReservation && <p className="mt-3 text-[12px] text-[#6B766F]">DP Rp500.000 dibayar calon penyewa saat reservasi dan menjadi kredit sewa.</p>}
            </fieldset>
          </form>
        </Modal>
      )}

      {drawerOpen === 'move' && selectedOcc && (
        <Modal
          title="Pindah kamar"
          subtitle={`${selectedOcc.user?.name || selectedOcc.tenant_name} · sekarang di kamar ${selectedOcc.room?.number || '-'}`}
          dismissible={false}
          onClose={() => setDrawerOpen(null)}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => setDrawerOpen(null)}>
                Batal
              </button>
              <button type="submit" form="move-form" className={btn.primary} disabled={saving || vacantRooms.length === 0}>
                {saving ? 'Memproses…' : 'Pindahkan'}
              </button>
            </>
          }
        >
          {vacantRooms.length === 0 ? (
            <p className="rounded-lg bg-[#FEF6E7] text-[#8A5300] text-[13.5px] px-4 py-3">
              Tidak ada kamar kosong untuk tujuan pindah.
            </p>
          ) : (
            <form id="move-form" onSubmit={handleMoveRoom} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="mv-room" className={field.label}>Kamar tujuan</label>
                  <select id="mv-room" required value={moveForm.target_room_id}
                    onChange={(e) => setMoveForm({ ...moveForm, target_room_id: e.target.value })} className={field.input}>
                    {vacantRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.number}{r.room_type?.name ? ` · ${r.room_type.name}` : ''}
                      </option>
                    ))}
                  </select>
                  <p className={field.hint}>Hanya kamar kosong.</p>
                </div>
                <div>
                  <label htmlFor="mv-date" className={field.label}>Tanggal pindah</label>
                  <input id="mv-date" type="date" required value={moveForm.move_date}
                    onChange={(e) => setMoveForm({ ...moveForm, move_date: e.target.value })} className={field.input} />
                </div>
              </div>
              <div>
                <label htmlFor="mv-note" className={field.label}>
                  Catatan <span className="font-normal text-[#6B766F]">(opsional)</span>
                </label>
                <textarea id="mv-note" rows={2} placeholder="Misalnya: selisih harga dibayar di tagihan berikutnya" value={moveForm.note}
                  onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })} className={field.textarea} />
              </div>
              <p className="text-[12.5px] text-[#6B766F]">Harga kamar baru berlaku mulai periode tagihan berikutnya.</p>
            </form>
          )}
        </Modal>
      )}

      {drawerOpen === 'checkout' && selectedOcc && (
        <Modal
          title="Akhiri sewa"
          subtitle={`${selectedOcc.user?.name || selectedOcc.tenant_name} · kamar ${selectedOcc.room?.number || '-'}`}
          dismissible={false}
          onClose={() => setDrawerOpen(null)}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => setDrawerOpen(null)}>
                Batal
              </button>
              <button
                type="submit"
                form="checkout-form"
                disabled={saving}
                className={btn.primary.replace('bg-[#14532D]', 'bg-[#B42318]').replace('hover:bg-[#0F3F22]', 'hover:bg-[#912018]')}
              >
                {saving ? 'Memproses…' : 'Akhiri sewa'}
              </button>
            </>
          }
        >
          <form id="checkout-form" onSubmit={handleCheckout} className="space-y-4">
            <div className="rounded-lg bg-[#FEF3F2] text-[#912018] text-[13.5px] px-4 py-3">
              Kamar kembali kosong dan akun penyewa dinonaktifkan. Tindakan ini tidak bisa dibatalkan dari aplikasi.
            </div>
            <div>
              <label htmlFor="co-date" className={field.label}>Tanggal keluar</label>
              <input id="co-date" type="date" required value={checkoutForm.end_date}
                onChange={(e) => setCheckoutForm({ ...checkoutForm, end_date: e.target.value })} className={field.input + ' sm:max-w-[50%]'} />
            </div>
            {Number(selectedOcc.rent_credit_balance) > 0 && (
              <p className="rounded-lg bg-[#FEF6E7] px-4 py-3 text-[13px] text-[#8A5300]">
                Masih ada kredit sewa {formatRp(selectedOcc.rent_credit_balance)}. Kredit tidak hangus otomatis saat sewa diakhiri; selesaikan dengan penyewa secara terpisah.
              </p>
            )}
          </form>
        </Modal>
      )}

      {resetTarget && (
        <Modal
          title={resetTarget.password ? 'Sandi sementara' : 'Reset sandi?'}
          subtitle={resetTarget.name}
          size="sm"
          onClose={() => setResetTarget(null)}
          footer={
            resetTarget.password ? (
              <button type="button" className={btn.primary + ' ml-auto'} onClick={() => setResetTarget(null)}>
                Selesai
              </button>
            ) : (
              <>
                <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => setResetTarget(null)}>
                  Batal
                </button>
                <button type="button" className={btn.primary} onClick={confirmResetPassword} disabled={saving}>
                  {saving ? 'Memproses…' : 'Reset sandi'}
                </button>
              </>
            )
          }
        >
          {resetTarget.password ? (
            <div className="space-y-3">
              <p className="text-[13.5px] text-[#3F4A43]">
                Berikan sandi ini ke penyewa. Sandi hanya ditampilkan sekali dan wajib diganti saat masuk.
              </p>
              <div className="flex items-center gap-2 rounded-lg border border-[#D9D4C7] bg-[#FBFAF7] pl-3 pr-1 py-1">
                <code className="flex-1 font-mono text-[15px] tracking-wide text-[#112A1C] select-all break-all">{resetTarget.password}</code>
                <button
                  type="button"
                  className={btn.ghost + ' h-8'}
                  onClick={() =>
                    navigator.clipboard?.writeText(resetTarget.password).then(
                      () => notify('Sandi disalin.'),
                      () => notify('Gagal menyalin, salin manual.')
                    )
                  }
                >
                  Salin
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[13.5px] text-[#3F4A43]">
              Sandi lama langsung tidak berlaku. Penyewa harus masuk dengan sandi sementara yang dibuat setelah ini.
            </p>
          )}
        </Modal>
      )}

      {detail && (
        <TenantDetailModal
          tenantId={detail.tenantId}
          notify={notify}
          onClose={() => setDetail(null)}
          // Status deposit & data profil tampil di tabel, jadi dimuat ulang setelah ada perubahan.
          onChanged={fetchData}
          onMove={(occ) => openAction('move', occ)}
          onCheckout={(occ) => openAction('checkout', occ)}
          onResetPassword={(t) => {
            setDetail(null);
            setResetTarget({ id: t.id, name: t.name });
          }}
        />
      )}
    </>
  );
}
