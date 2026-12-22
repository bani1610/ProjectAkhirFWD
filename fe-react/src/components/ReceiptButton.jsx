import { useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';

/** Tombol unduh kuitansi: ikonnya berubah menjadi spinner sampai promise dari `onDownload` selesai. */
export default function ReceiptButton({ number, onDownload, label = 'Unduh kuitansi', className = '' }) {
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onDownload();
    } finally {
      setBusy(false);
    }
  };

  // aria-disabled, bukan disabled, agar fokus keyboard tidak hilang selama mengunduh.
  return (
    <button
      type="button"
      onClick={handleClick}
      aria-disabled={busy}
      aria-busy={busy}
      aria-label={`${busy ? 'Mengunduh kuitansi' : label} ${number}`}
      className={`gap-2 aria-disabled:cursor-progress ${className}`}
    >
      {busy ? (
        <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <Download className="size-4 shrink-0" aria-hidden="true" />
      )}
      {busy ? 'Mengunduh…' : label}
    </button>
  );
}
