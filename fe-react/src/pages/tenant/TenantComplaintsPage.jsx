import { useState, useEffect } from 'react';
import { api, openFile } from '../../lib/api';
import { formatDate, getSafeApiError } from '../../lib/format';
import { isAuthenticated } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { LoadingState, ErrorState, EmptyState } from '../../components/states';

const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const primaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
const secondaryButton = `inline-flex cursor-pointer items-center justify-center rounded-md border border-[#CFC9BC] px-4 py-2 text-sm font-semibold text-[#112A1C] transition hover:bg-[#F1EDE3] ${focusRing}`;
const fieldClass = `w-full rounded-md border border-[#CFC9BC] bg-white px-3 py-2 text-sm text-[#112A1C] ${focusRing}`;
const labelClass = 'mb-1 block text-sm font-medium text-[#112A1C]';

// Status keluhan: titik warna + label.
const STATUS = {
  submitted: { text: 'Dikirim', dot: 'bg-[#7A867E]' },
  accepted: { text: 'Diterima', dot: 'bg-[#2F5D9E]' },
  in_progress: { text: 'Diproses', dot: 'bg-[#C27803]' },
  resolved: { text: 'Menunggu konfirmasi Anda', dot: 'bg-[#C27803]' },
  confirmed: { text: 'Selesai', dot: 'bg-[#14532D]' },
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
    setSubmitting(true);
    setActionError('');
    try {
      const fd = new FormData();
      fd.append('category', form.category);
      if (form.facility_id) fd.append('facility_id', form.facility_id);
      fd.append('urgency', form.urgency);
      fd.append('title', form.title);
      fd.append('description', form.description);
      Array.from(form.photos)
        .slice(0, 3)
        .forEach((file) => fd.append('photos[]', file));
      const res = await api.post('/tenant/complaints', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.data) {
        setComplaints((prev) => [res.data.data, ...prev]);
      }
      setShowForm(false);
      setForm({ category: 'damage', facility_id: '', urgency: 'normal', title: '', description: '', photos: [] });
    } catch (err) {
      setActionError(
        getSafeApiError(
          err,
          'Keluhan belum dapat dikirim. Pastikan melampirkan 1–3 foto berukuran maksimal 5 MB per foto.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmResolution = async (complaintId, isResolved) => {
    try {
      const res = await api.post(`/complaints/${complaintId}/transition`, {
        action: isResolved ? 'confirm' : 'reopen',
      });
      setComplaints((prev) => prev.map((c) => (c.id === complaintId ? res.data.data : c)));
    } catch (err) {
      alert(getSafeApiError(err, 'Status keluhan belum dapat diperbarui. Silakan coba lagi.'));
    }
  };

  const handleSendComment = async (complaintId) => {
    const body = (commentText[complaintId] || '').trim();
    if (!body) return;
    try {
      const res = await api.post(`/complaints/${complaintId}/comments`, { body });
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === complaintId ? { ...c, comments: [...(c.comments || []), res.data.data] } : c
        )
      );
      setCommentText((prev) => ({ ...prev, [complaintId]: '' }));
    } catch (err) {
      alert(getSafeApiError(err, 'Pesan belum dapat dikirim. Silakan coba lagi.'));
    }
  };

  useEffect(() => {
    const target = window.location.hash?.slice(1);
    if (!target) return;
    const element = document.getElementById(target);
    if (element) {
      setTimeout(() => element.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    }
  }, [complaints]);

  if (loading) {
    return <LoadingState message="Memuat daftar keluhan..." />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  }

  return (
    <div className="max-w-4xl">
      <header className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>Keluhan saya</h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
            Sampaikan kendala di kamar atau area bersama. Foto wajib dilampirkan (1–3 foto) agar pemilik lebih mudah
            membantu.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          aria-expanded={showForm}
          className={`${primaryButton} shrink-0`}
        >
          {showForm ? 'Tutup formulir' : 'Laporkan masalah'}
        </button>
      </header>

      {actionError && (
        <p role="alert" className="mt-6 border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
          {actionError}
        </p>
      )}

      {/* Formulir keluhan baru */}
      {showForm && (
        <form
          onSubmit={handleCreateComplaint}
          className="space-y-5 border-b border-[#E5E1D8] py-7"
        >
          <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>Laporkan masalah</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="keluhan-kategori" className={labelClass}>Kategori</label>
              <select
                id="keluhan-kategori"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={fieldClass}
              >
                <option value="damage">Kerusakan</option>
                <option value="facility_mismatch">Fasilitas tidak sesuai</option>
                <option value="cleanliness">Kebersihan</option>
                <option value="security">Keamanan</option>
                <option value="other">Lainnya</option>
              </select>
            </div>
            <div>
              <label htmlFor="keluhan-fasilitas" className={labelClass}>Fasilitas terkait</label>
              <select
                id="keluhan-fasilitas"
                value={form.facility_id}
                onChange={(e) => setForm({ ...form, facility_id: e.target.value })}
                className={fieldClass}
              >
                <option value="">Tidak ada / lainnya</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.scope === 'room' ? 'Kamar' : 'Bersama'})
                  </option>
                ))}
              </select>
            </div>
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
            <label htmlFor="keluhan-judul" className={labelClass}>Judul keluhan</label>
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
            <label htmlFor="keluhan-deskripsi" className={labelClass}>Deskripsi</label>
            <textarea
              id="keluhan-deskripsi"
              required
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Jelaskan kondisi atau kronologi kendalanya"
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
              onChange={(e) => setForm({ ...form, photos: e.target.files })}
              className={`${fieldClass} text-xs`}
            />
            <p className="mt-1 text-xs text-[#7A867E]">1–3 foto, maksimal 5 MB per foto.</p>
          </div>
          <button type="submit" disabled={submitting} className={primaryButton}>
            {submitting ? 'Mengirim...' : 'Kirim Laporan'}
          </button>
        </form>
      )}

      {/* Riwayat keluhan */}
      {complaints.length === 0 ? (
        <div className="mt-6">
          <EmptyState message="Belum ada keluhan. Klik tombol di atas untuk membuat keluhan baru." />
        </div>
      ) : (
        <ul className="divide-y divide-[#E5E1D8]">
          {complaints.map((c) => {
            const st = STATUS[c.status] || STATUS.submitted;
            return (
              <li key={c.id} id={`complaint-${c.id}`} className="scroll-mt-24 py-7">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                  {c.urgency === 'emergency' && (
                    <span className="font-semibold text-[#B42318]">Darurat</span>
                  )}
                  <span className="inline-flex items-center gap-2 text-[#112A1C]">
                    <span className={`size-2 rounded-full ${st.dot}`} aria-hidden="true" />
                    {st.text}
                  </span>
                  {c.facility_name && <span className="text-[#4B5850]">{c.facility_name}</span>}
                  <span className="text-[#7A867E] sm:ml-auto">{formatDate(c.created_at)}</span>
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
                          openFile(photo.url).catch(() => alert('Gagal membuka foto keluhan.'))
                        }
                        className="text-sm font-semibold text-[#1B6B3A] underline underline-offset-4"
                      >
                        Foto #{index + 1}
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
                    <p className="text-sm font-medium text-[#6B4300]">
                      Pemilik menandai keluhan ini Selesai. Apakah masalah sudah beres?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmResolution(c.id, true)}
                        className={primaryButton}
                      >
                        Masalah sudah beres
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmResolution(c.id, false)}
                        className={secondaryButton}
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
                          <span>{cm.body}</span>
                          {cm.created_at && (
                            <span className="ml-2 text-xs text-[#7A867E]">{formatDate(cm.created_at)}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={commentText[c.id] || ''}
                      onChange={(e) => setCommentText({ ...commentText, [c.id]: e.target.value })}
                      aria-label={`Balasan untuk keluhan ${c.title}`}
                      placeholder="Tulis balasan untuk pemilik"
                      className={`${fieldClass} flex-1`}
                    />
                    <button type="button" onClick={() => handleSendComment(c.id)} className={secondaryButton}>
                      Kirim
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
