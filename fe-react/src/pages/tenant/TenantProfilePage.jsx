import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { getSafeApiError } from '../../lib/format';
import { getCurrentUser, changePassword, logout } from '../../services/auth';
import { panel, panelBody } from '../../components/surface';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
// Teks 16px di ponsel agar iOS tidak memperbesar halaman saat kolom difokuskan.
const fieldClass = `w-full rounded-md border border-[#7A867E] bg-white px-3 py-2 text-base text-[#112A1C] md:text-sm ${focusRing}`;
const labelClass = 'mb-1 block text-sm font-medium text-[#112A1C]';

export default function TenantProfilePage() {
  const currentUser = getCurrentUser();

  const [profile, setProfile] = useState({
    name: currentUser?.name || '',
    phone: currentUser?.phone || '',
    occupation: '',
    emergency_name: '',
    emergency_relation: '',
    emergency_phone: '',
  });
  const [passwords, setPasswords] = useState({
    current_password: '',
    password: '',
    password_confirmation: '',
  });
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState(''); // 'success' | 'error'
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loadingPassword, setLoadingPassword] = useState(false);
  const navigate = useNavigate();
  const msgRef = useRef(null);

  // Pesan ada di atas halaman; di ponsel formulirnya jauh di bawah, jadi gulir ke pesannya.
  useEffect(() => {
    if (msg) msgRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [msg]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  useEffect(() => {
    api
      .get('/tenant/profile')
      .then((res) => {
        if (res.data?.data) setProfile((prev) => ({ ...prev, ...res.data.data }));
      })
      .catch((err) => {
        // Tampilkan error jika gagal load profil
        setMsg(getSafeApiError(err, 'Profil belum dapat dimuat. Silakan coba lagi.'));
        setMsgType('error');
      });
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMsg('');
    setMsgType('');
    setLoadingProfile(true);
    try {
      await api.put('/tenant/profile', {
        occupation: profile.occupation,
        emergency_name: profile.emergency_name,
        emergency_relation: profile.emergency_relation,
        emergency_phone: profile.emergency_phone,
      });
      if (currentUser?.profile_complete === false) {
        localStorage.setItem('auth_user', JSON.stringify({ ...currentUser, profile_complete: true }));
        navigate('/penghuni/dashboard', { replace: true });
        return;
      }
      setMsg('Profil dan kontak darurat berhasil disimpan.');
      setMsgType('success');
    } catch (err) {
      setMsg(
        getSafeApiError(err, 'Perubahan profil belum dapat disimpan. Periksa isian, lalu coba lagi.')
      );
      setMsgType('error');
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setMsg('');
    setMsgType('');

    if (passwords.password !== passwords.password_confirmation) {
      setMsg('Kata sandi baru dan ulangannya tidak sama. Ketik ulang keduanya.');
      setMsgType('error');
      return;
    }

    setLoadingPassword(true);
    try {
      await changePassword({
        current_password: passwords.current_password,
        new_password: passwords.password,
        new_password_confirmation: passwords.password_confirmation,
      });
      setMsg('Kata sandi berhasil diubah.');
      setMsgType('success');
      setPasswords({ current_password: '', password: '', password_confirmation: '' });
    } catch (err) {
      setMsg(
        getSafeApiError(err, 'Kata sandi belum dapat diubah. Periksa kata sandi saat ini, lalu coba lagi.')
      );
      setMsgType('error');
    } finally {
      setLoadingPassword(false);
    }
  };

  return (
    <div className="max-w-5xl">
      <header className="page-hero">
        <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
          Profil dan keamanan akun
        </h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
          Untuk mengubah nama atau nomor HP, hubungi pemilik kost.
        </p>
      </header>

      {currentUser?.profile_complete === false && (
        <p role="status" className="mt-6 border-l-4 border-[#8A5300] bg-[#FEF6E7] px-4 py-3 text-sm text-[#5C3800]">
          Lengkapi pekerjaan dan kontak darurat dulu sebelum memakai menu lain.
        </p>
      )}

      {/* Pesan hasil simpan, warna mengikuti jenisnya */}
      {msg && (
        <p
          ref={msgRef}
          role={msgType === 'error' ? 'alert' : 'status'}
          className={`mt-6 scroll-mt-24 border-l-4 px-4 py-3 text-sm ${
            msgType === 'success'
              ? 'border-[#14532D] bg-[#EEF4EF] text-[#112A1C]'
              : 'border-[#B42318] bg-[#FDF1F0] text-[#B42318]'
          }`}
        >
          {msg}
        </p>
      )}

      <div className="mt-8 grid gap-x-8 gap-y-10 lg:grid-cols-2">
        {/* Data diri dan kontak darurat */}
        <div>
          <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
            Data diri dan kontak darurat
          </h2>
        <form onSubmit={handleSaveProfile} className={`${panel} ${panelBody} mt-3 space-y-5`}>

          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[#5F6B63]">Nama lengkap</dt>
              <dd className="mt-0.5 font-semibold text-[#112A1C]">{profile.name || '-'}</dd>
            </div>
            <div>
              <dt className="text-[#5F6B63]">Nomor HP</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-[#112A1C]">{profile.phone || '-'}</dd>
            </div>
          </dl>

          <div>
            <label htmlFor="profil-pekerjaan" className={labelClass}>Pekerjaan</label>
            <input
              id="profil-pekerjaan"
              type="text"
              required
              value={profile.occupation}
              onChange={(e) => setProfile({ ...profile, occupation: e.target.value })}
              className={fieldClass}
            />
          </div>

          <fieldset className="space-y-4 border-t border-[#E5E1D8] pt-5">
            <legend className="pr-2 text-sm font-semibold text-[#112A1C]">Kontak darurat</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="darurat-nama" className={labelClass}>Nama</label>
                <input
                  id="darurat-nama"
                  type="text"
                  required
                  value={profile.emergency_name}
                  onChange={(e) => setProfile({ ...profile, emergency_name: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="darurat-hubungan" className={labelClass}>Hubungan</label>
                <input
                  id="darurat-hubungan"
                  type="text"
                  required
                  value={profile.emergency_relation}
                  onChange={(e) => setProfile({ ...profile, emergency_relation: e.target.value })}
                  className={fieldClass}
                />
              </div>
            </div>
            <div>
              <label htmlFor="darurat-telepon" className={labelClass}>Nomor HP</label>
              <input
                id="darurat-telepon"
                type="tel"
                required
                value={profile.emergency_phone}
                onChange={(e) => setProfile({ ...profile, emergency_phone: e.target.value })}
                className={`${fieldClass} tabular-nums`}
              />
            </div>
          </fieldset>

          <button type="submit" disabled={loadingProfile} className={primaryButton}>
            {loadingProfile ? 'Menyimpan…' : 'Simpan profil'}
          </button>
        </form>
        </div>

        {/* Ganti kata sandi */}
        <div>
            <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Ganti kata sandi</h2>
            <p className="mt-1 text-sm text-[#4B5850]">
              Gunakan kata sandi yang kuat dan tidak dipakai di akun lain. Minimal 8 karakter.
            </p>
        <form onSubmit={handleChangePassword} className={`${panel} ${panelBody} mt-3 space-y-5`}>
          <div>
            <label htmlFor="sandi-lama" className={labelClass}>Kata sandi saat ini</label>
            <input
              id="sandi-lama"
              type="password"
              required
              autoComplete="current-password"
              value={passwords.current_password}
              onChange={(e) => setPasswords({ ...passwords, current_password: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="sandi-baru" className={labelClass}>Kata sandi baru</label>
            <input
              id="sandi-baru"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={passwords.password}
              onChange={(e) => setPasswords({ ...passwords, password: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="sandi-konfirmasi" className={labelClass}>Ulangi kata sandi baru</label>
            <input
              id="sandi-konfirmasi"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={passwords.password_confirmation}
              onChange={(e) =>
                setPasswords({ ...passwords, password_confirmation: e.target.value })
              }
              className={fieldClass}
            />
          </div>
          <button type="submit" disabled={loadingPassword} className={primaryButton}>
            {loadingPassword ? 'Menyimpan…' : 'Ganti kata sandi'}
          </button>
        </form>
        </div>
      </div>

      {/* Di ponsel tombol Keluar pada navbar tersembunyi, jadi sediakan di sini. */}
      <div className="mt-10 border-t border-[#E5E1D8] pt-6 md:hidden">
        <button
          type="button"
          onClick={handleLogout}
          className={`inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] px-4 py-2 text-sm font-semibold text-[#B42318] transition hover:bg-[#FDF1F0] ${focusRing}`}
        >
          Keluar dari akun
        </button>
      </div>
    </div>
  );
}
