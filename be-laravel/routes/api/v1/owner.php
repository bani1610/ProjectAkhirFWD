<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\V1\Owner\TenantAccountController;
use App\Http\Controllers\Api\V1\Owner\InvoiceManagementController;
use App\Http\Controllers\Api\V1\Owner\RoomTypeManagementController;
use App\Http\Controllers\Api\V1\Owner\RoomManagementController;
use App\Http\Controllers\Api\V1\Owner\FacilityManagementController;
use App\Http\Controllers\Api\V1\Owner\RoomFacilityManagementController;
use App\Http\Controllers\Api\V1\Owner\HouseRuleManagementController;
use App\Http\Controllers\Api\V1\Owner\OccupancyManagementController;
use App\Http\Controllers\Api\V1\Owner\InvoiceController;
use App\Http\Controllers\Api\V1\Owner\PaymentController;
use App\Http\Controllers\Api\V1\Owner\ReceiptController;
use App\Http\Controllers\Api\V1\Owner\PhotoUploadController;
use App\Http\Controllers\Api\V1\ComplaintController;
use App\Http\Controllers\Api\V1\Owner\ConditionHistoryController;
use App\Http\Controllers\Api\V1\Owner\DashboardController;
use App\Http\Controllers\Api\V1\Owner\ReportController;
use App\Http\Controllers\Api\V1\Owner\SettingController;
use App\Http\Controllers\Api\V1\ReservationController;

// Seluruh endpoint khusus Owner.
Route::middleware([
    'auth:sanctum',
    'active',
    'password.changed',
    'role:owner',
])->prefix('owner')->name('owner.')->group(function (): void {

    // Reset password tenant.
    Route::post('/tenants/{tenant}/reset-password', [
        TenantAccountController::class,
        'resetPassword',
    ])->name('tenants.reset-password');

    // Menonaktifkan akun tenant.
    Route::patch('/tenants/{tenant}/deactivate', [
        TenantAccountController::class,
        'deactivate',
    ])->name('tenants.deactivate');

    // Penempatan tenant ke kamar.
    Route::get('/reservations', [ReservationController::class, 'ownerIndex'])
        ->name('reservations.index');
    Route::post('/reservations/{reservation}/resolve-conflict', [ReservationController::class, 'resolveConflict'])
        ->name('reservations.resolve-conflict');


    Route::post('/reservations/{reservation}/cancel', [ReservationController::class, 'cancel'])
        ->name('reservations.cancel');

    Route::post('/occupancies', [
        OccupancyManagementController::class,
        'store',
    ])->name('occupancies.store');

    Route::get('/occupancies', [
        OccupancyManagementController::class,
        'index',
    ])->name('occupancies.index');

    Route::post('/occupancies/{occupancy}/move', [
        OccupancyManagementController::class,
        'move',
    ])->name('occupancies.move');

    Route::post('/occupancies/{occupancy}/checkout', [
        OccupancyManagementController::class,
        'checkout',
    ])->name('occupancies.checkout');

        // CRUD tipe kamar beserta harga.
    Route::get('/room-types', [
        RoomTypeManagementController::class,
        'index',
    ])->name('room-types.index');

    Route::get('/room-types/{roomType}', [
        RoomTypeManagementController::class,
        'show',
    ])->name('room-types.show');

    Route::post('/room-types', [
        RoomTypeManagementController::class,
        'store',
    ])->name('room-types.store');

    Route::put('/room-types/{roomType}', [
        RoomTypeManagementController::class,
        'update',
    ])->name('room-types.update');

    Route::delete('/room-types/{roomType}', [
        RoomTypeManagementController::class,
        'destroy',
    ])->name('room-types.destroy');

        // CRUD kamar.
    Route::get('/rooms', [
        RoomManagementController::class,
        'index',
    ])->name('rooms.index');

    Route::get('/rooms/{room}', [
        RoomManagementController::class,
        'show',
    ])->name('rooms.show');

    Route::post('/rooms', [
        RoomManagementController::class,
        'store',
    ])->name('rooms.store');

    Route::put('/rooms/{room}', [
        RoomManagementController::class,
        'update',
    ])->name('rooms.update');

    Route::delete('/rooms/{room}', [
        RoomManagementController::class,
        'destroy',
    ])->name('rooms.destroy');

    Route::get('/facilities', [FacilityManagementController::class, 'index'])->name('facilities.index');
    Route::post('/facilities', [FacilityManagementController::class, 'store'])->name('facilities.store');
    Route::get('/facilities/{facility}', [FacilityManagementController::class, 'show'])->name('facilities.show');
    Route::put('/facilities/{facility}', [FacilityManagementController::class, 'update'])->name('facilities.update');
    Route::delete('/facilities/{facility}', [FacilityManagementController::class, 'destroy'])->name('facilities.destroy');

        // Pencatatan dan kondisi fasilitas pada kamar.
    Route::get('/rooms/{room}/facilities', [
        RoomFacilityManagementController::class,
        'index',
    ])->name('rooms.facilities.index');

    Route::post('/rooms/{room}/facilities', [
        RoomFacilityManagementController::class,
        'store',
    ])->name('rooms.facilities.store');

    Route::put('/rooms/{room}/facilities/{roomFacility}', [
        RoomFacilityManagementController::class,
        'update',
    ])->name('rooms.facilities.update');

    Route::delete('/rooms/{room}/facilities/{roomFacility}', [
        RoomFacilityManagementController::class,
        'destroy',
    ])->name('rooms.facilities.destroy');

        // Mengambil dan memperbarui aturan kost.
    Route::get('/house-rules', [
        HouseRuleManagementController::class,
        'show',
    ])->name('house-rules.show');

    Route::put('/house-rules', [
        HouseRuleManagementController::class,
        'update',
    ])->name('house-rules.update');

    // Unggah foto penyewa dan foto kondisi fasilitas kamar.
    Route::post('/tenants/{tenant}/photo', [PhotoUploadController::class, 'tenantPhoto'])
        ->name('tenants.photo');
    Route::post('/rooms/{room}/facilities/{roomFacility}/photo', [PhotoUploadController::class, 'roomFacilityPhoto'])
        ->name('rooms.facilities.photo');

    // Daftar dan detail tagihan.
    Route::get('/invoices', [InvoiceController::class, 'index'])->name('invoices.index');
    Route::get('/invoices/{invoice}', [InvoiceController::class, 'show'])->name('invoices.show');

    // Pembayaran: daftar menunggu verifikasi, detail, verifikasi, tunai.
    Route::get('/payments/pending', [PaymentController::class, 'pending'])->name('payments.pending');
    Route::get('/payments/{payment}', [PaymentController::class, 'show'])->name('payments.show');
    Route::post('/payments/{payment}/verify', [PaymentController::class, 'verify'])->name('payments.verify');
    Route::post('/invoices/{invoice}/cash-payment', [PaymentController::class, 'cash'])->name('invoices.cash-payment');
    Route::get('/payments/{payment}/receipt', [ReceiptController::class, 'owner'])->name('payments.receipt');

    // Pembatalan tagihan oleh pemilik.
    Route::post('/invoices/{invoice}/cancel', [
        InvoiceManagementController::class,
        'cancel',
    ])->name('invoices.cancel');

    // Penerbitan ulang tagihan oleh pemilik.
    Route::post('/invoices/{invoice}/reissue', [
        InvoiceManagementController::class,
        'reissue',
    ])->name('invoices.reissue');

    // Akun dan data penyewa.
    Route::get('/tenants', [TenantAccountController::class, 'index'])->name('tenants.index');
    Route::post('/tenants', [TenantAccountController::class, 'store'])->name('tenants.store');
    Route::get('/tenants/{tenant}', [TenantAccountController::class, 'show'])->name('tenants.show');
    Route::put('/tenants/{tenant}', [TenantAccountController::class, 'update'])->name('tenants.update');
    Route::get('/tenants/{tenant}/history', [TenantAccountController::class, 'history'])->name('tenants.history');
    Route::patch('/tenants/{tenant}/activation', [TenantAccountController::class, 'activation'])->name('tenants.activation');

    // Detail hunian dan transaksi deposit.
    Route::get('/occupancies/{occupancy}', [OccupancyManagementController::class, 'show'])->name('occupancies.show');
    Route::get('/occupancies/{occupancy}/deposits', [OccupancyManagementController::class, 'deposits'])->name('occupancies.deposits.index');

    // Riwayat kondisi fasilitas kamar dan fasilitas bersama.
    Route::get('/rooms/{room}/facilities/{facility}/condition-histories', [ConditionHistoryController::class, 'roomIndex'])
        ->name('rooms.facilities.condition-histories.index');
    Route::post('/rooms/{room}/facilities/{facility}/condition-histories', [ConditionHistoryController::class, 'roomStore'])
        ->name('rooms.facilities.condition-histories.store');
    Route::get('/shared-facilities/{facility}/condition-histories', [ConditionHistoryController::class, 'sharedIndex'])
        ->name('shared-facilities.condition-histories.index');
    Route::post('/shared-facilities/{facility}/condition-histories', [ConditionHistoryController::class, 'sharedStore'])
        ->name('shared-facilities.condition-histories.store');

    // Informasi kost dan rekening pembayaran.
    Route::get('/settings', [SettingController::class, 'show'])->name('settings.show');
    Route::put('/settings', [SettingController::class, 'update'])->name('settings.update');

    // Daftar seluruh keluhan; detail dan aksi lewat /complaints/{id}.
    Route::get('/complaints', [ComplaintController::class, 'ownerIndex'])->name('complaints.index');

    // Dashboard dan laporan.
    Route::get('/dashboard', DashboardController::class)->name('dashboard');
    Route::get('/reports/payments', [ReportController::class, 'payments'])->name('reports.payments');
    Route::get('/reports/arrears', [ReportController::class, 'arrears'])->name('reports.arrears');
    Route::get('/reports/repairs', [ReportController::class, 'repairs'])->name('reports.repairs');
    Route::get('/reports/{type}/export', [ReportController::class, 'export'])
        ->whereIn('type', ['payments', 'arrears', 'repairs'])
        ->name('reports.export');

});
