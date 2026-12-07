<?php

use App\Http\Controllers\Api\V1\FileController;
use Illuminate\Support\Facades\Route;

/*
| Akses berkas privat lewat URL bertanda tangan.
|
| Middleware "signed" menolak URL tanpa tanda tangan valid atau yang sudah
| kedaluwarsa, sehingga berkas tidak dapat dibuka hanya dengan menebak URL.
*/
Route::get('/files/{type}/{id}', [FileController::class, 'show'])
    ->middleware(['signed:relative', 'auth:sanctum'])
    ->name('files.show');
