<?php

namespace App\Http\Controllers\Api\V1\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Occupancy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Tagihan milik penyewa yang sedang login (API Specification 4.5).
 *
 * Identitas selalu diambil dari token, tidak pernah dari parameter request.
 */
class InvoiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $occupancy = $this->activeOccupancy($request);

        if ($occupancy === null) {
            return ApiResponse::success([], 'Anda belum memiliki hunian aktif.');
        }

        $invoices = $occupancy->invoices()
            ->with('payments')
            ->orderByDesc('period_start')
            ->get();

        return ApiResponse::success($invoices, 'Daftar tagihan berhasil diambil.');
    }

    public function show(Request $request, Invoice $invoice): JsonResponse
    {
        Gate::authorize('view', $invoice);

        $invoice->load('payments');

        return ApiResponse::success($invoice, 'Detail tagihan berhasil diambil.');
    }

    /** Hunian aktif penyewa yang sedang login. */
    private function activeOccupancy(Request $request): ?Occupancy
    {
        return $request->user()
            ->activeOccupancy()
            ->with('room:id,number,floor')
            ->first();
    }
}
