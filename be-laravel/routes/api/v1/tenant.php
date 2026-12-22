<?php

use App\Http\Controllers\Api\V1\Tenant\GatewayPaymentController;
use App\Http\Controllers\Api\V1\Tenant\InvoiceController;
use App\Http\Controllers\Api\V1\Tenant\PaymentController;
use App\Http\Controllers\Api\V1\Tenant\ReceiptController;
use App\Http\Controllers\Api\V1\Tenant\TenantPortalController;
use App\Http\Controllers\Api\V1\ComplaintController;
use App\Http\Controllers\Api\V1\RoomMoveRequestController;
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
        Route::get('/dashboard', [TenantPortalController::class, 'dashboard'])->name('dashboard');
        Route::get('/room', [TenantPortalController::class, 'room'])->name('room');
        Route::get('/profile', [TenantPortalController::class, 'showProfile'])->name('profile.show');
        Route::put('/profile', [TenantPortalController::class, 'updateProfile'])->name('profile.update');
        Route::patch('/occupancy/next-period', [TenantPortalController::class, 'updateNextPeriod'])
            ->name('occupancy.next-period');

        Route::get('/room-move-requests', [RoomMoveRequestController::class, 'tenantIndex'])
            ->name('room-move-requests.index');
        Route::post('/room-move-requests', [RoomMoveRequestController::class, 'store'])
            ->name('room-move-requests.store');
        Route::post('/room-move-requests/{moveRequest}/cancel', [RoomMoveRequestController::class, 'cancel'])
            ->name('room-move-requests.cancel');

        Route::get('/complaints', [ComplaintController::class, 'tenantIndex'])->name('complaints.index');
        Route::post('/complaints', [ComplaintController::class, 'store'])->name('complaints.store');

        Route::get('/invoices', [InvoiceController::class, 'index'])->name('invoices.index');
        Route::get('/invoices/{invoice}', [InvoiceController::class, 'show'])->name('invoices.show');


        // Pembayaran melalui payment gateway (di luar MVP).
        Route::post('/invoices/{invoice}/snap-token', [GatewayPaymentController::class, 'snapToken'])
            ->name('invoices.snap-token');

        Route::post('/payments/{payment}/sync', [PaymentController::class, 'sync'])
            ->name('payments.sync');

        Route::get('/payments/{payment}', [PaymentController::class, 'show'])->name('payments.show');
        Route::get('/payments/{payment}/receipt', [ReceiptController::class, 'show'])->name('payments.receipt');
    });
