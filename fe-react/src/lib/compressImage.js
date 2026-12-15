// Foto kamera HP (4–6 MB) dikecilkan di perangkat sebelum diunggah: sisi
// terpanjang 1600 px, sama dengan hasil kompresi server, jadi kualitas akhirnya
// tidak berubah, tetapi upload dan pemrosesan server jauh lebih cepat.
const MAX_SIDE = 1600;
const QUALITY = 0.85;

export async function compressImage(file) {
  if (!file?.type?.startsWith('image/') || typeof createImageBitmap !== 'function') return file;

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    // Hasil yang malah lebih besar (foto kecil yang sudah terkompresi) tidak dipakai.
    if (!blob || blob.size >= file.size) return file;

    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    // Browser yang tidak bisa membaca formatnya: kirim apa adanya, server tetap memvalidasi.
    return file;
  }
}
