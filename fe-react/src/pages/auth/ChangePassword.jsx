import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { changePassword, getCurrentUser } from '../../services/auth';

export default function ChangePasswordPage() {
    const navigate = useNavigate();
    const user = getCurrentUser(); // Ambil data user dari localStorage

    const [formData, setFormData] = useState({
        currentPassword: '',
        newPassword: '',
        newPasswordConfirmation: '',
        consentData: false, // Checkbox persetujuan UU PDP
    });

    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');

        // Validasi frontend
        if (formData.newPassword !== formData.newPasswordConfirmation) {
            setErrorMsg('Kata sandi baru dan ulangannya tidak sama. Ketik ulang keduanya.');
            return;
        }
        if (formData.newPassword.length < 8) {
            setErrorMsg('Kata sandi baru minimal 8 karakter.');
            return;
        }
        if (!formData.consentData) {
            setErrorMsg('Centang persetujuan penggunaan data pribadi untuk melanjutkan.');
            return;
        }

        setLoading(true);
        try {
            // Panggil service. Backend saat ini hanya butuh 3 field password.
            await changePassword({
                current_password: formData.currentPassword,
                new_password: formData.newPassword,
                new_password_confirmation: formData.newPasswordConfirmation,
                consent: formData.consentData,
            });

            // Redirect ke dashboard sesuai role
            navigate(user?.role === 'owner' ? '/owner/dashboard' : '/penghuni/dashboard');
        } catch (err) {
            const payload = err?.response?.data;

            // Handle error spesifik dari AuthController.php
            if (payload?.code === 'INVALID_CURRENT_PASSWORD') {
                setErrorMsg('Kata sandi sementara salah. Periksa lagi kata sandi dari pemilik kost.');
            } else {
                setErrorMsg(
                    payload?.message || 'Kata sandi gagal diubah. Tunggu sebentar, lalu coba lagi.'
                );
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#F8F6F1] flex items-start justify-center p-4 sm:items-center sm:p-6 font-sans">
            <div className="rise-in w-full max-w-120 bg-white rounded-2xl border border-[#E5E1D8] p-6 sm:p-8 shadow-[0_12px_32px_rgba(17,42,28,0.05)]">

                {/* Header */}
                <div className="mb-6">
                    <h1 className="font-sans text-2xl font-bold text-[#112A1C]">
                        Ganti kata sandi dan setujui penggunaan data
                    </h1>
                    <p className="text-sm text-[#4B5850] mt-1">
                        Halo, <strong>{user?.name || 'Pengguna'}</strong>. Demi keamanan akun, ganti kata sandi sementara Anda dulu. Langkah ini wajib sebelum bisa melanjutkan.
                    </p>
                </div>

                {/* Error Message */}
                {errorMsg && (
                    <div role="alert" className="mb-4 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
                        {errorMsg}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Password Lama */}
                    <div>
                        <label htmlFor="currentPassword" className="block text-sm font-medium text-[#112A1C] mb-1.5">
                            Kata sandi sementara
                        </label>
                        <input
                            id="currentPassword"
                            autoComplete="current-password"
                            type={showPassword ? 'text' : 'password'}
                            name="currentPassword"
                            required
                            value={formData.currentPassword}
                            onChange={handleChange}
                            placeholder="Kata sandi dari pemilik kost"
                            className="w-full rounded-md border border-[#7A867E] bg-white px-4 py-3 text-base sm:text-sm text-[#112A1C] placeholder:text-[#5F6B63] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]"
                        />
                    </div>

                    {/* Password Baru */}
                    <div>
                        <label htmlFor="newPassword" className="block text-sm font-medium text-[#112A1C] mb-1.5">
                            Kata sandi baru
                        </label>
                        <input
                            id="newPassword"
                            autoComplete="new-password"
                            type={showPassword ? 'text' : 'password'}
                            name="newPassword"
                            required
                            minLength={8}
                            value={formData.newPassword}
                            onChange={handleChange}
                            placeholder="Minimal 8 karakter"
                            className="w-full rounded-md border border-[#7A867E] bg-white px-4 py-3 text-base sm:text-sm text-[#112A1C] placeholder:text-[#5F6B63] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]"
                        />
                    </div>

                    {/* Konfirmasi Password Baru */}
                    <div>
                        <label htmlFor="newPasswordConfirmation" className="block text-sm font-medium text-[#112A1C] mb-1.5">
                            Ulangi kata sandi baru
                        </label>
                        <input
                            id="newPasswordConfirmation"
                            autoComplete="new-password"
                            type={showPassword ? 'text' : 'password'}
                            name="newPasswordConfirmation"
                            required
                            minLength={8}
                            value={formData.newPasswordConfirmation}
                            onChange={handleChange}
                            placeholder="Ketik ulang kata sandi baru"
                            className="w-full rounded-md border border-[#7A867E] bg-white px-4 py-3 text-base sm:text-sm text-[#112A1C] placeholder:text-[#5F6B63] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]"
                        />
                    </div>

                    {/* Toggle Show Password */}
                    <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-pressed={showPassword}
                        className="-my-2 py-3.5 text-xs font-bold text-[#1B6B3A] hover:underline cursor-pointer"
                    >
                        {showPassword ? 'Sembunyikan' : 'Tampilkan'} kata sandi
                    </button>

                    {/* Checkbox Persetujuan UU PDP */}
                    <div className="rounded-md bg-[#F8F6F1] border border-[#E5E1D8] p-4">
                        <label className="flex items-start gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                name="consentData"
                                checked={formData.consentData}
                                onChange={handleChange}
                                className="mt-0.5 h-4 w-4 rounded border-[#D3CEC2] accent-[#14532D] shrink-0"
                            />
                            <span className="text-xs text-[#4B5850] leading-relaxed">
                                <strong className="text-[#112A1C]">Persetujuan penggunaan data pribadi</strong>
                                <br />
                                Dengan mencentang kotak ini, saya menyetujui pengumpulan dan penggunaan data pribadi saya oleh KostKuy untuk keperluan pengelolaan hunian, penagihan sewa, dan komunikasi terkait kost, sesuai dengan Undang-Undang Pelindungan Data Pribadi (UU PDP).
                            </span>
                        </label>
                    </div>

                    {/* Tombol Submit */}
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full rounded-md bg-[#14532D] hover:bg-[#0B331C] disabled:opacity-60 text-white font-semibold text-sm py-3.5 cursor-pointer mt-2"
                    >
                        {loading ? 'Menyimpan…' : 'Simpan dan lanjutkan →'}
                    </button>
                </form>
            </div>
        </div>
    );
}