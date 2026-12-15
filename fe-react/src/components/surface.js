// Permukaan konten portal: kelompok informasi duduk di panel putih agar terpisah dari latar krem.
export const panel =
  'rounded-2xl border border-[#E5E1D8] bg-white shadow-[0_1px_2px_rgba(17,42,28,0.05)]';
// Daftar baris di dalam panel; tiap <li> memberi padding sendiri lewat panelRow.
export const panelList =
  'divide-y divide-[#EEEAE2] overflow-hidden [&>li]:transition-colors [&>li:hover]:bg-[#FAF8F3]';
export const panelRow = 'px-4 py-4 sm:px-5';
// Isi panel yang bukan daftar (ringkasan, formulir, info rekening).
export const panelBody = 'p-4 sm:p-5';
