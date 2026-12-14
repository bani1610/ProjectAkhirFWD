<?php

namespace App\Http\Controllers\Api\V1\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Payment;
use App\Services\InvoiceStatusService;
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
    public function index(Request $request, InvoiceStatusService $statuses): JsonResponse
    {
        $statuses->markOverdue();

        $occupancy = $this->activeOccupancy($request);

        if ($occupancy === null) {
            return ApiResponse::success([], 'Anda belum memiliki hunian aktif.');
        }

        $invoices = $occupancy->invoices()
            ->with('payments')
            ->orderByDesc('period_start')
            ->get();

        return ApiResponse::success(
            $invoices->map(fn (Invoice $invoice): array => $this->present($invoice))->all(),
            'Daftar tagihan berhasil diambil.'
        );
    }

    public function show(Request $request, Invoice $invoice): JsonResponse
    {
        Gate::authorize('view', $invoice);

        $invoice->load('payments');

        return ApiResponse::success($this->present($invoice), 'Detail tagihan berhasil diambil.');
    }

    /** Hunian aktif penyewa yang sedang login. */
    private function activeOccupancy(Request $request): ?Occupancy
    {
        return $request->user()
            ->activeOccupancy()
            ->with('room:id,number,floor')
            ->first();
    }

    /**
     * Return only the fields needed by the tenant portal, never storage paths
     * or payment gateway/verification internals.
     *
     * @return array<string, mixed>
     */
    private function present(Invoice $invoice): array
    {
        return [
            'id' => $invoice->id,
            'number' => $invoice->number,
            'period_start' => $invoice->period_start?->toDateString(),
            'period_end' => $invoice->period_end?->toDateString(),
            'period_months' => $invoice->period_months,
            'amount' => $invoice->amount,
            'due_date' => $invoice->due_date?->toDateString(),
            'status' => $invoice->status,
            'payments' => $invoice->payments->map(fn (Payment $payment): array => [
                'id' => $payment->id,
                'method' => $payment->method,
                'amount' => $payment->amount,
                'paid_at' => $payment->paid_at?->toDateString(),
                'status' => $payment->status,
                'reject_reason' => $payment->reject_reason,
            ])->all(),
        ];
    }
}
