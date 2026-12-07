<?php

use App\Http\Controllers\Api\V1\AuthController;
use Illuminate\Support\Facades\Route;

// Endpoint login (publik).
Route::post('/auth/login', [AuthController::class, 'login'])
    ->middleware('throttle:5,1')
    ->name('auth.login');

// Endpoint logout (harus login).
Route::post('/auth/logout', [AuthController::class, 'logout'])
    ->middleware('auth:sanctum')
    ->name('auth.logout');

// Data pengguna yang sedang login.
Route::get('/auth/me', [AuthController::class, 'me'])
    ->middleware('auth:sanctum')
    ->name('auth.me');

// Endpoint ganti password (harus login).
Route::post('/auth/change-password', [AuthController::class, 'changePassword'])
    ->middleware('auth:sanctum')
    ->name('auth.change-password');
