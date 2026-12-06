import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { getCurrentUser, changePassword, isAuthenticated } from '../../services/auth';
import { tenantService } from '../../services/tenant';
import { LoadingState } from '../../components/states';

export default function TenantProfilePage() {
  const navigate = useNavigate();
  const outletCtx = useOutletContext() || {};
  const currentUser = getCurrentUser();

  const [profile, setProfile] = useState({
    name: currentUser?.name || '',
    phone: currentUser?.phone || '',
    photo_path: currentUser?.photo_path || '',
    consented_at: currentUser?.consented_at || '',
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
  const [msgType, setMsgType] = useState('');
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [loadingPassword, setLoadingPassword] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true });
      return;
    }

    setLoadingPage(true);
    try {
      const payload = await tenantService.getProfile();
      if (payload) {
        const userObj = payload.user || payload;
        const profObj = payload.tenant_profile || payload.profile || payload;
        setProfile((prev) => ({
          ...prev,
          name: userObj.name ?? prev.name,
          phone: userObj.phone ?? prev.phone,
          photo_path: userObj.photo_path ?? prev.photo_path,
          consented_at: userObj.consented_at ?? prev.consented_at,
          occupation: profObj.occupation ?? prev.occupation,
          emergency_name: profObj.emergency_name ?? prev.emergency_name,
          emergency_relation: profObj.emergency_relation ?? prev.emergency_relation,
          emergency_phone: profObj.emergency_phone ?? prev.emergency_phone,
        }));
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        navigate('/login', { replace: true });
        return;
      }
      setMsg(err?.response?.data?.message || 'Gagal memuat profil penghuni.');
      setMsgType('error');
    } finally {
      setLoadingPage(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMsg('');
    setMsgType('');
    setLoadingProfile(true);
    try {
      await tenantService.updateProfile({
        occupation: profile.occupation,
        emergency_name: profile.emergency_name,
        emergency_relation: profile.emergency_relation,
        emergency_phone: profile.emergency_phone,
      });
      setMsg('Data pekerjaan & kontak darurat berhasil diperbarui.');
      setMsgType('success');
    } catch (err) {
      setMsg(
        err?.response?.data?.message ||
          'Gagal menyimpan perubahan profil. Silakan coba lagi.'
      );
      setMsgType('error');
    } finally {
      setLoadingProfile(false);
    }
  };

  const handlePhotoUpload = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setMsg('Ukuran foto diri maksimal 5 MB.');
      setMsgType('error');
      return;
    }
    setLoadingPhoto(true);
    setMsg('');
    try {
      const payload = await tenantService.uploadProfilePhoto(file);
      if (payload?.photo_path) {
        setProfile((prev) => ({ ...prev, photo_path: payload.photo_path }));
      }
      if (outletCtx.refreshShell) outletCtx.refreshShell();
      setMsg('Foto diri berhasil diperbarui.');
      setMsgType('success');
    } catch (err) {
      setMsg(err?.response?.data?.message || 'Gagal mengunggah foto diri.');
      setMsgType('error');
    } finally {
      setLoadingPhoto(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setMsg('');
    setMsgType('');

    // Ambil nilai dari state, atau fallback ke DOM input jika browser melakukan autofill
    const form = e.currentTarget;
    const currentPassword =
      passwords.current_password || form.elements.current_password?.value || '';
    const newPassword =
      passwords.password || form.elements.new_password?.value || '';
    const newPasswordConfirmation =
      passwords.password_confirmation ||
      form.elements.new_password_confirmation?.value ||
      '';

    if (!currentPassword) {
      setMsg('Password saat ini wajib diisi.');
      setMsgType('error');
      return;
    }

    if (newPassword !== newPasswordConfirmation) {
      setMsg('Konfirmasi password baru tidak cocok.');
      setMsgType('error');
      return;
    }

    setLoadingPassword(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: newPasswordConfirmation,
        consent: true,
      });
      setMsg('Password berhasil diubah.');
      setMsgType('success');
      setPasswords({ current_password: '', password: '', password_confirmation: '' });
      form.reset();
    } catch (err) {
      const payload = err?.response?.data;
      const firstValidationError = payload?.errors
        ? Object.values(payload.errors).flat()[0]
        : null;

      setMsg(
        firstValidationError ||
          payload?.message ||
          'Gagal mengubah password. Periksa password lama Anda.'
      );
      setMsgType('error');
    } finally {
      setLoadingPassword(false);
    }
  };

  if (loadingPage) {
    return <LoadingState message="Memuat profil penghuni..." />;
  }

  return (
    <>
      <section className="rounded-3xl bg-white border border-[#E5E1D8] p-6 sm:p-8 shadow-sm mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#1B6B3A]">
            <span className="h-0.5 w-4 rounded-full bg-[#F5A623]" />
            AKUN & PROFIL PENGHUNI
          </span>
          <h1 className="font-['Fraunces',Georgia,serif] text-2xl sm:text-3xl font-bold text-[#112A1C] mt-1">
            Profil & Keamanan Akun
          </h1>
          <p className="text-xs sm:text-sm text-[#4B5850] mt-1">
            Sesuai kebijakan KostKuy, perubahan Nama Lengkap dan Nomor HP hanya dapat dilakukan oleh Pemilik Kost.
          </p>
        </div>

        {/* Foto Diri (F-TEN-01) */}
        <div className="flex items-center gap-3.5 shrink-0">
          {profile.photo_path ? (
            <img
              src={profile.photo_path}
              alt={profile.name}
              className="h-14 w-14 rounded-2xl object-cover border border-[#E5E1D8]"
            />
          ) : (
            <div className="h-14 w-14 rounded-2xl bg-[#14532D] text-white font-['Fraunces',Georgia,serif] text-xl font-bold flex items-center justify-center">
              {(profile.name || 'P')[0]?.toUpperCase()}
            </div>
          )}
          <div>
            <label className="inline-block rounded-full bg-[#F1EDE3] hover:bg-[#E5E1D8] text-[#112A1C] font-bold text-xs px-3.5 py-2 cursor-pointer transition">
              {loadingPhoto ? 'Mengunggah...' : 'Ubah Foto Diri'}
              <input
                type="file"
                accept="image/jpeg,image/png"
                disabled={loadingPhoto}
                onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
            <p className="text-[10px] text-[#7A867E] mt-1">JPG/PNG · Maks. 5 MB</p>
          </div>
        </div>
      </section>

      {msg && (
        <div
          className={`mb-5 rounded-2xl border px-4 py-3 text-xs font-bold ${
            msgType === 'success'
              ? 'bg-[#E5F1EA] border-[#1B6B3A]/25 text-[#14532D]'
              : 'bg-[#FEE2E2] border-[#FCA5A5] text-[#B91C1C]'
          }`}
        >
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Data Diri & Kontak Darurat (F-TEN-01) */}
        <form
          onSubmit={handleSaveProfile}
          className="rounded-[22px] bg-white border border-[#E5E1D8] p-6 shadow-sm space-y-4"
        >
          <h2 className="font-['Fraunces',Georgia,serif] text-xl font-bold text-[#112A1C]">
            Data Penghuni & Kontak Darurat
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#7A867E] mb-1">
                Nama Lengkap (Terkunci)
              </label>
              <input
                type="text"
                readOnly
                value={profile.name}
                className="w-full rounded-xl border border-[#E5E1D8] bg-[#F1EDE3] px-3.5 py-2.5 text-sm text-[#4B5850] cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#7A867E] mb-1">
                Nomor HP Login (Terkunci)
              </label>
              <input
                type="text"
                readOnly
                value={profile.phone}
                className="w-full rounded-xl border border-[#E5E1D8] bg-[#F1EDE3] px-3.5 py-2.5 font-['JetBrains_Mono',monospace] text-sm text-[#4B5850] cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#112A1C] mb-1">Pekerjaan</label>
            <input
              type="text"
              required
              maxLength={100}
              value={profile.occupation}
              onChange={(e) => setProfile({ ...profile, occupation: e.target.value })}
              className="w-full rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="pt-2 border-t border-[#E5E1D8]">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#1B6B3A] mb-3">
              Kontak Darurat
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#112A1C] mb-1">Nama</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={profile.emergency_name}
                  onChange={(e) => setProfile({ ...profile, emergency_name: e.target.value })}
                  className="w-full rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#112A1C] mb-1">Hubungan</label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={profile.emergency_relation}
                  onChange={(e) => setProfile({ ...profile, emergency_relation: e.target.value })}
                  className="w-full rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#112A1C] mb-1">No. HP Darurat</label>
                <input
                  type="tel"
                  required
                  maxLength={20}
                  value={profile.emergency_phone}
                  onChange={(e) => setProfile({ ...profile, emergency_phone: e.target.value })}
                  className="w-full rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] px-3 py-2 font-['JetBrains_Mono',monospace] text-sm"
                />
              </div>
            </div>
          </div>

          {profile.consented_at && (
            <div className="rounded-xl bg-[#F8F6F1] border border-[#E5E1D8] px-3.5 py-2 text-[11px] text-[#4B5850]">
              Persetujuan penggunaan data pribadi (UU PDP) tercatat pada:{' '}
              <strong>{String(profile.consented_at).slice(0, 10)}</strong>
            </div>
          )}

          <button
            type="submit"
            disabled={loadingProfile}
            className="rounded-full bg-[#14532D] hover:bg-[#0B331C] text-white font-bold text-xs px-6 py-3 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loadingProfile ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
          </button>
        </form>

        {/* Ganti Password */}
        <form
          onSubmit={handleChangePassword}
          className="rounded-[22px] bg-white border border-[#E5E1D8] p-6 shadow-sm space-y-4 h-fit"
        >
          <h2 className="font-['Fraunces',Georgia,serif] text-xl font-bold text-[#112A1C]">
            Ganti Kata Sandi
          </h2>
          <p className="text-xs text-[#4B5850]">
            Wajib mengganti kata sandi sementara saat login pertama kali demi keamanan akun Anda.
          </p>
          <div>
            <label className="block text-xs font-bold text-[#112A1C] mb-1">Password Saat Ini</label>
            <input
              type="password"
              name="current_password"
              autoComplete="current-password"
              required
              value={passwords.current_password}
              onChange={(e) => setPasswords({ ...passwords, current_password: e.target.value })}
              className="w-full rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#112A1C] mb-1">Password Baru</label>
            <input
              type="password"
              name="new_password"
              autoComplete="new-password"
              required
              minLength={8}
              value={passwords.password}
              onChange={(e) => setPasswords({ ...passwords, password: e.target.value })}
              className="w-full rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#112A1C] mb-1">
              Konfirmasi Password Baru
            </label>
            <input
              type="password"
              name="new_password_confirmation"
              autoComplete="new-password"
              required
              minLength={8}
              value={passwords.password_confirmation}
              onChange={(e) =>
                setPasswords({ ...passwords, password_confirmation: e.target.value })
              }
              className="w-full rounded-xl border border-[#E5E1D8] bg-[#F8F6F1] px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loadingPassword}
            className="rounded-full bg-[#14532D] hover:bg-[#0B331C] text-white font-bold text-xs px-6 py-3 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loadingPassword ? 'Mengubah...' : 'Perbarui Kata Sandi'}
          </button>
        </form>
      </div>
    </>
  );
}
