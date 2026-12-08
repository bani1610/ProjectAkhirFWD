# KostKuy – Frontend

React + Vite + Tailwind CSS v4, pakai **pnpm**.

Panduan setup dan cara menjalankan ada di [README root](../README.md).

```bash
pnpm install
pnpm dev     # atau `pnpm dev` dari root untuk backend + frontend sekaligus
pnpm test    # tes alur login, upload pembayaran penyewa, dan verifikasi owner
pnpm lint
pnpm build
```

Tes frontend menggunakan Vitest dan Testing Library; request API dimock agar
alur UI dapat diuji tanpa server atau database. Tes API Laravel dijalankan
terpisah dari folder `be-laravel` dengan `php artisan test`.
