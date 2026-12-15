import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';
import { panel, panelList, panelRow, panelBody } from '../../components/surface';
import { LoadingState } from '../../components/states';

const headingFont = "font-sans";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const fieldClass = `w-full rounded-md border border-[#7A867E] bg-white px-3 py-2 max-sm:min-h-11 text-sm max-sm:text-base text-[#112A1C] ${focusRing}`;
const labelClass = 'mb-1 block text-sm font-medium text-[#112A1C]';

export default function OwnerSettingsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [settings, setSettings] = useState({
    kost_name: '',
    kost_address: '',
    kost_whatsapp: '',
    bank_name: '',
    bank_account_number: '',
    bank_account_name: '',
    kost_rules: '',
  });
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchSettings = useCallback(async () => {
    try {
      const [rulesRes, settingsRes, notifRes] = await Promise.allSettled([
        api.get('/owner/house-rules'),
        api.get('/owner/settings'),
        api.get('/notifications'),
      ]);

      let merged = {};

      if (settingsRes.status === 'fulfilled') {
        const sData = settingsRes.value.data?.data || settingsRes.value.data?.settings || settingsRes.value.data;
        if (Array.isArray(sData)) {
          sData.forEach((row) => {
            if (row.setting_key) merged[row.setting_key] = row.setting_value || '';
          });
        } else if (sData && typeof sData === 'object') {
          merged = { ...merged, ...sData };
        }
      }

      if (rulesRes.status === 'fulfilled') {
        const rData = rulesRes.value.data?.data || rulesRes.value.data;
        if (typeof rData === 'string') {
          merged.kost_rules = rData;
        } else if (rData?.rules !== undefined) {
          merged.kost_rules = rData.rules;
        } else if (rData?.kost_rules !== undefined) {
          merged.kost_rules = rData.kost_rules;
        } else if (rData?.setting_value !== undefined) {
          merged.kost_rules = rData.setting_value;
        }
      }

      setSettings((prev) => ({ ...prev, ...merged }));

      if (notifRes.status === 'fulfilled') {
        const nList = notifRes.value.data?.data?.notifications || [];
        setLogs(Array.isArray(nList) ? nList : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(fetchSettings);
  }, [fetchSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      // Pengaturan dulu: hanya request ini yang punya validasi field, jadi gagal sebelum ada yang tersimpan.
      await api.put('/owner/settings', settings);
      // HouseRuleManagementController@update membutuhkan field `rules` (required|string|max:10000)
      await api.put('/owner/house-rules', { rules: settings.kost_rules });
      notify('Pengaturan kost disimpan.');
    } catch (err) {
      const firstErr = Object.values(err?.response?.data?.errors || {}).flat()[0];
      setFormError(firstErr || err?.response?.data?.message || 'Pengaturan belum tersimpan. Periksa koneksi, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <header className="page-hero">
        <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
          Pengaturan kost
        </h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
          Kelola identitas kost, rekening tujuan transfer, dan peraturan kost.
        </p>
      </header>

      {loading ? (
        <div className={`mt-8 ${panel} ${panelBody}`}><LoadingState rows={4} label="Memuat pengaturan kost…" /></div>
      ) : (
        <div className="mt-8 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* Identitas, rekening, tata tertib */}
          <form onSubmit={handleSave}>
            <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Identitas, rekening, dan peraturan kost
            </h2>

            <div className={`mt-3 space-y-5 ${panel} ${panelBody}`}>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="set-nama" className={labelClass}>Nama kost</label>
                <input
                  id="set-nama"
                  type="text"
                  required
                  maxLength={100}
                  value={settings.kost_name}
                  onChange={(e) => setSettings({ ...settings, kost_name: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="set-alamat" className={labelClass}>Alamat kost</label>
                <input
                  id="set-alamat"
                  type="text"
                  maxLength={255}
                  value={settings.kost_address}
                  onChange={(e) => setSettings({ ...settings, kost_address: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="set-wa" className={labelClass}>Nomor WhatsApp kost</label>
                <input
                  id="set-wa"
                  type="tel"
                  inputMode="tel"
                  maxLength={15}
                  placeholder="08xxxxxxxxxx"
                  aria-describedby="set-wa-hint"
                  value={settings.kost_whatsapp ?? ''}
                  onChange={(e) => setSettings({ ...settings, kost_whatsapp: e.target.value })}
                  className={fieldClass}
                />
                <p id="set-wa-hint" className="mt-1 text-xs text-[#5F6B63]">
                  Dipakai tombol "Chat WhatsApp" di halaman depan. Pastikan nomor ini aktif di WhatsApp.
                </p>
              </div>
            </div>

            <fieldset className="space-y-4 border-t border-[#E5E1D8] pt-5">
              <legend className="pr-2 text-sm font-semibold text-[#112A1C]">Rekening tujuan transfer</legend>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="set-bank" className={labelClass}>Bank</label>
                  <input
                    id="set-bank"
                    type="text"
                    maxLength={50}
                    placeholder="Contoh: BCA"
                    value={settings.bank_name}
                    onChange={(e) => setSettings({ ...settings, bank_name: e.target.value })}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="set-rekening" className={labelClass}>Nomor rekening</label>
                  <input
                    id="set-rekening"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={30}
                    pattern="[0-9][0-9 \-]*"
                    title="Diawali angka; hanya angka, spasi, dan tanda hubung"
                    aria-describedby="set-rekening-hint"
                    value={settings.bank_account_number}
                    onChange={(e) => setSettings({ ...settings, bank_account_number: e.target.value })}
                    className={`${fieldClass} tabular-nums`}
                  />
                  <p id="set-rekening-hint" className="mt-1 text-xs text-[#5F6B63]">
                    Hanya angka, maksimal 30 karakter. Spasi dan tanda hubung boleh.
                  </p>
                </div>
                <div>
                  <label htmlFor="set-atas-nama" className={labelClass}>Atas nama</label>
                  <input
                    id="set-atas-nama"
                    type="text"
                    maxLength={100}
                    value={settings.bank_account_name}
                    onChange={(e) => setSettings({ ...settings, bank_account_name: e.target.value })}
                    className={fieldClass}
                  />
                </div>
              </div>
            </fieldset>

            <div className="border-t border-[#E5E1D8] pt-5">
              <label htmlFor="set-peraturan" className={labelClass}>
                Peraturan kost
              </label>
              <p className="mb-2 text-xs text-[#5F6B63]">Tampil di halaman Kamar saya milik penyewa.</p>
              <textarea
                id="set-peraturan"
                rows={6}
                required
                maxLength={10000}
                value={settings.kost_rules}
                onChange={(e) => setSettings({ ...settings, kost_rules: e.target.value })}
                className={fieldClass}
              />
            </div>

            {formError && (
              <p role="alert" className="border-l-4 border-[#B42318] bg-[#FDF1F0] px-4 py-3 text-sm text-[#B42318]">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className={`inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] h-10 px-4 text-sm font-semibold text-white transition hover:bg-[#0B331C] max-sm:min-h-11 disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`}
            >
              {saving ? 'Menyimpan…' : 'Simpan perubahan'}
            </button>
            </div>
          </form>

          {/* Notifikasi milik pemilik (GET /notifications), bukan log pengiriman pengingat. */}
          <section aria-labelledby="log-pengingat">
            <h2 id="log-pengingat" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Notifikasi terbaru
            </h2>
            {logs.length === 0 ? (
              <p className={`mt-3 ${panel} ${panelBody} text-sm text-[#5F6B63]`}>Belum ada notifikasi.</p>
            ) : (
              <ul className={`mt-3 ${panel} ${panelList}`}>
                {logs.map((log) => (
                  <li key={log.id} className={panelRow}>
                    <p className="font-semibold text-[#112A1C]">{log.title}</p>
                    <p className="mt-0.5 text-xs text-[#5F6B63]">
                      {log.user?.name || log.recipient || 'Sistem'}
                    </p>
                    <p className="mt-1 text-sm text-[#4B5850]">{log.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
