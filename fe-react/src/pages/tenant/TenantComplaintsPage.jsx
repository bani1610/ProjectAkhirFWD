import { useState, useEffect, useRef } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDate, getSafeApiError } from '../../lib/format';
import { compressImage } from '../../lib/compressImage';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState, EmptyState } from '../../components/states';
import { panel, panelBody } from '../../components/surface';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] min-h-11 px-4 py-2 text-sm font-semibold text-white md:h-10 md:min-h-0 md:py-0 transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] min-h-11 px-4 py-2 text-sm font-semibold text-[#112A1C] transition md:h-10 md:min-h-0 md:py-0 hover:bg-[#F1EDE3] ${focusRing}`;
// Teks 16px di ponsel agar iOS tidak memperbesar halaman saat kolom difokuskan.
const fieldClass = `w-full rounded-md border border-[#7A867E] bg-white px-3 py-2 text-base text-[#112A1C] placeholder:text-[#5F6B63] md:text-sm ${focusRing}`;
const labelClass = 'mb-1 block text-sm font-medium text-[#112A1C]';

// Status keluhan: titik warna + label.
const STATUS = {
  submitted: { text: 'Dikirim', dot: 'bg-[#7A867E]' },
  accepted: { text: 'Diterima', dot: 'bg-[#2F5D9E]' },
  in_progress: { text: 'Sedang ditangani', dot: 'bg-[#2F5D9E]' },
  resolved: { text: 'Menunggu konfirmasi Anda', dot: 'bg-[#C27803]' },
  confirmed: { text: 'Selesai', dot: 'bg-[#14532D]' },
};

// AUDIT-018: komentar memakai tanggal + jam (WIB), bukan tanggal saja.
const formatDateTime = (val) => {
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  })} WIB`;
};

export default function TenantComplaintsPage() {
  const navigate = useNavigate();
  const [complaints, setComplaints] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    category: 'damage',
    facility_id: '',
    urgency: 'normal',
    title: '',
    description: '',
    photos: [],
  });
  const [commentText, setCommentText] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  // Galat per keluhan ditampilkan di dalam keluhannya, bukan lewat window.alert().
  const [itemError, setItemError] = useState({});
  // Pesan hasil (keluhan/balasan terkirim): terlihat untuk keluhan baru, sr-only untuk balasan.
  const [created, setCreated] = useState(false);
  const [liveMsg, setLiveMsg] = useState('');
  const createdRef = useRef(null);
  // Penjaga kirim ganda: ref agar ketukan kedua dalam tick yang sama ikut tertahan, state untuk menonaktifkan tombol.
  const busyRef = useRef(false);
  const [busyId, setBusyId] = useState(null);

  // Formulir hilang setelah terkirim; pindahkan fokus ke pesan hasilnya.
  useEffect(() => {
    if (created) createdRef.current?.focus();
  }, [created]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthenticated()) {
      navigate('/login', { replace: true });
      return;
    }

    api
      .get('/tenant/complaints')
      .then((res) => {
        setComplaints(res.data?.data?.complaints || []);
        setFacilities(res.data?.data?.facilities || []);
      })
      .catch((err) => {
        if (err?.response?.status === 401) {
          navigate('/login', { replace: true });
          return;
        }
        setError(getSafeApiError(err, 'Daftar keluhan belum dapat dimuat. Silakan coba lagi.'));
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  const handleCreateComplaint = async (e) => {
    e.preventDefault();
    if (submitting || busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    setActionError('');
    setCreated(false);
    const startedAt = Date.now();
    const finishCreated = () => {
      setShowForm(false);
      setCreated(true);
      setForm({ category: 'damage', facility_id: '', urgency: 'normal', title: '', description: '', photos: [] });
    };
    try {
      const photos = await Promise.all(Array.from(form.photos).slice(0, 3).map(compressImage));
      const fd = new FormData();
      fd.append('category', form.category);
      if (form.facility_id) fd.append('facility_id', form.facility_id);
      fd.append('urgency', form.urgency);
      fd.append('title', form.title);
      fd.append('description', form.description);
      photos.forEach((file) => fd.append('photos[]', file));
      const res = await api.post('/tenant/complaints', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.data) {
        setComplaints((prev) => [res.data.data, ...prev]);
      }
      finishCreated();
    } catch (err) {
      // Koneksi putus atau server lambat (tanpa jawaban 4xx): keluhan bisa saja sudah
      // tersimpan. Muat ulang daftar dan cek sebelum menyatakan gagal.
      const status = err?.response?.status;
      if (!status || status >= 500) {
        try {
          const res = await api.get('/tenant/complaints');
          const list = res.data?.data?.complaints || [];
          const saved = list.find(
            (c) =>
              c.title === form.title &&
              c.description === form.description &&
              new Date(c.created_at).getTime() >= startedAt - 60_000
          );
          if (saved) {
            setComplaints(list);
            finishCreated();
            return;
          }
        } catch {
          // Tetap tampilkan pesan gagal di bawah.
        }
      }
      setActionError(
        getSafeApiError(
          err,
          'Keluhan belum dapat dikirim. Pastikan melampirkan 1–3 foto berukuran maksimal 5 MB per foto.'
        )
      );
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const showItemError = (complaintId, text) =>
    setItemError((prev) => ({ ...prev, [complaintId]: text }));

  const runOnce = async (complaintId, action) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(complaintId);
    setLiveMsg('');
    try {
      await action();
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const handleConfirmResolution = (complaintId, isResolved) => runOnce(complaintId, async () => {
    showItemError(complaintId, '');
    try {
      const res = await api.post(`/complaints/${complaintId}/transition`, {
        action: isResolved ? 'confirm' : 'reopen',
      });
      setComplaints((prev) => prev.map((c) => (c.id === complaintId ? res.data.data : c)));
      setLiveMsg('Status keluhan diperbarui.');
    } catch (err) {
      showItemError(
        complaintId,
        getSafeApiError(err, 'Status keluhan belum dapat diperbarui. Periksa koneksi, lalu coba lagi.')
      );
    }
  });

  const handleSendComment = (complaintId) => runOnce(complaintId, async () => {
    const body = (commentText[complaintId] || '').trim();
    if (!body) return;
    showItemError(complaintId, '');
    try {
      const res = await api.post(`/complaints/${complaintId}/comments`, { body });
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === complaintId ? { ...c, comments: [...(c.comments || []), res.data.data] } : c
        )
      );
      setCommentText((prev) => ({ ...prev, [complaintId]: '' }));
      setLiveMsg('Balasan terkirim.');
    } catch (err) {
      showItemError(
        complaintId,
        getSafeApiError(err, 'Balasan belum terkirim. Periksa koneksi, lalu kirim ulang.')
      );
    }
  });

  useEffect(() => {
    const target = window.location.hash?.slice(1);
    if (!target) return;
    const element = document.getElementById(target);
    if (element) {
      setTimeout(() => element.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    }
  }, [complaints]);

  if (loading) {
    return <LoadingState />;
  }

  if (error) {
    return (
      <>
        <ErrorState message={error} />
        <button type="button" onClick={() => window.location.reload()} className={`${secondaryButton} mt-4`}>
          Muat ulang halaman
        </button>
      </>
    );
  }

  return (
    <div className="max-w-4xl">
      <header className="flex flex-col gap-4 page-hero sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>Keluhan saya</h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Sampaikan kendala di kamar atau area bersama. Foto wajib dilampirkan (1–3 foto) agar pemilik lebih mudah
            membantu.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowForm(!showForm);
            setCreated(false);
          }}
          aria-expanded={showForm}
          className={`${primaryButton} shrink-0`}
        >
          {showForm ? 'Tutup formulir' : 'Buat keluhan'}
        </button>
      </header>

      {created && (
        <p
          ref={createdRef}
          tabIndex={-1}
          role="status"
          className={`mt-6 border-l-4 border-[#14532D] bg-[#EEF4EF] px-4 py-3 text-sm text-[#112A1C] ${focusRing}`}
        >
          Keluhan terkirim. Pantau status dan tanggapan pemilik pada daftar di bawah.
        </p>
      )}
      <p role="status" className="sr-only">{liveMsg}</p>

      {/* Formulir keluhan baru */}
      {showForm && (
        <section className="mt-6">
        <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Keluhan baru</h2>
        <form
          onSubmit={handleCreateComplaint}
          className={`${panel} ${panelBody} mt-3 space-y-5`}
        >
          <div className={`grid gap-4 ${form.category === 'other' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
            <div>
              <label htmlFor="keluhan-kategori" className={labelClass}>Kategori</label>
              <select
                id="keluhan-kategori"
                value={form.category}
                // Kategori Lainnya tidak butuh fasilitas; pilihan lama dikosongkan.
                onChange={(e) =>
                  setForm({
                    ...form,
                    category: e.target.value,
                    facility_id: e.target.value === 'other' ? '' : form.facility_id,
                  })
                }
                className={fieldClass}
              >
                <option value="damage">Kerusakan</option>
                <option value="facility_mismatch">Fasilitas tidak sesuai</option>
                <option value="cleanliness">Kebersihan</option>
                <option value="security">Keamanan</option>
                <option value="other">Lainnya</option>
              </select>
            </div>
            {/* Server mewajibkan fasilitas kecuali kategori Lainnya, jadi field hanya muncul saat perlu. */}
            {form.category !== 'other' && (
            <div>
              <label htmlFor="keluhan-fasilitas" className={labelClass}>Apa yang bermasalah?</label>
              <select
                id="keluhan-fasilitas"
                required
                value={form.facility_id}
                onChange={(e) => setForm({ ...form, facility_id: e.target.value })}
                className={fieldClass}
              >
                <option value="" disabled>Pilih barang atau fasilitas</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.scope === 'room' ? 'Kamar' : 'Bersama'})
                  </option>
                ))}
              </select>
            </div>
            )}
            <div>
              <label htmlFor="keluhan-urgensi" className={labelClass}>Seberapa mendesak?</label>
              <select
                id="keluhan-urgensi"
                value={form.urgency}
                onChange={(e) => setForm({ ...form, urgency: e.target.value })}
                className={fieldClass}
              >
                <option value="normal">Biasa</option>
                <option value="emergency">Darurat (bocor, listrik mati, dll)</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="keluhan-judul" className={labelClass}>Judul keluhan (singkat)</label>
            <input
              id="keluhan-judul"
              type="text"
              required
              maxLength={150}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Contoh: Kipas angin berbunyi keras"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="keluhan-deskripsi" className={labelClass}>Ceritakan masalahnya</label>
            <textarea
              id="keluhan-deskripsi"
              required
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Contoh: Sejak kemarin malam kipas berbunyi keras di kecepatan 2 dan 3."
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="keluhan-foto" className={labelClass}>Foto (wajib, 1–3)</label>
            <input
              id="keluhan-foto"
              type="file"
              required
              multiple
              accept="image/*"
              aria-describedby="bantuan-keluhan-foto"
              onChange={(e) => setForm({ ...form, photos: e.target.files })}
              className={fieldClass}
            />
            <p id="bantuan-keluhan-foto" className="mt-1 text-xs text-[#5F6B63]">
              {form.photos.length > 0
                ? `${Math.min(form.photos.length, 3)} foto dipilih${form.photos.length > 3 ? ' (hanya 3 pertama yang dikirim)' : ''}.`
                : 'Foto langsung dari kamera HP boleh, ukurannya diperkecil otomatis.'}
            </p>
          </div>
          {/* Galat tepat di atas tombol kirim agar terlihat di ponsel. */}
          {actionError && (
            <p role="alert" className="border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
              {actionError}
            </p>
          )}
          <button type="submit" disabled={submitting} className={primaryButton}>
            {submitting ? 'Mengirim…' : 'Kirim keluhan'}
          </button>
        </form>
        </section>
      )}

      {/* Riwayat keluhan */}
      {complaints.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="Belum ada keluhan"
            text="Ada kendala di kamar atau area bersama? Pilih Buat keluhan di atas."
          />
        </div>
      ) : (
        <ul className="mt-6 space-y-4">
          {complaints.map((c) => {
            const st = STATUS[c.status] || STATUS.submitted;
            return (
              <li key={c.id} id={`complaint-${c.id}`} className={`${panel} ${panelBody} scroll-mt-24`}>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                  {c.urgency === 'emergency' && (
                    <span className="font-semibold text-[#B42318]">Darurat</span>
                  )}
                  <span className="inline-flex items-center gap-2 text-[#112A1C]">
                    <span className={`size-2 rounded-full ${st.dot}`} aria-hidden="true" />
                    {st.text}
                  </span>
                  {c.facility_name && <span className="text-[#4B5850]">{c.facility_name}</span>}
                  <span className="text-[#5F6B63] sm:ml-auto">{formatDate(c.created_at)}</span>
                </div>

                <h2 className={`${headingFont} mt-2 text-xl font-bold text-[#112A1C]`}>{c.title}</h2>
                <p className="mt-1 max-w-prose text-sm leading-relaxed text-[#4B5850]">{c.description}</p>
                {(c.photos || []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    {c.photos.map((photo, index) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() =>
                          openFile(photo.url).catch(() =>
                            showItemError(c.id, `Foto ${index + 1} belum dapat dibuka. Periksa koneksi, lalu coba lagi.`)
                          )
                        }
                        className={`min-h-11 cursor-pointer text-sm font-semibold text-[#1B6B3A] underline underline-offset-4 md:min-h-0 ${focusRing}`}
                      >
                        Lihat foto {index + 1}
                      </button>
                    ))}
                  </div>
                )}

                {c.action_taken && (
                  <p className="mt-4 max-w-prose border-l-4 border-[#14532D] bg-[#EEF4EF] px-4 py-3 text-sm text-[#112A1C]">
                    <strong>Tindakan perbaikan pemilik:</strong> {c.action_taken}
                  </p>
                )}

                {c.status === 'resolved' && (
                  <div className="mt-4 flex flex-col gap-3 border-l-4 border-[#C27803] bg-[#FBF4E4] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm font-medium text-[#8A5300]">
                      Pemilik menandai keluhan ini selesai. Apakah masalah sudah beres?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmResolution(c.id, true)}
                        disabled={busyId === c.id}
                        className={primaryButton}
                      >
                        Masalah sudah beres
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmResolution(c.id, false)}
                        disabled={busyId === c.id}
                        className={`${secondaryButton} disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        Belum beres
                      </button>
                    </div>
                  </div>
                )}

                {/* Diskusi dengan pemilik */}
                <div className="mt-5">
                  <h3 className="text-sm font-semibold text-[#112A1C]">Diskusi dengan pemilik</h3>
                  {(c.comments || []).length > 0 && (
                    <ul className="mt-2 space-y-2">
                      {c.comments.map((cm) => (
                        <li
                          key={cm.id}
                          className={`border-l-2 py-0.5 pl-3 text-sm text-[#112A1C] ${
                            cm.role === 'owner' ? 'border-[#14532D]' : 'border-[#CFC9BC]'
                          }`}
                        >
                          <span className="font-semibold">{cm.author}: </span>
                          <span className="break-words">{cm.body}</span>
                          {cm.created_at && (
                            <span className="block text-xs text-[#5F6B63]">{formatDateTime(cm.created_at)}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {itemError[c.id] && (
                    <p role="alert" className="mt-3 border-l-4 border-[#B42318] pl-3 text-sm text-[#B42318]">
                      {itemError[c.id]}
                    </p>
                  )}
                  {/* form agar tombol Enter/"kirim" di keyboard ponsel ikut mengirim balasan */}
                  <form
                    className="mt-3 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendComment(c.id);
                    }}
                  >
                    <input
                      type="text"
                      value={commentText[c.id] || ''}
                      onChange={(e) => setCommentText({ ...commentText, [c.id]: e.target.value })}
                      aria-label={`Balasan untuk keluhan ${c.title}`}
                      placeholder="Tulis balasan untuk pemilik"
                      className={`${fieldClass} flex-1`}
                    />
                    <button type="submit" disabled={busyId === c.id} className={primaryButton}>
                      {busyId === c.id ? 'Mengirim…' : 'Kirim'}
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
