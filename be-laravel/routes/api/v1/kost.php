<?php

use App\Http\Controllers\Api\V1\KostInfoController;
use Illuminate\Support\Facades\Route;

// Publik: info kost untuk halaman depan (nama, alamat, WhatsApp).
Route::get('/kost-info', KostInfoController::class)->name('kost-info');
