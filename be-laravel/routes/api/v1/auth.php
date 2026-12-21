<?php

use App\Http\Controllers\Api\V1\AuthController;
use Illuminate\Support\Facades\Route;

Route::post('/auth/login', [AuthController::class, 'login'])
    ->middleware('throttle:5,1')
    ->name('auth.login');

Route::post('/auth/logout', [AuthController::class, 'logout'])
    ->middleware('auth:sanctum')
    ->name('auth.logout');

Route::get('/auth/me', [AuthController::class, 'me'])
    ->middleware('auth:sanctum')
    ->name('auth.me');

Route::post('/auth/change-password', [AuthController::class, 'changePassword'])
    ->middleware('auth:sanctum')
    ->name('auth.change-password');
