<?php

/*
|--------------------------------------------------------------------------
| Pengaturan aplikasi KostKuy
|--------------------------------------------------------------------------
|
| Nilai yang dipakai bersama oleh lapisan API, scheduler, dan queue.
| Semua nilai bisa ditimpa lewat .env tanpa mengubah kode.
|
*/

return [

    /*
    | Zona waktu dan jam acuan untuk tugas terjadwal (Laravel Scheduler).
    | PRD bagian 6 menyebut scheduler berjalan setiap hari pukul 07.00 WIB.
    */
    'scheduler' => [
        'timezone' => env('SCHEDULER_TIMEZONE', 'Asia/Jakarta'),
        'daily_at' => env('SCHEDULER_DAILY_AT', '07:00'),
    ],

    /*
    | Nama queue terpisah untuk pekerjaan yang tidak boleh menahan request
    | HTTP, misalnya pengiriman notifikasi.
    */
    'queue' => [
        'notification_queue' => env('NOTIFICATION_QUEUE', 'notifications'),
    ],

    /*
    | Aturan bisnis tagihan (PRD bagian 6).
    */
    'billing' => [
        // H-14: tagihan periode berikutnya terbit.
        'issue_invoice_days' => 14,
    ],

    /*
    | Batas unggah berkas. PRD/SRS menyebut maksimal 5 MB per berkas.
    */
    'upload' => [
        'max_kilobytes' => (int) env('UPLOAD_MAX_KILOBYTES', 5120),

        // Format yang diterima untuk foto (dikompres) dan bukti pembayaran.
        'image_mimes' => ['jpg', 'jpeg', 'png'],
        'proof_mimes' => ['jpg', 'jpeg', 'png', 'pdf'],

        // Lebar maksimum setelah kompresi, sisi terpanjang.
        'image_max_width' => 1600,
        'image_quality' => 75,
    ],

    /*
    | Masa berlaku URL bertanda tangan untuk berkas privat (detik).
    */
    'signed_url_ttl' => (int) env('SIGNED_URL_TTL', 1800),

];
