import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { login } from '../../services/auth'; // ← pakai service, bukan api langsung

export default function LoginPage() {
  const navigate = useNavigate();

  // Backend pakai phone + password, dan role ditentukan dari data user.
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);
  // Waktu (ms) sampai tombol Masuk boleh dipakai lagi setelah akun terkunci / dibatasi.
  const [lockedUntil, setLockedUntil] = useState(null);
  const forgotDialogRef = useRef(null);
  const forgotTriggerRef = useRef(null);

  // Dialog "Lupa kata sandi?": Esc menutup, Tab berputar di dalam, fokus kembali ke pemicu.
  useEffect(() => {
    if (!showForgotModal) return undefined;
    const trigger = forgotTriggerRef.current;
    const onKey = (e) => {
      if (e.key === 'Escape') setShowForgotModal(false);
      if (e.key !== 'Tab') return;
      const panel = forgotDialogRef.current;
      const items = panel.querySelectorAll('button');
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active) || active === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      trigger?.focus();
    };
  }, [showForgotModal]);

  useEffect(() => {
    if (!lockedUntil) return undefined;
    const timer = setTimeout(() => {
      setLockedUntil(null);
      setErrorMsg('');
    }, lockedUntil - Date.now());
    return () => clearTimeout(timer);
  }, [lockedUntil]);

  // Satu format pesan untuk kunci akun (423) dan pembatasan percobaan (429).
  const showLock = (reason, until) => {
    if (!(until > Date.now())) {
      setErrorMsg(`${reason} Tunggu beberapa menit, lalu coba lagi.`);
      return;
    }
    setLockedUntil(until);
    // Dibulatkan ke menit berikutnya agar jam yang tertulis tidak lebih awal dari saat tombol aktif lagi.
    const time = new Date(Math.ceil(until / 60000) * 60000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    setErrorMsg(`${reason} Coba lagi setelah pukul ${time}. Lupa kata sandi? Minta pemilik kost mengatur ulang.`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    try {
      // Panggil service login (sudah simpan token & user ke localStorage).
      const { user } = await login({ phone, password });

      // PRD F-AUTH-02: Penyewa WAJIB ganti password di login pertama / setelah reset owner.
      if (user.must_change_password) {
        navigate('/change-password');
        return;
      }

      // Redirect berdasarkan role dari backend.
      if (user.role === 'owner') {
        navigate('/owner/dashboard');
      } else {
        navigate('/penghuni/dashboard');
      }
    } catch (err) {
      const payload = err?.response?.data;
      const code = payload?.code;
      const meta = payload?.meta || {};

      // Handle error code spesifik dari AuthController.
      if (!err?.response) {
        setErrorMsg('Tidak dapat terhubung ke server. Periksa koneksi internet, lalu coba lagi.');
      } else if (code === 'ACCOUNT_LOCKED') {
        // shortcut: locked_until dikirim tanpa zona waktu ("Y-m-d H:i:s"), dibaca sebagai jam lokal
        // browser; minta backend kirim ISO 8601 ber-offset kalau pengguna bisa di luar zona server.
        showLock(
          'Akun dikunci sementara karena 5 kali salah memasukkan kata sandi.',
          Date.parse(String(meta.locked_until).replace(' ', 'T'))
        );
      } else if (code === 'TOO_MANY_REQUESTS') {
        showLock('Terlalu banyak percobaan masuk.', Date.now() + Number(meta.retry_after) * 1000);
      } else if (code === 'ACCOUNT_INACTIVE') {
        setErrorMsg('Akun ini dinonaktifkan. Hubungi pemilik kost untuk mengaktifkannya kembali.');
      } else {
        // Pesan backend untuk kode ini masih memakai kata "password"; pakai istilah UI.
        setErrorMsg(
          (code !== 'INVALID_CREDENTIALS' && payload?.message) ||
            'Nomor HP atau kata sandi salah. Setelah 5 kali salah, akun dikunci selama 15 menit.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#112A1C] flex flex-col lg:flex-row font-sans antialiased selection:bg-[#14532D] selection:text-white">
      {/* Left Panel */}
      <aside className="relative lg:w-[46%] xl:w-[44%] bg-[#14532D] text-white p-5 sm:p-12 lg:p-14 flex flex-col justify-between">
        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-3 group focus-visible:outline-white">
            <span className="h-10 w-10 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </span>
            <span className="font-sans text-2xl font-bold tracking-tight text-white">
              KostKuy
            </span>
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 px-3.5 text-xs font-semibold text-white transition focus-visible:outline-white"
          >
            <span>← Beranda</span>
          </Link>
        </div>

        {/* Di HP panel kiri hanya pita tipis: satu kalimat konteks, tanpa menghabiskan layar. */}
        <p className="relative z-10 mt-3 text-sm text-white/85 lg:hidden">
          Portal penyewa dan pemilik KostKuy: tagihan, pembayaran, dan keluhan dalam satu tempat.
        </p>

        {/* Center Editorial Copy */}
        <div className="relative z-10 hidden lg:block space-y-6">
          <p className="font-sans text-3xl sm:text-4xl xl:text-[42px] font-bold leading-[1.15] tracking-tight text-white">
            Tagihan, pembayaran, dan keluhan kost dalam satu tempat.
          </p>
          <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-md">
            Penyewa memantau tagihan dan kuitansi digital, pemilik mengelola kamar dan keluhan. Semuanya dari satu akun.
          </p>

        </div>

        {/* Footer */}
        <div className="relative z-10 hidden lg:flex items-center justify-between text-xs text-white/80 border-t border-white/10 pt-5">
          <span>© {new Date().getFullYear()} KostKuy</span>
        </div>
      </aside>

      {/* Right Form */}
      <main className="flex-1 flex items-start justify-center px-4 py-6 sm:p-10 lg:items-center lg:p-14">
        <div className="rise-in w-full max-w-115 bg-white rounded-2xl border border-[#E5E1D8] p-6 sm:p-10 shadow-[0_1px_2px_rgba(17,42,28,0.04),0_12px_32px_rgba(17,42,28,0.05)]">
          <div className="mb-6 sm:mb-7">
            <h1 className="font-sans text-2xl sm:text-[28px] font-bold text-[#112A1C] tracking-tight">
              Masuk ke akun Anda
            </h1>
            <p className="text-sm text-[#4B5850] mt-1">
              Gunakan nomor HP yang terdaftar di KostKuy.
            </p>
          </div>

          {errorMsg && (
            <div role="alert" className="mb-5 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Nomor HP */}
            <div>
              <label htmlFor="loginPhone" className="block text-sm font-medium text-[#112A1C] mb-1.5">
                Nomor HP
              </label>
              <input
                id="loginPhone"
                type="tel"
                required
                autoComplete="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setLockedUntil(null); // kunci berlaku per akun; nomor lain boleh mencoba
                }}
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-md border border-[#7A867E] bg-white px-4 py-3 tabular-nums text-base sm:text-sm text-[#112A1C] placeholder:text-[#5F6B63] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]"
              />
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="loginPassword" className="block text-sm font-medium text-[#112A1C]">
                  Kata sandi
                </label>
                <button
                  type="button"
                  ref={forgotTriggerRef}
                  onClick={() => setShowForgotModal(true)}
                  className="relative z-10 -my-3.5 py-3.5 text-xs font-semibold text-[#1B6B3A] hover:text-[#14532D] hover:underline cursor-pointer"
                >
                  Lupa kata sandi?
                </button>
              </div>
              <div className="relative">
                <input
                  id="loginPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-md border border-[#7A867E] bg-white px-4 py-3 pr-28 text-base sm:text-sm text-[#112A1C] placeholder:text-[#5F6B63] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2 py-3.5 text-xs font-bold text-[#4B5850] hover:text-[#14532D] cursor-pointer"
                >
                  {showPassword ? 'Sembunyikan' : 'Tampilkan'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || Boolean(lockedUntil)}
              className="w-full rounded-md bg-[#14532D] hover:bg-[#0B331C] disabled:opacity-60 text-white font-semibold text-sm py-3.5 px-6 cursor-pointer mt-2"
            >
              {loading ? 'Memeriksa akun…' : 'Masuk'}
            </button>
          </form>
        </div>
      </main>

      {/* Modal Informasi Lupa Kata Sandi (Sesuai Alur PRD F-AUTH-03) */}
      {showForgotModal && (
        <div
          className="fixed inset-0 z-50 bg-[#112A1C]/50 flex items-center justify-center p-4"
          onMouseDown={(e) => e.target === e.currentTarget && setShowForgotModal(false)}
        >
          <div ref={forgotDialogRef} role="dialog" aria-modal="true" aria-labelledby="forgot-title" className="w-full max-w-105 max-h-full overflow-y-auto bg-white rounded-2xl border border-[#E5E1D8] p-6 sm:p-7 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="forgot-title" className="font-sans text-xl font-bold text-[#112A1C]">
                  Lupa kata sandi?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                aria-label="Tutup"
                className="w-11 h-11 shrink-0 rounded-full border border-[#E5E1D8] text-[#112A1C] hover:bg-[#F8F6F1] cursor-pointer"
              >
                &times;
              </button>
            </div>

            <p className="text-sm text-[#4B5850] leading-relaxed">
              Demi keamanan akun, kata sandi hanya bisa diatur ulang oleh <strong className="text-[#112A1C]">pemilik kost</strong>.
            </p>

            <ol className="text-sm text-[#4B5850] space-y-2 bg-[#F8F6F1] border border-[#E5E1D8] rounded-md p-4 list-decimal list-inside">
              <li>Hubungi pemilik kost secara langsung atau lewat WhatsApp, lalu sebutkan <strong className="text-[#112A1C]">nomor HP dan nomor kamar</strong> Anda.</li>
              <li>Pemilik kost membuatkan <strong className="text-[#112A1C]">kata sandi sementara</strong> untuk Anda.</li>
              <li>Masuk dengan kata sandi sementara itu, lalu buat kata sandi baru saat diminta.</li>
            </ol>

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                autoFocus
                className="rounded-md bg-[#14532D] hover:bg-[#0B331C] text-white text-sm font-semibold px-5 py-3 cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
} 