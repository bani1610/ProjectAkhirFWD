<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Verifikasi pembayaran dan pencatatan pembayaran tunai (API Specification 5.10, 5.11).
 */
class PaymentController extends Controller
{
    public function __construct(
        private readonly PaymentService $payments,
    ) {}

    /** GET /owner/payments/pending — daftar pembayaran menunggu verifikasi. */
    public function pending(): JsonResponse
    {
        $payments = Payment::query()
            ->where('status', Payment::STATUS_PENDING)
            ->with([
                'invoice:id,number,occupancy_id,amount,due_date,status',
                'invoice.occupancy.user:id,name,phone',
                'invoice.occupancy.room:id,number',
            ])
            ->oldest('created_at')
            ->get();

        return ApiResponse::success($payments, 'Daftar pembayaran menunggu verifikasi.');
    }

    /** GET /owner/payments/{payment} — detail pembayaran. */
    public function show(Payment $payment): JsonResponse
    {
        $payment->load([
            'invoice.occupancy.user:id,name,phone',
            'invoice.occupancy.room:id,number',
            'verifier:id,name',
        ]);

        return ApiResponse::success($payment, 'Detail pembayaran berhasil diambil.');
    }

    /** POST /owner/payments/{payment}/verify — terima atau tolak bukti. */
    public function verify(Request $request, Payment $payment): JsonResponse
    {
        $validated = $request->validate([
            'decision' => ['required', 'in:accept,reject'],
            'reason' => ['required_if:decision,reject', 'nullable', 'string', 'max:2000'],
        ]);

        $payment = $this->payments->verify(
            $payment,
            $validated['decision'],
            $validated['reason'] ?? null,
            $request->user(),
        );

        return ApiResponse::success(
            $payment->load('invoice:id,number,status'),
            $validated['decision'] === 'accept'
                ? 'Pembayaran diterima dan tagihan menjadi lunas.'
                : 'Pembayaran ditolak.',
        );
    }

    /** POST /owner/invoices/{invoice}/cash-payment — catat pembayaran tunai. */
    public function cash(Request $request, Invoice $invoice): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'paid_at' => ['required', 'date'],
            'note' => ['nullable', 'string', 'max:2000'],
        ]);

        $payment = $this->payments->recordCash($invoice, $validated, $request->user());

        return ApiResponse::success(
            $payment,
            'Pembayaran tunai berhasil dicatat.',
            201,
        );
    }
}
