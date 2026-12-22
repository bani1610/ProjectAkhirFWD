import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';
import ActionMenu from '../../components/owner/ActionMenu';
import TenantDetailModal from '../../components/owner/TenantDetailModal';
import MoveRequestsSection from '../../components/owner/MoveRequestsSection';
import { panel, panelList, panelRow } from '../../components/surface';
import { LoadingState } from '../../components/states';
import Modal from '../../components/owner/Modal';
import { btn, field } from '../../components/owner/modalStyles';
import { compressImage } from '../../lib/compressImage';
import FilterChips from '../../components/FilterChips';

// Tanggal lokal (WIB), bukan UTC: toISOString() mundur sehari sebelum pukul 07.00.
const todayLocal = () => new Date().toLocaleDateString('en-CA');
const emptyOnboard = () => ({
  name: '',
  phone: '',
  occupation: '',
  temp_password: '',
  emergency_name: '',
  emergency_relation: 'Ibu',
  emergency_phone: '',
  room_id: '',
  start_date: todayLocal(),
  period_months: 1,
  reservation_id: '',
  photo: null,
});

const formatDateTime = (val) => {
  const d = new Date(val);
  if (!val || Number.isNaN(d.getTime())) return val || '';
  return `${d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB`;
};

const formatDate = (val) => {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const filterField = `h-10 max-sm:min-h-11 rounded-md border border-[#7A867E] bg-white px-3 text-sm max-sm:text-base text-[#112A1C] ${focusRing}`;

// Status reservasi dan hunian: titik warna + label.
const RESERVATION_STATUS = {
  paid: { label: 'DP dibayar', dot: 'bg-[#14532D]' },
  payment_conflict: { label: 'Perlu tindak lanjut', dot: 'bg-[#B42318]' },
  pending: { label: 'Menunggu pembayaran', dot: 'bg-[#C27803]' },
};
const OCCUPANCY_STATUS = {
  active: { label: 'Aktif', dot: 'bg-[#14532D]' },
  moved: { label: 'Pindah kamar', dot: 'bg-[#C27803]' },
  ended: { label: 'Sudah keluar', dot: 'bg-[#7A867E]' },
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
  const [cancelTarget, setCancelTarget] = useState(null); // { reservation, dp_action, reason }
  // Galat submit tampil di dalam dialog (role="alert"); toast hanya untuk pesan sukses.
  const [formError, setFormError] = useState('');
  const closeDrawer = () => {
    setFormError('');
    setDrawerOpen(null);
  };
  const closeReset = () => {
    setFormError('');
    setResetTarget(null);
  };
  // Kata sandi sementara menggantikan tombol yang sedang fokus: pindahkan fokus ke kata sandinya.
  const focusOnMount = useCallback((el) => el?.focus(), []);
  // Aksi dari modal detail: pakai baris tabel (berisi user & room) bila ada.
  const openAction = (mode, occ) => {
    setSelectedOcc(occupancies.find((o) => o.id === occ.id) || occ);
    setDetail(null);
    setDrawerOpen(mode);

    if (mode === 'checkout') {
      setCheckoutForm({ end_date: todayLocal(), credit_action: '' });
    }
  };

  const [onboardErrors, setOnboardErrors] = useState({});
  const [showTempPassword, setShowTempPassword] = useState(false);
  const [onboardForm, setOnboardForm] = useState(emptyOnboard);

  const [moveForm, setMoveForm] = useState({
    target_room_id: '',
    move_date: todayLocal(),
    note: '',
  });

  const [checkoutForm, setCheckoutForm] = useState({
    end_date: todayLocal(),
    credit_action: '',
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
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal memuat data penyewa.');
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

  // Pilihan tersimpan bisa menunjuk kamar yang baru saja terisi: pakai hanya kalau masih kosong.
  const pickVacant = (id) =>
    vacantRooms.some((r) => String(r.id) === String(id)) ? id : vacantRooms[0]?.id ?? '';
  const onboardRoomId = selectedReservation ? onboardForm.room_id : pickVacant(onboardForm.room_id);
  const moveTargetId = pickVacant(moveForm.target_room_id);

  const handleOnboarding = async (e) => {
    e.preventDefault();
    setSaving(true);
    setOnboardErrors({});
    setFormError('');
    try {
      const fd = new FormData();
      fd.append('name', onboardForm.name);
      fd.append('phone', onboardForm.phone);
      fd.append('occupation', onboardForm.occupation);
      fd.append('password', onboardForm.temp_password);
      fd.append('emergency_name', onboardForm.emergency_name);
      fd.append('emergency_relation', onboardForm.emergency_relation);
      fd.append('emergency_phone', onboardForm.emergency_phone);
      fd.append('room_id', onboardRoomId);
      fd.append('start_date', onboardForm.start_date);
      fd.append('next_period_months', onboardForm.period_months);
      if (onboardForm.reservation_id) fd.append('reservation_id', onboardForm.reservation_id);
      if (onboardForm.photo) fd.append('photo', await compressImage(onboardForm.photo));

      await api.post('/owner/occupancies', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setOnboardForm(emptyOnboard());
      setSelectedReservation(null);
      setShowTempPassword(false);
      await fetchData();
      closeDrawer();
      notify('Akun penyewa dibuat dan tagihan pertama terbit. Penyewa wajib mengganti kata sandi saat pertama masuk.');
    } catch (err) {
      const errors = err?.response?.data?.errors || {};
      setOnboardErrors(errors);
      setFormError(
        errors.phone?.[0] ||
          errors.emergency_phone?.[0] ||
          errors.room_id?.[0] ||
          err?.response?.data?.message ||
          'Penyewa belum terdaftar. Periksa koneksi, lalu coba lagi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleMoveRoom = async (e) => {
    e.preventDefault();
    if (!selectedOcc) return;
    setSaving(true);
    setFormError('');
    try {
      await api.post(`/owner/occupancies/${selectedOcc.id}/move`, {
        room_id: Number(moveTargetId),
        start_date: moveForm.move_date,
        note: moveForm.note,
      });
      await fetchData();
      closeDrawer();
      notify('Penyewa dipindahkan. Tarif kamar baru berlaku mulai periode tagihan berikutnya.');
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Penyewa belum dipindahkan. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (!selectedOcc) return;
    setSaving(true);
    setFormError('');
    try {
      await api.post(`/owner/occupancies/${selectedOcc.id}/checkout`, {
        end_date: checkoutForm.end_date,
        ...(checkoutForm.credit_action && { credit_action: checkoutForm.credit_action }),
      });
      await fetchData();
      closeDrawer();
      notify('Sewa diakhiri. Kamar kembali kosong dan akun penyewa dinonaktifkan.');
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Sewa belum diakhiri. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const confirmResetPassword = async () => {
    setSaving(true);
    setFormError('');
    try {
      const res = await api.post(`/owner/tenants/${resetTarget.id}/reset-password`);
      const password = res.data?.data?.temporary_password || res.data?.temporary_password;
      if (password) {
        setResetTarget({ ...resetTarget, password });
      } else {
        closeReset();
        notify(`Kata sandi ${resetTarget.name} sudah diatur ulang.`);
      }
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Kata sandi belum diatur ulang. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const openReservation = (reservation) => {
    setSelectedReservation(reservation);
    setOnboardErrors({});
    setOnboardForm({
      ...emptyOnboard(),
      name: reservation.guest_name,
      phone: reservation.guest_phone,
      room_id: String(reservation.room_id),
      start_date: reservation.start_date?.slice(0, 10) || todayLocal(),
      period_months: reservation.period_months,
      reservation_id: String(reservation.id),
    });
    setDrawerOpen('onboarding');
  };

  const cancelReservation = async (reservation) => {
    // Reservasi berbayar: pemilik wajib memutuskan nasib DP lewat dialog, bukan sekadar konfirmasi.
    if (reservation.status === 'paid') {
      setFormError('');
      setCancelTarget({ reservation, dp_action: '', reason: '' });
      return;
    }

    if (!window.confirm(`Batalkan reservasi kamar ${reservation.room?.number}? Kamar akan kembali tersedia.`)) return;

    try {
      const response = await api.post(`/owner/reservations/${reservation.id}/cancel`);
      await fetchData();
      notify(response.data?.message || 'Reservasi dibatalkan dan kamar kembali tersedia.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal membatalkan reservasi.');
    }
  };

  const confirmCancelPaid = async () => {
    const { reservation, dp_action, reason } = cancelTarget;
    setSaving(true);
    setFormError('');
    try {
      const response = await api.post(`/owner/reservations/${reservation.id}/cancel`, {
        dp_action,
        ...(reason.trim() && { reason: reason.trim() }),
      });
      setCancelTarget(null);
      await fetchData();
      notify(response.data?.message || 'Reservasi dibatalkan.');
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Reservasi belum dibatalkan. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const resolveConflict = async (reservation) => {
    if (!window.confirm(`Tutup konflik pembayaran ${reservation.guest_name}? Lakukan setelah DP Rp500.000 dikembalikan ke calon penyewa.`)) return;

    try {
      const response = await api.post(`/owner/reservations/${reservation.id}/resolve-conflict`);
      await fetchData();
      notify(response.data?.message || 'Konflik pembayaran ditutup.');
    } catch (err) {
      notify(err?.response?.data?.message || 'Gagal menutup konflik pembayaran.');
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
      <header className="flex flex-wrap items-end justify-between gap-5 page-hero">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Penyewa
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Tinjau reservasi DP, tempatkan penyewa, proses pindah kamar, dan pantau saldo sewa penyewa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            // Form selalu mulai kosong supaya data reservasi sebelumnya tidak terbawa.
            setSelectedReservation(null);
            setOnboardForm(emptyOnboard());
            setOnboardErrors({});
            setDrawerOpen('onboarding');
          }}
          className={btn.primary}
        >
          Tambah penyewa
        </button>
      </header>

      <MoveRequestsSection notify={notify} onChanged={() => { fetchData(); outlet.refreshCounts?.(); }} />

      {reservations.length > 0 && (
        <section aria-labelledby="reservasi-kamar" className="mt-8">
          <h2 id="reservasi-kamar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Reservasi kamar</h2>
          <p className="mt-1 text-sm text-[#5F6B63]">DP yang sudah dibayar otomatis memotong tagihan sewa pertama.</p>
          <ul className={`mt-3 ${panel} ${panelList}`}>
            {reservations.map((reservation) => {
              const status = RESERVATION_STATUS[reservation.status] ?? RESERVATION_STATUS.pending;
              return (
                <li
                  key={reservation.id}
                  className={`grid gap-x-6 gap-y-3 ${panelRow} md:grid-cols-[minmax(0,1fr)_auto] md:items-center`}
                >
                  <article>
                    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                      <span className="font-semibold text-[#112A1C]">{reservation.guest_name}</span>
                      <span className="text-sm tabular-nums text-[#4B5850]">{reservation.guest_phone}</span>
                      {reservation.guest_email && <span className="text-sm text-[#4B5850]">{reservation.guest_email}</span>}
                      <span className="inline-flex items-center gap-2 text-sm text-[#4B5850]">
                        <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                        {status.label}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-[#4B5850]">
                      Kamar {reservation.room?.number}, {reservation.period_months} bulan, masuk{' '}
                      {formatDate(reservation.start_date)}. DP Rp500.000.
                    </p>
                    {reservation.status === 'payment_conflict' && (
                      <p className="mt-1 text-sm font-semibold text-[#B42318]">
                        DP masuk setelah reservasi berakhir dan kamar mungkin sudah dilepas. Hubungi calon penyewa di nomor di atas untuk menindaklanjutinya.
                      </p>
                    )}
                    {reservation.status !== 'paid' && reservation.status !== 'payment_conflict' && (
                      <p className="mt-1 text-sm text-[#8A5300]">
                        Kamar ditahan sampai {formatDateTime(reservation.expires_at)}
                      </p>
                    )}
                  </article>
                  {reservation.status === 'paid' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => openReservation(reservation)} className={btn.primary}>
                        Buat akun dan tempatkan
                      </button>
                      <button type="button" onClick={() => cancelReservation(reservation)} className={btn.secondary}>
                        Batalkan reservasi
                      </button>
                    </div>
                  )}
                  {reservation.status === 'payment_conflict' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => resolveConflict(reservation)} className={btn.secondary}>
                        Tandai DP sudah dikembalikan
                      </button>
                    </div>
                  )}
                  {reservation.status === 'pending_payment' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => cancelReservation(reservation)} className={btn.secondary}>
                        Batalkan reservasi
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="daftar-penyewa" className="mt-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="daftar-penyewa" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Daftar penyewa</h2>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="cari-penyewa" className="sr-only">Cari penyewa</label>
            <input
              id="cari-penyewa"
              type="search"
              placeholder="Cari nama, nomor HP, atau kamar"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${filterField} w-full sm:w-80`}
            />
          </div>
        </div>
        <FilterChips
          label="Filter status penyewa"
          className="mt-4"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            ['active', 'Masih tinggal'],
            ['moved', 'Pindah kamar'],
            ['ended', 'Sudah keluar'],
            ['all', 'Semua'],
          ].map(([value, label]) => ({
            value,
            label,
            count: value === 'all' ? occupancies.length : occupancies.filter((o) => o.status === value).length,
          }))}
        />

        <p className="mt-2 hidden text-xs text-[#5F6B63] md:block lg:hidden">Geser tabel ke samping untuk melihat kolom lain.</p>
        <div className={`mt-2 overflow-hidden lg:mt-4 ${panel}`}>
        <div
          role="region"
          aria-labelledby="daftar-penyewa"
          tabIndex={0}
          className={`relative w-full overflow-x-auto ${focusRing}`}
        >
          {/* Di bawah md tiap baris tampil sebagai kartu bertumpuk agar tidak perlu digeser ke samping. */}
          <table className="w-full border-collapse text-sm max-md:block md:min-w-[52rem]">
            <thead className="max-md:hidden">
              <tr className="border-b border-[#E5E1D8] bg-[#F8F6F1] text-left text-[#5F6B63]">
                <th scope="col" className="py-3 pl-4 pr-3 font-medium sm:pl-5">Penyewa</th>
                <th scope="col" className="px-3 py-3 font-medium">Pekerjaan dan kontak darurat</th>
                <th scope="col" className="px-3 py-3 font-medium">Kamar</th>
                <th scope="col" className="px-3 py-3 font-medium">Saldo sewa</th>
                <th scope="col" className="px-3 py-3 font-medium">Status</th>
                <th scope="col" className="py-3 pl-3 pr-4 font-medium sm:pr-5 md:max-lg:sticky md:max-lg:right-0 md:max-lg:bg-[#F8F6F1] md:max-lg:shadow-[-6px_0_6px_-6px_rgba(17,42,28,0.2)]">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E1D8] max-md:block">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-5 max-md:block">
                    <LoadingState rows={5} label="Memuat data penyewa…" />
                  </td>
                </tr>
              ) : filteredOccupancies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[#5F6B63]">
                    Tidak ada penyewa yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredOccupancies.map((occ) => {
                  const user = occ.user || {};
                  const profile = user.tenant_profile || user.profile || occ.tenant_profile || {};
                  const roomNum = occ.room?.number || occ.room_number || '-';
                  const status = OCCUPANCY_STATUS[occ.status];

                  return (
                    <tr
                      key={occ.id}
                      onClick={() => setDetail({ tenantId: user.id || occ.user_id })}
                      className="cursor-pointer align-top hover:bg-[#FBFAF7] max-md:grid max-md:grid-cols-[minmax(0,1fr)_2.75rem] max-md:items-start max-md:gap-x-4 max-md:gap-y-2 max-md:px-4 max-md:py-4"
                    >
                      <td className="py-4 pl-4 pr-3 sm:pl-5 max-md:p-0 max-md:order-1">
                        <button
                          type="button"
                          onClick={() => setDetail({ tenantId: user.id || occ.user_id })}
                          className={`block cursor-pointer text-left font-semibold text-[#112A1C] hover:text-[#1B6B3A] hover:underline ${focusRing}`}
                        >
                          {user.name || occ.tenant_name}
                        </button>
                        <span className="mt-0.5 block text-xs tabular-nums text-[#5F6B63]">
                          {user.phone || occ.tenant_phone}
                        </span>
                      </td>
                      <td className="px-3 py-4 max-md:p-0 max-md:order-6 max-md:col-span-2">
                        {/* Di HP kepala tabel tersembunyi, jadi tiap nilai diberi label sendiri. */}
                        <span className={profile.occupation ? 'text-[#4B5850]' : 'text-[#5F6B63]'}>
                          <span className="text-xs text-[#5F6B63] md:hidden">Pekerjaan: </span>
                          {profile.occupation || 'Belum diisi'}
                        </span>
                        {profile.emergency_name && (
                          <span className="mt-0.5 block text-xs text-[#5F6B63]">
                            <span className="md:hidden">Kontak darurat: </span>
                            {profile.emergency_name} ({profile.emergency_relation}), {profile.emergency_phone}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-4 max-md:p-0 max-md:order-4 max-md:col-span-2">
                        <span className="font-semibold tabular-nums text-[#112A1C]">Kamar {roomNum}</span>
                        <span className="mt-0.5 block text-xs text-[#5F6B63]">
                          {occ.status === 'active'
                            ? `Sejak ${formatDate(occ.start_date)}`
                            : `${formatDate(occ.start_date)} – ${formatDate(occ.end_date) || 'selesai'}`}
                        </span>
                        {occ.status === 'active' && occ.next_period_months && (
                          <span className="mt-0.5 block text-xs text-[#5F6B63]">
                            Tagihan berikutnya: paket {occ.next_period_months} bulan
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-4 max-md:p-0 max-md:order-5 max-md:col-span-2">
                        <span className="block font-semibold tabular-nums text-[#112A1C]">
                          <span className="text-xs font-normal text-[#5F6B63] md:hidden">Saldo sewa: </span>
                          {formatRp(occ.rent_credit_balance)}
                        </span>
                        <span className="mt-0.5 block text-xs text-[#5F6B63] max-md:hidden">
                          Otomatis mengurangi tagihan berikutnya
                        </span>
                      </td>
                      <td className="px-3 py-4 max-md:p-0 max-md:order-3 max-md:col-span-2">
                        {status && (
                          <span className="inline-flex items-center gap-2 text-[#4B5850]">
                            <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                            {status.label}
                          </span>
                        )}
                      </td>
                      <td className="py-4 pl-2 pr-4 text-right sm:pr-5 md:max-lg:sticky md:max-lg:right-0 md:max-lg:has-[[aria-expanded=true]]:z-10 md:max-lg:bg-white md:max-lg:shadow-[-6px_0_6px_-6px_rgba(17,42,28,0.2)] max-md:p-0 max-md:order-2" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          label={`Aksi untuk ${user.name || occ.tenant_name}`}
                          items={[
                            { label: 'Lihat detail', onSelect: () => setDetail({ tenantId: user.id || occ.user_id }) },
                            { label: 'Pindah kamar', hidden: occ.status !== 'active', onSelect: () => openAction('move', occ) },
                            {
                              label: 'Atur ulang kata sandi',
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
      </section>

      {drawerOpen === 'onboarding' && (
        <Modal
          title={selectedReservation ? 'Tempatkan penyewa reservasi' : 'Tambah penyewa'}
          subtitle={selectedReservation ? 'DP reservasi akan otomatis mengurangi tagihan sewa.' : 'Akun dibuat dan tagihan pertama langsung terbit.'}
          size="lg"
          // Esc/klik latar hanya menutup selama belum ada isian yang diketik.
          dismissible={
            ![
              selectedReservation ? '' : onboardForm.name + onboardForm.phone,
              onboardForm.temp_password,
              onboardForm.occupation,
              onboardForm.emergency_name,
              onboardForm.emergency_phone,
            ].join('').trim() && !onboardForm.photo
          }
          error={formError}
          onClose={() => closeDrawer()}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => {
                setSelectedReservation(null);
                setOnboardForm(emptyOnboard());
                setOnboardErrors({});
                closeDrawer();
              }}>
                Batal
              </button>
              <button type="submit" form="onboard-form" className={btn.primary} disabled={saving || (!selectedReservation && vacantRooms.length === 0)}>
                {saving ? 'Menyimpan…' : 'Buat akun dan terbitkan tagihan'}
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
                  <input
                    id="ob-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    placeholder="08xxxxxxxxxx"
                    value={onboardForm.phone}
                    aria-invalid={Boolean(onboardErrors.phone)}
                    onChange={(e) => {
                      setOnboardForm({ ...onboardForm, phone: e.target.value });
                      if (onboardErrors.phone) setOnboardErrors({ ...onboardErrors, phone: null });
                    }}
                    className={`${field.input} ${onboardErrors.phone ? 'border-[#B42318]' : ''}`}
                  />
                  {onboardErrors.phone ? (
                    <p role="alert" className="text-xs font-semibold text-[#B42318]">
                      {onboardErrors.phone[0]}
                    </p>
                  ) : (
                    <p className={field.hint}>Dipakai penyewa untuk masuk.</p>
                  )}
                </div>
                <div>
                  <label htmlFor="ob-pw" className={field.label}>Kata sandi sementara</label>
                  <div className="relative">
                    <input
                      id="ob-pw"
                      type={showTempPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={onboardForm.temp_password}
                      onChange={(e) => setOnboardForm({ ...onboardForm, temp_password: e.target.value })}
                      className={`${field.input} pr-24`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempPassword((prev) => !prev)}
                      aria-pressed={showTempPassword}
                      className={`absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer rounded px-2 py-1 max-sm:min-h-11 text-xs font-semibold text-[#14532D] hover:bg-[#EEF4EF] ${focusRing}`}
                    >
                      {showTempPassword ? 'Sembunyikan' : 'Tampilkan'}
                    </button>
                  </div>
                  <p className={field.hint}>Minimal 8 karakter. Penyewa wajib menggantinya saat masuk pertama.</p>
                </div>
                <div>
                  <label htmlFor="ob-job" className={field.label}>Pekerjaan <span className="font-normal text-[#5F6B63]">(opsional)</span></label>
                  <input id="ob-job" type="text" value={onboardForm.occupation}
                    onChange={(e) => setOnboardForm({ ...onboardForm, occupation: e.target.value })} className={field.input} />
                </div>
                <div>
                  <label htmlFor="ob-photo" className={field.label}>
                    Foto penyewa <span className="font-normal text-[#5F6B63]">(opsional)</span>
                  </label>
                  <input id="ob-photo" type="file" accept="image/*"
                    onChange={(e) => setOnboardForm({ ...onboardForm, photo: e.target.files?.[0] || null })}
                    className="block w-full text-[13px] text-[#4B5850] file:mr-3 file:h-10 file:px-3 file:rounded-lg file:border file:border-[#D9D4C7] file:bg-white file:text-[13px] file:font-semibold file:text-[#112A1C] hover:file:bg-[#F6F4EE] file:cursor-pointer" />
                </div>
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-[14px] font-semibold text-[#112A1C] mb-3">Kontak darurat <span className="font-normal text-[#5F6B63]">(opsional)</span></legend>
              <p className={field.hint + ' -mt-2 mb-3'}>Kalau kosong, penyewa wajib mengisinya sendiri saat pertama masuk.</p>
              <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr] gap-4">
                <div>
                  <label htmlFor="ob-ename" className={field.label}>Nama</label>
                  <input id="ob-ename" type="text" value={onboardForm.emergency_name}
                    onChange={(e) => setOnboardForm({ ...onboardForm, emergency_name: e.target.value })} className={field.input} />
                </div>
                <div>
                  <label htmlFor="ob-erel" className={field.label}>Hubungan</label>
                  <input id="ob-erel" type="text" list="ob-erel-list" value={onboardForm.emergency_relation}
                    onChange={(e) => setOnboardForm({ ...onboardForm, emergency_relation: e.target.value })} className={field.input} />
                  <datalist id="ob-erel-list">
                    {['Ibu', 'Ayah', 'Kakak', 'Adik', 'Suami', 'Istri', 'Wali'].map((r) => <option key={r} value={r} />)}
                  </datalist>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="ob-ephone" className={field.label}>Nomor HP</label>
                  <input id="ob-ephone" type="tel" inputMode="numeric" placeholder="08xxxxxxxxxx" value={onboardForm.emergency_phone}
                    onChange={(e) => setOnboardForm({ ...onboardForm, emergency_phone: e.target.value })} className={field.input + ' sm:max-w-[50%]'} />
                </div>
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-[14px] font-semibold text-[#112A1C] mb-3">Kamar dan masa sewa</legend>
              {selectedReservation ? (
                <div className="rounded-xl border border-[#CFE0D4] bg-[#F0F7F2] p-4 text-[13px] text-[#14532D]">
                  <p className="font-semibold">Kamar {selectedReservation.room?.number} · {selectedReservation.period_months} bulan</p>
                  <p className="mt-1">Tanggal masuk: {formatDate(selectedReservation.start_date)} · DP reservasi: Rp500.000</p>
                  <p className="mt-1 text-[12px]">DP langsung memotong tagihan pertama. Kalau DP lebih besar, sisanya jadi saldo untuk tagihan berikutnya.</p>
                </div>
              ) : vacantRooms.length === 0 ? (
                <p className="rounded-lg bg-[#FEF6E7] text-[#8A5300] text-[13.5px] px-4 py-3">
                  Semua kamar sedang terisi. Kosongkan kamar dulu sebelum menambah penyewa.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="ob-room" className={field.label}>Kamar</label>
                    <select id="ob-room" required value={onboardRoomId}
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
            </fieldset>
          </form>
        </Modal>
      )}

      {drawerOpen === 'move' && selectedOcc && (
        <Modal
          title="Pindah kamar"
          subtitle={`${selectedOcc.user?.name || selectedOcc.tenant_name} · sekarang di kamar ${selectedOcc.room?.number || '-'}`}
          dismissible={!moveForm.note.trim()}
          error={formError}
          onClose={() => closeDrawer()}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => closeDrawer()}>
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
                  <select id="mv-room" required value={moveTargetId}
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
                  Catatan <span className="font-normal text-[#5F6B63]">(opsional)</span>
                </label>
                <textarea id="mv-note" rows={2} placeholder="Misalnya: selisih harga dibayar di tagihan berikutnya" value={moveForm.note}
                  onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })} className={field.textarea} />
              </div>
              <p className="text-[12.5px] text-[#5F6B63]">Tarif kamar baru berlaku mulai periode tagihan berikutnya.</p>
            </form>
          )}
        </Modal>
      )}

      {drawerOpen === 'checkout' && selectedOcc && (
        <Modal
          title="Akhiri sewa"
          subtitle={`${selectedOcc.user?.name || selectedOcc.tenant_name} · kamar ${selectedOcc.room?.number || '-'}`}
          error={formError}
          onClose={() => closeDrawer()}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => closeDrawer()}>
                Batal
              </button>
              <button
                type="submit"
                form="checkout-form"
                disabled={saving}
                className={btn.primary.replace('bg-[#14532D]', 'bg-[#B42318]').replace('hover:bg-[#0B331C]', 'hover:bg-[#912018]')}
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

            <div className="rounded-lg border border-[#E5E1D8] bg-[#FBFAF7] p-4">
              <p className="text-[13px] font-semibold text-[#112A1C]">
                Saldo sewa tersisa: {formatRp(selectedOcc.rent_credit_balance)}
              </p>
              <p className="mt-1 text-xs text-[#5F6B63]">
                DP reservasi masuk ke saldo sewa. Sisa saldo dicatat di riwayat deposit saat sewa diakhiri.
              </p>
            </div>

            {Number(selectedOcc.rent_credit_balance) > 0 && (
              <div>
                <label htmlFor="co-credit" className={field.label}>Sisa saldo sewa</label>
                <select id="co-credit" required value={checkoutForm.credit_action}
                  onChange={(e) => setCheckoutForm({ ...checkoutForm, credit_action: e.target.value })} className={field.input}>
                  <option value="">Pilih tindakan</option>
                  <option value="refund">Sudah dikembalikan ke penyewa</option>
                  <option value="forfeit">Hangus (tidak dikembalikan)</option>
                </select>
              </div>
            )}
          </form>
        </Modal>
      )}

      {cancelTarget && (
        <Modal
          title="Batalkan reservasi berbayar"
          subtitle={`${cancelTarget.reservation.guest_name} · kamar ${cancelTarget.reservation.room?.number}`}
          size="sm"
          dismissible={!cancelTarget.dp_action && !cancelTarget.reason}
          error={formError}
          onClose={() => { setCancelTarget(null); setFormError(''); }}
          footer={
            <>
              <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => { setCancelTarget(null); setFormError(''); }}>
                Kembali
              </button>
              <button
                type="button"
                className={btn.primary}
                onClick={confirmCancelPaid}
                disabled={saving || !cancelTarget.dp_action || (cancelTarget.dp_action === 'forfeit' && !cancelTarget.reason.trim())}
              >
                {saving ? 'Memproses…' : 'Batalkan reservasi'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-[13.5px] text-[#4B5850]">
              Calon penyewa sudah membayar DP {formatRp(cancelTarget.reservation.dp_amount)}. Tentukan nasib DP-nya sebelum reservasi dibatalkan.
            </p>
            <div>
              <label htmlFor="cancel-dp" className={field.label}>Nasib DP</label>
              <select id="cancel-dp" value={cancelTarget.dp_action}
                onChange={(e) => setCancelTarget({ ...cancelTarget, dp_action: e.target.value })} className={field.input}>
                <option value="">Pilih tindakan</option>
                <option value="refund">Kembalikan DP ke calon penyewa</option>
                <option value="forfeit">Hanguskan DP (calon penyewa yang membatalkan)</option>
              </select>
            </div>
            {cancelTarget.dp_action === 'forfeit' && (
              <div>
                <label htmlFor="cancel-reason" className={field.label}>Alasan DP hangus</label>
                <textarea id="cancel-reason" rows={3} maxLength={255} value={cancelTarget.reason}
                  onChange={(e) => setCancelTarget({ ...cancelTarget, reason: e.target.value })} className={field.input}
                  placeholder="Contoh: tamu tidak datang sampai tanggal mulai." />
              </div>
            )}
            {cancelTarget.dp_action === 'refund' && (
              <p className="text-xs text-[#5F6B63]">
                Aplikasi tidak memindahkan uang. Kembalikan DP ke calon penyewa lewat transfer setelah reservasi dibatalkan.
              </p>
            )}
          </div>
        </Modal>
      )}

      {resetTarget && (
        <Modal
          title={resetTarget.password ? 'Kata sandi sementara' : 'Atur ulang kata sandi?'}
          subtitle={resetTarget.name}
          size="sm"
          // Sandi sementara hanya tampil sekali: jangan tertutup tidak sengaja.
          dismissible={!resetTarget.password}
          error={formError}
          onClose={() => closeReset()}
          footer={
            resetTarget.password ? (
              <button type="button" className={btn.primary + ' ml-auto'} onClick={() => closeReset()}>
                Selesai
              </button>
            ) : (
              <>
                <button type="button" className={btn.secondary + ' ml-auto'} onClick={() => closeReset()}>
                  Batal
                </button>
                <button type="button" className={btn.primary} onClick={confirmResetPassword} disabled={saving}>
                  {saving ? 'Memproses…' : 'Atur ulang kata sandi'}
                </button>
              </>
            )
          }
        >
          {resetTarget.password ? (
            <div className="space-y-3">
              <p className="text-[13.5px] text-[#4B5850]">
                Berikan kata sandi ini ke penyewa. Kata sandi hanya ditampilkan sekali dan wajib diganti saat masuk.
              </p>
              <div className="flex items-center gap-2 rounded-lg border border-[#D9D4C7] bg-[#FBFAF7] pl-3 pr-1 py-1">
                <code ref={focusOnMount} tabIndex={-1} className="flex-1 rounded outline-offset-2 font-mono text-[15px] tracking-wide text-[#112A1C] select-all break-all">{resetTarget.password}</code>
                <button
                  type="button"
                  className={btn.ghost + ' h-8'}
                  onClick={() =>
                    navigator.clipboard?.writeText(resetTarget.password).then(
                      () => notify('Kata sandi disalin.'),
                      () => setFormError('Kata sandi belum tersalin. Salin secara manual.')
                    )
                  }
                >
                  Salin
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[13.5px] text-[#4B5850]">
              Kata sandi lama langsung tidak berlaku. Penyewa harus masuk dengan kata sandi sementara yang dibuat setelah ini.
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
