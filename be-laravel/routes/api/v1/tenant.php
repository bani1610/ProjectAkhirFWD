<?php

use App\Http\Controllers\Api\V1\Tenant\GatewayPaymentController;
use App\Http\Controllers\Api\V1\Tenant\InvoiceController;
use App\Http\Controllers\Api\V1\Tenant\PaymentController;
use App\Http\Controllers\Api\V1\Tenant\ReceiptController;
use App\Http\Controllers\Api\V1\Tenant\TenantPortalController;
use App\Http\Controllers\Api\V1\ComplaintController;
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
        // Dashboard, kamar, profil, dan pilihan periode bayar berikutnya.
        Route::get('/dashboard', [TenantPortalController::class, 'dashboard'])->name('dashboard');
        Route::get('/room', [TenantPortalController::class, 'room'])->name('room');
        Route::get('/profile', [TenantPortalController::class, 'showProfile'])->name('profile.show');
        Route::put('/profile', [TenantPortalController::class, 'updateProfile'])->name('profile.update');
        Route::patch('/occupancy/next-period', [TenantPortalController::class, 'updateNextPeriod'])
            ->name('occupancy.next-period');

        // Keluhan milik sendiri; detail dan aksi lewat /complaints/{id}.
        Route::get('/complaints', [ComplaintController::class, 'tenantIndex'])->name('complaints.index');
        Route::post('/complaints', [ComplaintController::class, 'store'])->name('complaints.store');

        // Tagihan milik sendiri.
        Route::get('/invoices', [InvoiceController::class, 'index'])->name('invoices.index');
        Route::get('/invoices/{invoice}', [InvoiceController::class, 'show'])->name('invoices.show');

        // Mengirim bukti pembayaran transfer.
        Route::post('/invoices/{invoice}/payments', [PaymentController::class, 'store'])
            ->name('invoices.payments.store');

        // Pembayaran melalui payment gateway (di luar MVP).
        Route::post('/invoices/{invoice}/snap-token', [GatewayPaymentController::class, 'snapToken'])
            ->name('invoices.snap-token');

        // Sinkronisasi status pembayaran gateway setelah Snap sukses.
        Route::post('/payments/{payment}/sync', [PaymentController::class, 'sync'])
            ->name('payments.sync');

        // Detail pembayaran dan kuitansi milik sendiri.
        Route::get('/payments/{payment}', [PaymentController::class, 'show'])->name('payments.show');
        Route::get('/payments/{payment}/receipt', [ReceiptController::class, 'show'])->name('payments.receipt');
    });
