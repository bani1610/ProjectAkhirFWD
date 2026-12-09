import { useEffect, useMemo, useRef } from 'react';
import { btn, field } from './modalStyles';

// Batas dan format harus sama dengan backend (config/kostkuy.php -> upload).
const PHOTO_MAX_BYTES = 5120 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png'];

/**
 * Memeriksa berkas foto sebelum diunggah. Mengembalikan pesan error, atau null kalau lolos.
 * Backend tetap memeriksa ulang; ini hanya supaya pengguna langsung tahu salahnya.
 */
function validatePhoto(file) {
  if (!file) return null;
  if (!PHOTO_TYPES.includes(file.type)) return 'Foto harus berformat JPG atau PNG.';
  if (file.size > PHOTO_MAX_BYTES) return 'Ukuran foto maksimal 5 MB.';
  return null;
}

/**
 * Pemilih foto dengan pratinjau.
 *
 * Props:
 *   file      File yang dipilih (atau null)
 *   onChange  (file | null) => void
 *   onError   (pesan) => void, dipanggil kalau berkas ditolak
 *   hasPhoto  true kalau data sudah punya foto tersimpan (hanya untuk teks bantuan)
 *   label     teks label
 */
export default function PhotoPicker({ file, onChange, onError, hasPhoto = false, label = 'Foto (opsional)' }) {
  const inputRef = useRef(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  // Lepas URL pratinjau lama supaya memori tidak menumpuk.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function handleSelect(e) {
    const picked = e.target.files?.[0] || null;
    const problem = validatePhoto(picked);
    if (problem) {
      onError?.(problem);
      e.target.value = '';
      return;
    }
    onChange(picked);
  }

  function handleClear() {
    onChange(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label className={field.label} htmlFor="photo-picker" style={{ marginBottom: 0 }}>
        {label}
      </label>

      {preview && (
        <img
          src={preview}
          alt="Pratinjau foto yang akan diunggah"
          className="max-h-48 w-full rounded-lg border border-[#E5E1D8] object-cover"
        />
      )}

      <input
        ref={inputRef}
        id="photo-picker"
        type="file"
        accept="image/jpeg,image/png"
        onChange={handleSelect}
        className="block w-full text-[13px] text-[#4B5850] file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-[#D9D4C7] file:bg-white file:px-3 file:py-2 file:text-[13px] file:font-semibold file:text-[#112A1C] hover:file:bg-[#F6F4EE]"
      />

      <div className="flex items-center justify-between gap-2">
        <span className={field.hint} style={{ marginTop: 0 }}>
          {hasPhoto && !file
            ? 'Foto sudah tersimpan. Pilih file baru untuk menggantinya.'
            : 'JPG atau PNG, maksimal 5 MB. Foto dikompres otomatis.'}
        </span>
        {file && (
          <button type="button" onClick={handleClear} className={btn.ghost} style={{ height: 'auto', padding: '2px 8px' }}>
            Hapus pilihan
          </button>
        )}
      </div>
    </div>
  );
}
