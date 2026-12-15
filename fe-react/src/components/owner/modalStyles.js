// Kelas tombol & field yang dipakai bersama modal.
// max-sm: tinggi sentuh 44px dan teks input 16px (iOS tidak zoom saat fokus).
export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 h-10 max-sm:min-h-11 px-4 rounded-md text-sm font-semibold bg-[#14532D] text-white hover:bg-[#0B331C] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] cursor-pointer',
  secondary:
    'inline-flex items-center justify-center gap-2 h-10 max-sm:min-h-11 px-4 rounded-md text-sm font-semibold bg-white text-[#112A1C] border border-[#CFC9BC] hover:bg-[#F1EDE3] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] cursor-pointer',
  ghost:
    'inline-flex items-center justify-center gap-2 h-10 max-sm:min-h-11 px-3 rounded-md text-sm font-semibold text-[#14532D] hover:bg-[#EEF5F0] focus-visible:outline-2 focus-visible:outline-[#1B6B3A] cursor-pointer',
  danger:
    'inline-flex items-center justify-center gap-2 h-10 max-sm:min-h-11 px-4 rounded-md text-sm font-semibold bg-white text-[#B42318] border border-[#F1C4BF] hover:bg-[#FEF3F2] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B42318] cursor-pointer',
};

export const field = {
  label: 'block text-[13px] font-semibold text-[#112A1C] mb-1.5',
  hint: 'mt-1 text-[12px] text-[#5F6B63]',
  input:
    'w-full h-10 max-sm:min-h-11 px-3 rounded-md border border-[#7A867E] bg-white text-[14px] max-sm:text-base text-[#112A1C] placeholder:text-[#6B766F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]',
  textarea:
    'w-full px-3 py-2.5 rounded-md border border-[#7A867E] bg-white text-[14px] max-sm:text-base text-[#112A1C] placeholder:text-[#6B766F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A]',
};
