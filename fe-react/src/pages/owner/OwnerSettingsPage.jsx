import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';

const headingFont = "font-['Fraunces',Georgia,serif]";
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]';
const fieldClass = `w-full rounded-md border border-[#CFC9BC] bg-white px-3 py-2 text-sm text-[#112A1C] ${focusRing}`;
const labelClass = 'mb-1 block text-sm font-medium text-[#112A1C]';

export default function OwnerSettingsPage() {
  const outlet = useOutletContext() || {};
  const notify = outlet.notify || ((m) => alert(m));

  const [settings, setSettings] = useState({
    kost_name: '',
    kost_address: '',
    bank_name: '',
    bank_account_number: '',
    bank_account_name: '',
    kost_rules: '',
  });
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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
    try {
      // HouseRuleManagementController@update membutuhkan field `rules` (required|string|max:10000)
      await api.put('/owner/house-rules', { rules: settings.kost_rules });
      await api.put('/owner/settings', settings).catch(() => null);
      notify('Peraturan kost berhasil disimpan!');
    } catch (err) {
      const firstErr = Object.values(err?.response?.data?.errors || {}).flat()[0];
      notify(firstErr || err?.response?.data?.message || 'Gagal menyimpan pengaturan kost.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <header className="border-b border-[#E5E1D8] pb-6">
        <h1 className={`${headingFont} text-3xl font-bold text-[#112A1C] sm:text-4xl`}>
          Pengaturan kost dan log pengingat
        </h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#4B5850]">
          Kelola rekening tujuan transfer, tata tertib kost, serta pantau antrean pengingat otomatis pukul 07.00 WIB.
        </p>
      </header>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#4B5850]">Memuat pengaturan kost...</div>
      ) : (
        <div className="mt-8 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* Identitas, rekening, tata tertib */}
          <form onSubmit={handleSave} className="space-y-5">
            <h2 className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Identitas, rekening, dan tata tertib
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="set-nama" className={labelClass}>Nama properti kost</label>
                <input
                  id="set-nama"
                  type="text"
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
                  value={settings.kost_address}
                  onChange={(e) => setSettings({ ...settings, kost_address: e.target.value })}
                  className={fieldClass}
                />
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
                    value={settings.bank_account_number}
                    onChange={(e) => setSettings({ ...settings, bank_account_number: e.target.value })}
                    className={`${fieldClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="set-atas-nama" className={labelClass}>Atas nama</label>
                  <input
                    id="set-atas-nama"
                    type="text"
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
              <p className="mb-2 text-xs text-[#7A867E]">Tampil di halaman Kamar Saya milik penghuni.</p>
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

            <button
              type="submit"
              disabled={saving}
              className={`inline-flex cursor-pointer items-center justify-center rounded-md bg-[#14532D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0B331C] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`}
            >
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </form>

          {/* Log pengingat otomatis */}
          <section aria-labelledby="log-pengingat" className="lg:border-l lg:border-[#E5E1D8] lg:pl-14">
            <h2 id="log-pengingat" className={`${headingFont} text-xl font-bold text-[#112A1C]`}>
              Log pengingat otomatis (07.00 WIB)
            </h2>
            {logs.length === 0 ? (
              <p className="mt-3 text-sm text-[#7A867E]">Belum ada log notifikasi atau pengingat tercatat.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E5E1D8] border-y border-[#E5E1D8]">
                {logs.map((log) => (
                  <li key={log.id} className="py-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="font-semibold text-[#112A1C]">{log.title}</span>
                      <span className="inline-flex shrink-0 items-center gap-2 text-sm text-[#112A1C]">
                        <span className="size-2 rounded-full bg-[#14532D]" aria-hidden="true" />
                        Terkirim
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#7A867E]">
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
