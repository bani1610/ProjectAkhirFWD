import { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../../lib/api';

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
      <div className="flex items-end justify-between flex-wrap gap-5 pb-6.5 mb-7 border-b border-[#E5E1D8]">
        <div>
          <h1 className="font-['Fraunces',Georgia,serif] text-[32px] font-bold text-[#112A1C] leading-[1.15] tracking-tight">
            Pengaturan Kost & Log Pengingat
          </h1>
          <p className="text-[14.5px] text-[#4B5850] mt-1.5 max-w-155">
            Kelola rekening tujuan transfer, tata tertib kost, serta pantau antrean pengingat otomatis pukul 07.00 WIB.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#4B5850]">Memuat pengaturan kost...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5.5">
          {/* Form Settings */}
          <div className="bg-white border border-[#E5E1D8] rounded-2xl overflow-hidden">
            <div className="px-6.5 py-5 border-b border-[#E5E1D8]">
              <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
                Identitas, Rekening & Tata Tertib
              </h2>
            </div>
            <form onSubmit={handleSave}>
              <div className="p-6 sm:px-6.5 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Nama Properti Kost</label>
                    <input
                      type="text"
                      value={settings.kost_name}
                      onChange={(e) => setSettings({ ...settings, kost_name: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Alamat Kost</label>
                    <input
                      type="text"
                      value={settings.kost_address}
                      onChange={(e) => setSettings({ ...settings, kost_address: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Bank</label>
                    <input
                      type="text"
                      value={settings.bank_name}
                      onChange={(e) => setSettings({ ...settings, bank_name: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Nomor Rekening</label>
                    <input
                      type="text"
                      value={settings.bank_account_number}
                      onChange={(e) => setSettings({ ...settings, bank_account_number: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 tabular-nums text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[13px] font-semibold text-[#112A1C]">Atas Nama</label>
                    <input
                      type="text"
                      value={settings.bank_account_name}
                      onChange={(e) => setSettings({ ...settings, bank_account_name: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#112A1C]">
                    Peraturan Kost (Tampil di Halaman Penyewa)
                  </label>
                  <textarea
                    rows={6}
                    required
                    maxLength={10000}
                    value={settings.kost_rules}
                    onChange={(e) => setSettings({ ...settings, kost_rules: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15 text-[13.5px] text-[#112A1C]"
                  />
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4.5 py-2.5 rounded-lg text-[13px] font-semibold bg-[#14532D] text-white hover:bg-[#0B331C] disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Log Pengingat Otomatis */}
          <div className="bg-white border border-[#E5E1D8] rounded-2xl overflow-hidden">
            <div className="px-6.5 py-5 border-b border-[#E5E1D8]">
              <h2 className="font-['Fraunces',Georgia,serif] text-[19px] font-bold text-[#112A1C]">
                Log Pengingat Otomatis (07.00 WIB)
              </h2>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                      Jadwal & Penerima
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                      Ringkasan Pesan
                    </th>
                    <th className="bg-[#FDFCF9] text-[#7A867E] text-[12.5px] font-semibold py-3 px-5.5 border-b border-[#E5E1D8] text-left">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 px-5.5 text-center text-[13px] text-[#7A867E]">
                        Belum ada log notifikasi/pengingat tercatat.
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#FDFCF9] border-b border-[#E5E1D8] last:border-b-0">
                        <td className="py-4 px-5.5 text-[13.5px]">
                          <span className="font-bold text-[#112A1C] block">{log.title}</span>
                          <span className="text-[12px] text-[#7A867E] block mt-0.5">
                            {log.user?.name || log.recipient || 'Sistem'}
                          </span>
                        </td>
                        <td className="py-4 px-5.5 text-[13.5px]">{log.body}</td>
                        <td className="py-4 px-5.5 text-[13.5px]">
                          <span className="px-2.75 py-1 rounded-full text-[11.5px] font-bold bg-[#E5F1EA] text-[#14532D]">
                            Terkirim
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
