import { useState, useEffect, useCallback, useRef } from 'react';
import { api, openFile } from '../../lib/api';
import Modal from './Modal';
import { btn, field } from './modalStyles';

const DEPOSIT_TYPES = [
  { value: 'received', label: 'Diterima', hint: 'Uang deposit masuk dari penyewa.' },
  { value: 'deducted', label: 'Dipotong', hint: 'Sebagian dipakai, misalnya untuk biaya kerusakan.' },
  { value: 'refunded', label: 'Dikembalikan', hint: 'Deposit dikembalikan ke penyewa.' },
  { value: 'forfeited', label: 'Hangus', hint: 'Deposit tidak dikembalikan.' },
];
const DEPOSIT_LABEL = Object.fromEntries(DEPOSIT_TYPES.map((t) => [t.value, t.label]));
const OCC_STATUS = { active: 'Aktif', moved: 'Pindah kamar', ended: 'Sudah keluar' };

const today = () => new Date().toLocaleDateString('en-CA');
const formatRp = (n) => 'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);
const formatDate = (val) => {
  if (!val) return '';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

const PERSONAL = [
  ['name', 'Nama lengkap'],
  ['phone', 'Nomor HP'],
  ['occupation', 'Pekerjaan'],
];
const EMERGENCY = [
  ['emergency_name', 'Nama'],
  ['emergency_relation', 'Hubungan'],
  ['emergency_phone', 'Nomor HP'],
];
const PROFILE_KEYS = [...PERSONAL, ...EMERGENCY].map(([k]) => k);

const emptyDeposit = () => ({ type: 'received', amount: '', transaction_date: today(), note: '' });

/**
 * Detail penyewa dalam tab: profil, deposit hunian aktif, riwayat hunian.
 * Aksi hunian (pindah, akhiri, reset sandi) datang dari halaman lewat callback.
 */
export default function TenantDetailModal({ tenantId, notify, onClose, onChanged, onMove, onCheckout, onResetPassword }) {
  const [tenant, setTenant] = useState(null);
  const [history, setHistory] = useState([]);
  const [deposits, setDeposits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('profile');
  const [editing, setEditing] = useState(false);
  const [profileForm, setProfileForm] = useState({});
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositForm, setDepositForm] = useState(emptyDeposit);

  const occ = tenant?.active_occupancy;

  // notify dari halaman bisa berganti tiap render; lewat ref supaya load tidak dipanggil ulang.
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  });

  const load = useCallback(async () => {
    try {
      const [detailRes, historyRes] = await Promise.all([
        api.get(`/owner/tenants/${tenantId}`),
        api.get(`/owner/tenants/${tenantId}/history`),
      ]);
      const detail = detailRes.data?.data;
      setTenant(detail);
      setHistory(historyRes.data?.data || []);
      setProfileForm(Object.fromEntries(PROFILE_KEYS.map((k) => [k, detail?.[k] || ''])));
      const occId = detail?.active_occupancy?.id;
      setDeposits(occId ? (await api.get(`/owner/occupancies/${occId}/deposits`)).data?.data || [] : []);
      setLoadError('');
    } catch (err) {
      setLoadError(err?.response?.data?.message || 'Detail penyewa gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const run = async (request, successMsg, failMsg) => {
    setSaving(true);
    setError('');
    try {
      await request();
      notifyRef.current(successMsg);
      await load();
      onChanged?.();
      return true;
    } catch (err) {
      const data = err?.response?.data;
      const firstErr = data?.errors ? Object.values(data.errors).flat()[0] : null;
      setError(firstErr || data?.message || failMsg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(Object.entries(profileForm).map(([k, v]) => [k, v.trim()]));
    if (await run(() => api.put(`/owner/tenants/${tenantId}`, payload), 'Data penyewa tersimpan.', 'Data penyewa gagal disimpan.')) {
      setEditing(false);
    }
  };

  const toggleActive = () => {
    const next = !tenant.is_active;
    if (!next && !window.confirm(`Nonaktifkan akun ${tenant.name}? Penyewa langsung keluar dari aplikasi dan tidak bisa masuk lagi sampai diaktifkan.`)) return;
    run(
      () => api.patch(`/owner/tenants/${tenantId}/activation`, { is_active: next }),
      next ? 'Akun penyewa diaktifkan.' : 'Akun penyewa dinonaktifkan.',
      'Status akun gagal diubah.'
    );
  };

  const saveDeposit = async (e) => {
    e.preventDefault();
    const ok = await run(
      () =>
        api.post(`/owner/occupancies/${occ.id}/deposits`, {
          type: depositForm.type,
          amount: Number(depositForm.amount),
          transaction_date: depositForm.transaction_date,
          note: depositForm.note.trim() || null,
        }),
      'Transaksi deposit tercatat.',
      'Transaksi deposit gagal dicatat.'
    );
    if (ok) {
      setDepositForm(emptyDeposit());
      setDepositOpen(false);
    }
  };

  const noteRequired = depositForm.type === 'deducted' || depositForm.type === 'forfeited';

  const tabs = [
    { id: 'profile', label: 'Profil' },
    ...(occ ? [{ id: 'deposit', label: 'Saldo sewa' }] : []),
    { id: 'history', label: 'Riwayat hunian', count: history.length },
  ];

  const subtitle = tenant && (
    <span className="flex items-center gap-x-2 gap-y-1 flex-wrap">
      {occ ? (
        <span>
          Kamar {occ.room?.number}
          {occ.room?.room_type?.name ? ` · ${occ.room.room_type.name}` : ''} · sejak {formatDate(occ.start_date)}
          {occ.next_period_months ? ` · tagihan berikutnya paket ${occ.next_period_months} bulan` : ''}
        </span>
      ) : (
        <span>Tidak sedang menempati kamar</span>
      )}
      {!tenant.is_active && (
        <span className="px-2 py-0.5 rounded-md text-[11.5px] font-semibold bg-[#FEF3F2] text-[#B42318]">Akun nonaktif</span>
      )}
    </span>
  );

  // Footer mengikuti konteks: simpan/batal saat mengedit, aksi hunian di luar itu.
  let footer = null;
  if (editing) {
    footer = (
      <>
        <span className="text-[12.5px] text-[#5F6B63] mr-auto">Nomor HP baru juga dipakai penyewa untuk masuk.</span>
        <button type="button" className={btn.secondary} onClick={() => setEditing(false)} disabled={saving}>
          Batal
        </button>
        <button type="submit" form="tenant-profile-form" className={btn.primary} disabled={saving}>
          {saving ? 'Menyimpan…' : 'Simpan perubahan'}
        </button>
      </>
    );
  } else if (occ && tenant) {
    footer = (
      <>
        <button type="button" className={btn.danger} onClick={() => onCheckout(occ)}>
          Akhiri sewa
        </button>
        <span className="flex-1" />
        <button type="button" className={btn.ghost} onClick={() => onResetPassword(tenant)}>
          Atur ulang kata sandi
        </button>
        <button type="button" className={btn.secondary} onClick={() => onMove(occ)}>
          Pindah kamar
        </button>
      </>
    );
  }

  const tabBar = tenant && !editing && (
    <div role="group" aria-label="Bagian detail penyewa" className="flex gap-6 px-6 border-b border-[#ECE8DF]">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={tab === t.id}
          onClick={() => setTab(t.id)}
          className={`relative py-3 text-[13.5px] font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1B6B3A] ${
            tab === t.id ? 'text-[#112A1C]' : 'text-[#5F6B63] hover:text-[#112A1C]'
          }`}
        >
          {t.label}
          {t.count > 0 && <span className="ml-1.5 text-[12px] font-medium text-[#5F6B63]">{t.count}</span>}
          {tab === t.id && <span className="absolute left-0 right-0 -bottom-px h-0.5 bg-[#14532D] rounded-full" />}
        </button>
      ))}
    </div>
  );

  return (
    <Modal
      title={tenant ? tenant.name : 'Detail penyewa'}
      subtitle={subtitle}
      onClose={onClose}
      // Esc/klik latar hanya menutup selama belum ada perubahan profil yang diketik.
      dismissible={!editing || PROFILE_KEYS.every((k) => profileForm[k] === (tenant?.[k] || ''))}
      headerExtra={tabBar}
      error={error}
      footer={footer}
      size="lg"
    >
      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Memuat detail penyewa">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-12 rounded-lg" />
          ))}
        </div>
      ) : loadError ? (
        <div className="text-center py-8">
          <p className="text-[14px] text-[#112A1C] font-semibold">{loadError}</p>
          <p className="text-[13px] text-[#5F6B63] mt-1">Periksa koneksi lalu coba lagi.</p>
          <button type="button" className={btn.secondary + ' mt-4'} onClick={() => { setLoading(true); load(); }}>
            Coba lagi
          </button>
        </div>
      ) : editing ? (
        <form id="tenant-profile-form" onSubmit={saveProfile} className="space-y-6">
          {[['Data diri', PERSONAL], ['Kontak darurat', EMERGENCY]].map(([heading, fields]) => (
            <fieldset key={heading}>
              <legend className="text-[14px] font-semibold text-[#112A1C] mb-3">{heading}</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {fields.map(([key, label]) => (
                  <div key={key} className={key === 'name' || key === 'emergency_name' ? 'sm:col-span-2' : ''}>
                    <label htmlFor={`tp-${key}`} className={field.label}>{label}</label>
                    <input
                      id={`tp-${key}`}
                      type={key.endsWith('phone') ? 'tel' : 'text'}
                      inputMode={key.endsWith('phone') ? 'numeric' : undefined}
                      required={key === 'name' || key === 'phone'}
                      value={profileForm[key]}
                      onChange={(e) => setProfileForm({ ...profileForm, [key]: e.target.value })}
                      className={field.input}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
        </form>
      ) : tab === 'profile' ? (
        <div className="space-y-6">
          {[['Data diri', PERSONAL], ['Kontak darurat', EMERGENCY]].map(([heading, fields], i) => (
            <section key={heading}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[14px] font-semibold text-[#112A1C]">{heading}</h3>
                {i === 0 && (
                  <button type="button" className={btn.ghost + ' h-8 -mr-3'} onClick={() => setEditing(true)}>
                    Ubah data
                  </button>
                )}
              </div>
              <dl className="divide-y divide-[#F0EDE5] border-y border-[#F0EDE5]">
                {fields.map(([key, label]) => (
                  <div key={key} className="grid grid-cols-[150px_1fr] gap-4 py-2.5 text-[14px]">
                    <dt className="text-[#5F6B63]">{label}</dt>
                    <dd className={tenant[key] ? 'text-[#112A1C]' : 'text-[#5F6B63]'}>{tenant[key] || 'Belum diisi'}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}

          <section>
            <h3 className="text-[14px] font-semibold text-[#112A1C] mb-2">Akun</h3>
            <div className="flex items-center gap-4 rounded-xl border border-[#ECE8DF] px-4 py-3">
              <div className="flex-1 min-w-0">
                <p className="text-[14px] text-[#112A1C]">{tenant.is_active ? 'Akun aktif' : 'Akun nonaktif'}</p>
                <p className="text-[12.5px] text-[#5F6B63]">
                  {tenant.is_active ? 'Penyewa bisa masuk ke aplikasi.' : 'Penyewa tidak bisa masuk sampai akun diaktifkan.'}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleActive}
                disabled={saving}
                className={tenant.is_active ? btn.danger + ' h-9' : btn.primary + ' h-9'}
              >
                {tenant.is_active ? 'Nonaktifkan' : 'Aktifkan'}
              </button>
            </div>
            {tenant.photo_url && (
              <button
                type="button"
                className={btn.ghost + ' mt-2 -ml-3 h-8'}
                onClick={() => openFile(tenant.photo_url).catch(() => notifyRef.current('Foto gagal dibuka.'))}
              >
                Lihat foto penyewa
              </button>
            )}
          </section>
        </div>
      ) : tab === 'deposit' && occ ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-px rounded-xl overflow-hidden border border-[#ECE8DF] bg-[#ECE8DF]">
            <div className="bg-[#FBFAF7] px-4 py-3">
              <p className="text-[12.5px] text-[#5F6B63]">Saldo sewa</p>
              <p className="text-[18px] font-semibold text-[#112A1C] tabular-nums mt-0.5">{formatRp(occ.rent_credit_balance)}</p>
            </div>
            <div className="bg-[#FBFAF7] px-4 py-3">
              <p className="text-[12.5px] text-[#5F6B63]">Penggunaan</p>
              <p className="text-[13px] text-[#112A1C] mt-1">Otomatis mengurangi tagihan sewa berikutnya.</p>
            </div>
          </div>

          {depositOpen ? (
            <form onSubmit={saveDeposit} className="rounded-xl border border-[#D9D4C7] p-4 space-y-4">
              <fieldset>
                <legend className={field.label}>Jenis transaksi</legend>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {DEPOSIT_TYPES.map((t) => (
                    <label
                      key={t.value}
                      className={`flex items-center justify-center h-10 rounded-lg border text-[13.5px] font-semibold cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-[#1B6B3A] ${
                        depositForm.type === t.value
                          ? 'border-[#14532D] bg-[#EEF5F0] text-[#14532D]'
                          : 'border-[#D9D4C7] text-[#4B5850] hover:bg-[#F6F4EE]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="deposit-type"
                        value={t.value}
                        checked={depositForm.type === t.value}
                        onChange={() => setDepositForm({ ...depositForm, type: t.value })}
                        className="sr-only"
                      />
                      {t.label}
                    </label>
                  ))}
                </div>
                <p className={field.hint}>{DEPOSIT_TYPES.find((t) => t.value === depositForm.type)?.hint}</p>
              </fieldset>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="dp-amount" className={field.label}>Nominal</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-[#5F6B63]">Rp</span>
                    <input
                      id="dp-amount"
                      type="number"
                      inputMode="numeric"
                      required
                      min={1}
                      value={depositForm.amount}
                      onChange={(e) => setDepositForm({ ...depositForm, amount: e.target.value })}
                      className={field.input + ' pl-10 tabular-nums'}
                    />
                  </div>
                  {depositForm.type === 'received' && !depositForm.amount && (
                    <button
                      type="button"
                      className="mt-1 text-[12.5px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                      onClick={() => setDepositForm({ ...depositForm, amount: String(occ.deposit_amount) })}
                    >
                      Isi sesuai nominal deposit ({formatRp(occ.deposit_amount)})
                    </button>
                  )}
                </div>
                <div>
                  <label htmlFor="dp-date" className={field.label}>Tanggal</label>
                  <input
                    id="dp-date"
                    type="date"
                    required
                    max={today()}
                    value={depositForm.transaction_date}
                    onChange={(e) => setDepositForm({ ...depositForm, transaction_date: e.target.value })}
                    className={field.input}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="dp-note" className={field.label}>
                  Catatan {!noteRequired && <span className="font-normal text-[#5F6B63]">(opsional)</span>}
                </label>
                <textarea
                  id="dp-note"
                  rows={2}
                  required={noteRequired}
                  placeholder={noteRequired ? 'Tulis alasannya, misalnya: kaca jendela pecah' : ''}
                  value={depositForm.note}
                  onChange={(e) => setDepositForm({ ...depositForm, note: e.target.value })}
                  className={field.textarea}
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className={btn.secondary}
                  onClick={() => {
                    setDepositOpen(false);
                    setDepositForm(emptyDeposit());
                  }}
                >
                  Batal
                </button>
                <button type="submit" className={btn.primary} disabled={saving}>
                  {saving ? 'Menyimpan…' : 'Catat transaksi'}
                </button>
              </div>
            </form>
          ) : null}

          <section>
            <h3 className="text-[14px] font-semibold text-[#112A1C] mb-2">Riwayat deposit sebelumnya</h3>
            {deposits.length === 0 ? (
              <p className="text-[13.5px] text-[#5F6B63] py-3">
                Tidak ada transaksi deposit lama yang tercatat.
              </p>
            ) : (
              <ul className="divide-y divide-[#F0EDE5] border-y border-[#F0EDE5]">
                {deposits.map((d) => (
                  <li key={d.id} className="flex items-start gap-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] text-[#112A1C]">{DEPOSIT_LABEL[d.type] || d.type}</p>
                      <p className="text-[12.5px] text-[#5F6B63]">
                        {formatDate(d.transaction_date)}
                        {d.note && <> · {d.note}</>}
                      </p>
                    </div>
                    <p
                      className={`text-[14px] font-semibold tabular-nums ${
                        d.type === 'received' ? 'text-[#14532D]' : 'text-[#112A1C]'
                      }`}
                    >
                      {d.type === 'received' ? '+' : '−'}
                      {formatRp(d.amount)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : history.length === 0 ? (
        <p className="text-[13.5px] text-[#5F6B63] py-3">Penyewa ini belum pernah menempati kamar.</p>
      ) : (
        <ol className="relative ml-1.5 border-l border-[#E2DED3] space-y-5">
          {history.map((h) => (
            <li key={h.id} className="relative pl-5">
              <span
                className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${
                  h.status === 'active' ? 'bg-[#14532D]' : 'bg-[#C9C3B5]'
                }`}
              />
              <p className="text-[14px] text-[#112A1C]">
                Kamar {h.room?.number || '-'}
                <span className="text-[#5F6B63]"> · {OCC_STATUS[h.status] || h.status}</span>
              </p>
              <p className="text-[12.5px] text-[#5F6B63]">
                {formatDate(h.start_date)} – {h.end_date ? formatDate(h.end_date) : 'sekarang'}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
