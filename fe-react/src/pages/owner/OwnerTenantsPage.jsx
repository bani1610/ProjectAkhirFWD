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

const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const filterField = `h-10 rounded-md border border-[#CFC9BC] bg-white px-3 text-sm text-[#112A1C] ${focusRing}`;

// Status reservasi dan hunian: titik warna + label.
const RESERVATION_STATUS = {
  paid: { label: 'DP dibayar', dot: 'bg-[#14532D]' },
  payment_conflict: { label: 'Perlu tindak lanjut', dot: 'bg-[#B42318]' },
  pending: { label: 'Menunggu pembayaran', dot: 'bg-[#C27803]' },
};
const OCCUPANCY_STATUS = {
  active: { label: 'Aktif', dot: 'bg-[#14532D]' },
  moved: { label: 'Pindah', dot: 'bg-[#C27803]' },
  ended: { label: 'Keluar', dot: 'bg-[#7A867E]' },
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

    if (mode === 'checkout') {
      setCheckoutForm({ end_date: new Date().toISOString().slice(0, 10) });
    }
  };

  const [onboardErrors, setOnboardErrors] = useState({});
  const [showTempPassword, setShowTempPassword] = useState(false);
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
  }, [notify, setOnboardForm, setMoveForm]);

  useEffect(() => {
    // Dijalankan lewat microtask: rule react-hooks/set-state-in-effect tidak bisa melihat bahwa setState di fungsi async ini baru jalan setelah await.
    Promise.resolve().then(fetchData);
  }, [fetchData]);

  const formatRp = (n) =>
    'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

  const handleOnboarding = async (e) => {
    e.preventDefault();
    setSaving(true);
    setOnboardErrors({});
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
      setShowTempPassword(false);
      await fetchData();
      setDrawerOpen(null);
      notify('Akun penyewa dibuat (wajib ganti password saat login pertama) & tagihan pertama langsung diterbitkan!');
    } catch (err) {
      const errors = err?.response?.data?.errors || {};
      setOnboardErrors(errors);
      notify(
        errors.phone?.[0] ||
          errors.emergency_phone?.[0] ||
          errors.room_id?.[0] ||
          err?.response?.data?.message ||
          'Gagal mendaftarkan & menempatkan penyewa.'
      );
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
    const paid = reservation.status === 'paid';
    const confirmation = paid
      ? `Batalkan reservasi Kamar ${reservation.room?.number}? DP yang sudah dibayar akan hangus.`
      : `Batalkan reservasi Kamar ${reservation.room?.number}? Kamar akan kembali tersedia.`;

    if (!window.confirm(confirmation)) return;

    try {
      const response = await api.post(`/owner/reservations/${reservation.id}/cancel`);
      await fetchData();
      notify(response.data?.message || 'Reservasi dibatalkan dan kamar kembali tersedia.');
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
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-[#E5E1D8] pb-6">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
            Penyewa dan manajemen hunian
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Tinjau reservasi DP, tempatkan penyewa, proses pindah kamar, dan pantau saldo kredit sewa.
          </p>
        </div>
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
      </header>

      {reservations.length > 0 && (
        <section aria-labelledby="reservasi-kamar" className="mt-8">
          <h2 id="reservasi-kamar" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Reservasi kamar</h2>
          <p className="mt-1 text-sm text-[#6B766F]">DP yang sudah dibayar akan menjadi kredit pada tagihan sewa.</p>
          <ul className="mt-3 divide-y divide-[#E5E1D8] border-y border-[#E5E1D8]">
            {reservations.map((reservation) => {
              const status = RESERVATION_STATUS[reservation.status] ?? RESERVATION_STATUS.pending;
              return (
                <li
                  key={reservation.id}
                  className="grid gap-x-6 gap-y-3 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
                >
                  <article>
                    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                      <span className="font-semibold text-[#112A1C]">{reservation.guest_name}</span>
                      <span className="text-sm tabular-nums text-[#6B766F]">{reservation.guest_phone}</span>
                      <span className="inline-flex items-center gap-2 text-sm text-[#112A1C]">
                        <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                        {status.label}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-[#3F4A43]">
                      Kamar {reservation.room?.number}, {reservation.period_months} bulan, masuk{' '}
                      {formatDate(reservation.start_date)}. DP Rp500.000.
                    </p>
                    {reservation.status === 'payment_conflict' && (
                      <p className="mt-1 text-sm font-semibold text-[#B42318]">
                        Pembayaran diterima setelah reservasi berakhir; periksa dan tindak lanjuti secara manual.
                      </p>
                    )}
                    {reservation.status !== 'paid' && reservation.status !== 'payment_conflict' && (
                      <p className="mt-1 text-sm text-[#92400E]">
                        Kamar ditahan sampai {formatDate(reservation.expires_at)}
                      </p>
                    )}
                  </article>
                  {reservation.status === 'paid' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => openReservation(reservation)} className={btn.primary}>
                        Buat akun & tempatkan
                      </button>
                      <button type="button" onClick={() => cancelReservation(reservation)} className={btn.secondary}>
                        Batalkan (DP hangus)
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
              className={`${filterField} w-64`}
            />
            <label htmlFor="filter-status-penyewa" className="sr-only">Filter status hunian</label>
            <select
              id="filter-status-penyewa"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={filterField}
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="moved">Pindah Kamar</option>
              <option value="ended">Keluar (Nonaktif)</option>
            </select>
          </div>
        </div>

        <div className="relative mt-4 w-full overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-[#E5E1D8] text-left text-[#7A867E]">
                <th scope="col" className="px-3 py-3 font-medium">Penyewa</th>
                <th scope="col" className="px-3 py-3 font-medium">Pekerjaan dan kontak darurat</th>
                <th scope="col" className="px-3 py-3 font-medium">Kamar</th>
                <th scope="col" className="px-3 py-3 font-medium">Kredit sewa</th>
                <th scope="col" className="px-3 py-3 font-medium">Status</th>
                <th scope="col" className="px-3 py-3 font-medium">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E1D8] border-b border-[#E5E1D8]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[#4B5850]">
                    Memuat data penghuni dan hunian...
                  </td>
                </tr>
              ) : filteredOccupancies.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[#7A867E]">
                    Belum ada data hunian yang sesuai filter.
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
                      className="cursor-pointer align-top hover:bg-[#FBFAF7]"
                    >
                      <td className="px-3 py-4">
                        <button
                          type="button"
                          onClick={() => setDetail({ tenantId: user.id || occ.user_id })}
                          className={`block cursor-pointer text-left font-semibold text-[#112A1C] hover:text-[#1B6B3A] hover:underline ${focusRing}`}
                        >
                          {user.name || occ.tenant_name}
                        </button>
                        <span className="mt-0.5 block text-xs tabular-nums text-[#7A867E]">
                          {user.phone || occ.tenant_phone}
                        </span>
                      </td>
                      <td className="px-3 py-4">
                        <span className={profile.occupation ? '' : 'text-[#7A867E]'}>
                          {profile.occupation || 'Belum diisi'}
                        </span>
                        {profile.emergency_name && (
                          <span className="mt-0.5 block text-xs text-[#7A867E]">
                            {profile.emergency_name} ({profile.emergency_relation}), {profile.emergency_phone}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-4">
                        <span className="font-semibold tabular-nums text-[#112A1C]">Kamar {roomNum}</span>
                        <span className="mt-0.5 block text-xs text-[#7A867E]">
                          {occ.status === 'active'
                            ? `Sejak ${formatDate(occ.start_date)}`
                            : `${formatDate(occ.start_date)} – ${formatDate(occ.end_date) || 'selesai'}`}
                        </span>
                      </td>
                      <td className="px-3 py-4">
                        <span className="block font-semibold tabular-nums text-[#112A1C]">
                          {formatRp(occ.rent_credit_balance)}
                        </span>
                        <span className="mt-0.5 block text-xs text-[#7A867E]">
                          Sisa DP/deposit yang siap mengurangi tagihan
                        </span>
                      </td>
                      <td className="px-3 py-4">
                        {status && (
                          <span className="inline-flex items-center gap-2 text-[#112A1C]">
                            <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />
                            {status.label}
                          </span>
                        )}
                      </td>
                      <td className="py-4 pl-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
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
      </section>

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
                  <input
                    id="ob-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    placeholder="08xxxxxxxxxx"
                    value={onboardForm.phone}
                    readOnly={Boolean(selectedReservation)}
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
                  <label htmlFor="ob-pw" className={field.label}>Sandi sementara</label>
                  <div className="relative">
                    <input
                      id="ob-pw"
                      type={showTempPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={onboardForm.temp_password}
                      onChange={(e) => setOnboardForm({ ...onboardForm, temp_password: e.target.value })}
                      className={`${field.input} pr-16`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-semibold text-[#14532D] hover:bg-[#EEF4EF]"
                    >
                      {showTempPassword ? 'Sembunyikan' : 'Lihat'}
                    </button>
                  </div>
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

            <div className="rounded-lg border border-[#E5E1D8] bg-[#FBFAF7] p-4">
              <p className="text-[13px] font-semibold text-[#112A1C]">
                DP / kredit sewa tersisa: {formatRp(selectedOcc.rent_credit_balance)}
              </p>
              <p className="mt-1 text-xs text-[#7A867E]">
                Sejak DP reservasi dialihkan menjadi kredit sewa, deposit tidak dicatat sebagai transaksi terpisah.
                Sisa kredit diselesaikan dengan penyewa saat akhir masa sewa.
              </p>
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
