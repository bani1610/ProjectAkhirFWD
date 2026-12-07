<?php

namespace App\Http\Controllers\Api\V1\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Pembayaran tagihan oleh penyewa (API Specification 5.9).
 */
class PaymentController extends Controller
{
    public function __construct(
        private readonly PaymentService $payments,
    ) {}

    /** POST /tenant/invoices/{invoice}/payments — unggah bukti transfer. */
    public function store(Request $request, Invoice $invoice): JsonResponse
    {
        Gate::authorize('view', $invoice);

        $validated = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'paid_at' => ['required', 'date'],
            'proof' => [
                'required',
                'file',
                'max:'.(int) config('kostkuy.upload.max_kilobytes'),
                'mimes:'.implode(',', config('kostkuy.upload.proof_mimes')),
            ],
        ]);

        $payment = $this->payments->submitTransfer(
            $invoice,
            $validated,
            $request->file('proof'),
        );

        return ApiResponse::success(
            $this->present($payment),
            'Bukti pembayaran berhasil dikirim dan menunggu verifikasi.',
            201,
        );
    }

    /** GET /tenant/payments/{payment} — detail pembayaran milik sendiri. */
    public function show(Payment $payment): JsonResponse
    {
        $payment->load('invoice.occupancy');

        if ($payment->invoice?->occupancy?->user_id !== request()->user()->id) {
            return ApiResponse::error('Pembayaran tidak ditemukan.', 404, 'NOT_FOUND');
        }

        return ApiResponse::success($this->present($payment), 'Detail pembayaran berhasil diambil.');
    }

    /**
     * Bentuk data pembayaran untuk klien. Path berkas tidak pernah dikirim;
     * hanya penanda ketersediaan.
     *
     * @return array<string, mixed>
     */
    private function present(Payment $payment): array
    {
        return [
            'id' => $payment->id,
            'invoice_id' => $payment->invoice_id,
            'method' => $payment->method,
            'amount' => (int) $payment->amount,
            'paid_at' => $payment->paid_at?->toDateString(),
            'status' => $payment->status,
            'reject_reason' => $payment->reject_reason,
            'proof_available' => $payment->proof_path !== null,
            'verified_at' => $payment->verified_at?->toIso8601String(),
        ];
    }
}
