<?php

use App\Http\Controllers\Api\V1\Gateway\MidtransWebhookController;
use Illuminate\Support\Facades\Route;

/*
| Notifikasi HTTP dari Midtrans.
|
| Publik karena dipanggil server Midtrans. Keaslian permintaan dipastikan
| lewat signature_key, bukan token pengguna. Rate limit dipasang agar endpoint
| tidak dapat dibanjiri.
|
| Fitur payment gateway berada di luar MVP (API Specification 1.2).
*/
Route::post('/webhooks/midtrans', [MidtransWebhookController::class, 'handle'])
    ->middleware('throttle:120,1')
    ->name('webhooks.midtrans');
