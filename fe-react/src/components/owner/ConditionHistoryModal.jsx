import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../lib/api';
import Modal from './Modal';
import { btn, field } from './modalStyles';

const CONDITIONS = [
  { value: 'good', label: 'Baik', dot: 'bg-[#14532D]', text: 'text-[#14532D]' },
  { value: 'fair', label: 'Kurang baik', dot: 'bg-[#C27803]', text: 'text-[#8A5300]' },
  { value: 'damaged', label: 'Rusak', dot: 'bg-[#B42318]', text: 'text-[#B42318]' },
];
const BY_VALUE = Object.fromEntries(CONDITIONS.map((c) => [c.value, c]));

const formatDateTime = (val) => {
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val || '';
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB';
};

/**
 * Riwayat kondisi satu fasilitas. `url` menunjuk endpoint kamar
 * (/owner/rooms/{room}/facilities/{facility}/condition-histories) atau
 * fasilitas bersama (/owner/shared-facilities/{facility}/condition-histories).
 */
export default function ConditionHistoryModal({ title, subtitle, url, notify, onClose, onSaved }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ condition_status: 'good', note: '' });

  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  });

  const load = useCallback(async () => {
    try {
      const res = await api.get(url);
      setItems(res.data?.data || []);
      setLoadError('');
    } catch (err) {
      setLoadError(err?.response?.data?.message || 'Riwayat kondisi gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.post(url, { condition_status: form.condition_status, note: form.note.trim() || null });
      setForm({ condition_status: 'good', note: '' });
      notifyRef.current('Kondisi fasilitas tercatat.');
      await load();
      onSaved?.();
    } catch (err) {
      setError(err?.response?.data?.message || 'Kondisi fasilitas belum tercatat. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const latest = items[0] && BY_VALUE[items[0].condition_status];

  return (
    <Modal
      title={title}
      subtitle={
        latest ? (
          <span className="inline-flex items-center gap-1.5">
            {subtitle && <>{subtitle} · </>}Kondisi terakhir:
            <span className={`font-semibold ${latest.text}`}>{latest.label}</span>
          </span>
        ) : (
          subtitle
        )
      }
      onClose={onClose}
      dismissible={!form.note.trim()}
      error={error}
    >
      <form onSubmit={handleSubmit} className="rounded-xl border border-[#D9D4C7] p-4 space-y-4">
        <fieldset>
          <legend className={field.label}>Kondisi saat ini</legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {CONDITIONS.map((c) => (
              <label
                key={c.value}
                className={`flex items-center justify-center gap-2 h-10 max-sm:min-h-11 rounded-lg border text-[13.5px] font-semibold cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-[#1B6B3A] ${
                  form.condition_status === c.value
                    ? 'border-[#14532D] bg-[#EEF5F0] text-[#112A1C]'
                    : 'border-[#D9D4C7] text-[#4B5850] hover:bg-[#F6F4EE]'
                }`}
              >
                <input
                  type="radio"
                  name="condition"
                  value={c.value}
                  checked={form.condition_status === c.value}
                  onChange={() => setForm({ ...form, condition_status: c.value })}
                  className="sr-only"
                />
                <span className={`w-2 h-2 rounded-full ${c.dot}`} aria-hidden="true" />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="ch-note" className={field.label}>
            Catatan <span className="font-normal text-[#5F6B63]">(opsional)</span>
          </label>
          <textarea
            id="ch-note"
            rows={2}
            maxLength={1000}
            placeholder="Misalnya: AC bocor, teknisi datang Kamis"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            className={field.textarea}
          />
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className={btn.primary}>
            {saving ? 'Menyimpan…' : 'Catat kondisi'}
          </button>
        </div>
      </form>

      <h3 className="text-[14px] font-semibold text-[#112A1C] mt-6 mb-3">Riwayat</h3>
      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Memuat riwayat">
          {[0, 1].map((i) => (
            <div key={i} className="skeleton h-12 rounded-lg" />
          ))}
        </div>
      ) : loadError ? (
        <div className="py-3">
          <p className="text-[13.5px] text-[#B42318]">{loadError}</p>
          <button type="button" className={btn.ghost + ' -ml-3 h-8 mt-1'} onClick={() => { setLoading(true); load(); }}>
            Coba lagi
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-[13.5px] text-[#5F6B63]">Belum ada catatan. Catat kondisi pertama di atas.</p>
      ) : (
        <ol className="relative ml-1.5 border-l border-[#E2DED3] space-y-5">
          {items.map((h) => {
            const c = BY_VALUE[h.condition_status];
            return (
              <li key={h.id} className="relative pl-5">
                <span className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${c?.dot || 'bg-[#C9C3B5]'}`} />
                <p className="text-[14px]">
                  <span className={`font-semibold ${c?.text || 'text-[#112A1C]'}`}>{c?.label || h.condition_status}</span>
                  <span className="text-[#5F6B63]"> · {formatDateTime(h.recorded_at)}</span>
                </p>
                {h.note && <p className="text-[13.5px] text-[#112A1C] mt-0.5">{h.note}</p>}
                <p className="text-[12.5px] text-[#5F6B63] mt-0.5">oleh {h.recorder?.name || 'sistem'}</p>
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}
