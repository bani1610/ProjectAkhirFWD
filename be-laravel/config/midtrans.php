<?php

/*
|--------------------------------------------------------------------------
| Konfigurasi Midtrans
|--------------------------------------------------------------------------
|
| Fitur payment gateway berada di luar MVP (PRD v1.2, SRS 9.4, API
| Specification 1.2). Konfigurasi dipisah agar mudah dinonaktifkan.
|
| Catatan perubahan Midtrans 28 Oktober 2026:
| - Server Key dipakai untuk memanggil API (Snap/Core).
| - Signature Secret Key dipakai untuk memverifikasi signature_key pada
|   notifikasi HTTP, BUKAN Server Key seperti sebelumnya.
|
*/

return [

    'enabled' => (bool) env('MIDTRANS_ENABLED', true),

    'is_production' => (bool) env('MIDTRANS_IS_PRODUCTION', false),

    // Dipakai di sisi klien (Snap.js). Aman untuk publik.
    'client_key' => env('MIDTRANS_CLIENT_KEY'),

    // HANYA untuk backend. Jangan pernah dikirim ke klien.
    'server_key' => env('MIDTRANS_SERVER_KEY'),

    // Dipakai menghitung SHA512 signature notifikasi.
    'signature_key' => env('MIDTRANS_SIGNATURE_KEY'),

    'snap_url' => env('MIDTRANS_IS_PRODUCTION', false)
        ? 'https://app.midtrans.com/snap/snap.js'
        : 'https://app.sandbox.midtrans.com/snap/snap.js',

    // Batas waktu transaksi Snap (menit).
    'expiry_minutes' => (int) env('MIDTRANS_EXPIRY_MINUTES', 1440),

    // Lama kamar ditahan untuk reservasi yang belum dibayar, sekaligus batas bayar DP.
    // Dibuat pendek agar kamar tidak bisa ditahan berjam-jam tanpa pembayaran.
    'reservation_hold_minutes' => (int) env('RESERVATION_HOLD_MINUTES', 30),

];
