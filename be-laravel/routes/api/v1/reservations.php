<?php

use App\Http\Controllers\Api\V1\ReservationController;
use Illuminate\Support\Facades\Route;

// shortcut: membuka status terdaftar-tidaknya nomor; dibatasi per IP, ganti ke OTP bila penyalahgunaan terlihat.
Route::get('/reservations/check-phone', [ReservationController::class, 'checkPhone'])
    ->middleware('throttle:phone-check')
    ->name('reservations.check-phone');

Route::post('/reservations', [ReservationController::class, 'store'])
    ->middleware('throttle:reservations')
    ->name('reservations.store');

Route::post('/reservations/{bookingCode}/release', [ReservationController::class, 'release'])
    ->middleware('throttle:20,1')
    ->name('reservations.release');

// Sinkronisasi status DP setelah Snap sukses (pengganti webhook di localhost).
Route::post('/reservations/{bookingCode}/sync', [ReservationController::class, 'sync'])
    ->middleware('throttle:20,1')
    ->name('reservations.sync');
