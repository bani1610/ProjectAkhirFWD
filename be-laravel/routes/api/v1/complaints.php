<?php

use App\Http\Controllers\Api\V1\ComplaintController;
use Illuminate\Support\Facades\Route;

/*
| Keluhan yang dipakai bersama pemilik dan penyewa terkait (API Specification 4.7).
| Hak akses per keluhan diperiksa ComplaintPolicy; aksi per role diperiksa ComplaintService.
*/
Route::middleware(['auth:sanctum', 'active', 'password.changed'])
    ->prefix('complaints/{complaint}')
    ->name('complaints.')
    ->group(function (): void {
        Route::get('/', [ComplaintController::class, 'show'])->name('show');
        Route::post('/transition', [ComplaintController::class, 'transition'])->name('transition');
        Route::post('/comments', [ComplaintController::class, 'comment'])->name('comments.store');
        Route::post('/photos', [ComplaintController::class, 'photos'])->name('photos.store');
        Route::get('/status-histories', [ComplaintController::class, 'histories'])->name('status-histories');
    });
