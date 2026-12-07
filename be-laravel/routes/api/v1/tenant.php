<?php

use App\Http\Controllers\Api\V1\Tenant\InvoiceController;
use App\Http\Controllers\Api\V1\Tenant\PaymentController;
use App\Http\Controllers\Api\V1\Tenant\ReceiptController;
use Illuminate\Support\Facades\Route;

/*
| Route khusus penyewa.
|
| Identitas selalu diambil dari token pada controller, tidak pernah dari
| parameter request, sehingga penyewa tidak dapat membuka data penyewa lain.
*/
Route::middleware(['auth:sanctum', 'active', 'password.changed', 'role:tenant'])
    ->prefix('tenant')
    ->name('tenant.')
    ->group(function (): void {
        // Tagihan milik sendiri.
        Route::get('/invoices', [InvoiceController::class, 'index'])->name('invoices.index');
        Route::get('/invoices/{invoice}', [InvoiceController::class, 'show'])->name('invoices.show');

        // Mengirim bukti pembayaran transfer.
        Route::post('/invoices/{invoice}/payments', [PaymentController::class, 'store'])
            ->name('invoices.payments.store');

        // Detail pembayaran dan kuitansi milik sendiri.
        Route::get('/payments/{payment}', [PaymentController::class, 'show'])->name('payments.show');
        Route::get('/payments/{payment}/receipt', [ReceiptController::class, 'show'])->name('payments.receipt');
    });
