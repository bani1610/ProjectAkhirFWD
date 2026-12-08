// Kelas tombol & field yang dipakai bersama modal.
export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-[13.5px] font-semibold bg-[#14532D] text-white hover:bg-[#0F3F22] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] cursor-pointer',
  secondary:
    'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-[13.5px] font-semibold bg-white text-[#112A1C] border border-[#D9D4C7] hover:bg-[#F6F4EE] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B6B3A] cursor-pointer',
  ghost:
    'inline-flex items-center justify-center gap-2 h-10 px-3 rounded-lg text-[13.5px] font-semibold text-[#14532D] hover:bg-[#EEF5F0] focus-visible:outline-2 focus-visible:outline-[#1B6B3A] cursor-pointer',
  danger:
    'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-[13.5px] font-semibold bg-white text-[#B42318] border border-[#F1C4BF] hover:bg-[#FEF3F2] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B42318] cursor-pointer',
};

export const field = {
  label: 'block text-[13px] font-semibold text-[#112A1C] mb-1.5',
  hint: 'mt-1 text-[12px] text-[#6B766F]',
  input:
    'w-full h-10 px-3 rounded-lg border border-[#D9D4C7] bg-white text-[14px] text-[#112A1C] placeholder:text-[#9AA39D] focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15',
  textarea:
    'w-full px-3 py-2.5 rounded-lg border border-[#D9D4C7] bg-white text-[14px] text-[#112A1C] placeholder:text-[#9AA39D] focus:outline-none focus:border-[#1B6B3A] focus:ring-3 focus:ring-[#1B6B3A]/15',
};
