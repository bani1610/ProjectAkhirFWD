<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Services\InvoiceStatusService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Daftar dan detail tagihan untuk pemilik (API Specification 4.5).
 */
class InvoiceController extends Controller
{
    public function index(Request $request, InvoiceStatusService $statuses): JsonResponse
    {
        $statuses->markOverdue();

        $validated = $request->validate([
            'status' => ['sometimes', 'string'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        $query = Invoice::query()
            ->with([
                'occupancy:id,user_id,room_id',
                'occupancy.user:id,name,phone',
                'occupancy.room:id,number,floor',
                'payments',
            ])
            ->latest('period_start');

        if (isset($validated['status'])) {
            $query->where('status', $validated['status']);
        }

        return ApiResponse::success(
            $query->paginate((int) ($validated['per_page'] ?? 15)),
            'Daftar tagihan berhasil diambil.'
        );
    }

    public function show(Invoice $invoice): JsonResponse
    {
        $invoice->load([
            'occupancy.user:id,name,phone',
            'occupancy.room:id,number,floor',
            'payments',
        ]);

        return ApiResponse::success($invoice, 'Detail tagihan berhasil diambil.');
    }
}
