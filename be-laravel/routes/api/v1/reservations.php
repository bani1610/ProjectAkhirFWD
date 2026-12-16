<?php

use App\Http\Controllers\Api\V1\ReservationController;
use Illuminate\Support\Facades\Route;

Route::post('/reservations', [ReservationController::class, 'store'])
    ->middleware('throttle:reservations')
    ->name('reservations.store');

// Sinkronisasi status DP setelah Snap sukses (pengganti webhook di localhost).
Route::post('/reservations/{bookingCode}/sync', [ReservationController::class, 'sync'])
    ->middleware('throttle:20,1')
    ->name('reservations.sync');
