<?php

use App\Http\Controllers\Api\V1\NotificationController;
use Illuminate\Support\Facades\Route;

// Notifikasi milik pengguna yang login (pemilik maupun penyewa).
Route::middleware(['auth:sanctum', 'active', 'password.changed'])
    ->prefix('notifications')
    ->name('notifications.')
    ->group(function (): void {
        Route::get('/', [NotificationController::class, 'index'])->name('index');
        Route::patch('/read-all', [NotificationController::class, 'readAll'])->name('read-all');
        Route::patch('/{id}/read', [NotificationController::class, 'read'])->whereNumber('id')->name('read');
    });
