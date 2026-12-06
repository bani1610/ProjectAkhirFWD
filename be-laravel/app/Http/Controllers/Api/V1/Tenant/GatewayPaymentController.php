<?php

namespace App\Http\Controllers\Api\V1\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Gateway\MidtransService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Pembuatan transaksi Snap untuk pembayaran tagihan (di luar MVP).
 *
 * Penyewa hanya dapat membuat transaksi untuk tagihannya sendiri.
 */
class GatewayPaymentController extends Controller
{
    public function __construct(private readonly MidtransService $midtrans) {}

    /** POST /tenant/invoices/{invoice}/snap-token */
    public function snapToken(Request $request, Invoice $invoice): JsonResponse
    {
        Gate::authorize('view', $invoice);

        if (! in_array($invoice->status, [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE], true)) {
            return ApiResponse::error(
                'Tagihan ini tidak dapat dibayar pada status saat ini.',
                409,
                'INVOICE_NOT_PAYABLE',
            );
        }

        // order_id harus unik setiap percobaan agar Midtrans tidak menolak
        // transaksi baru setelah percobaan sebelumnya kedaluwarsa.
        $orderId = 'INV'.$invoice->id.'-'.now()->format('YmdHis');

        $snap = $this->midtrans->createSnapTransaction($invoice, $orderId);

        Payment::create([
            'invoice_id' => $invoice->id,
            'method' => Payment::METHOD_GATEWAY,
            'amount' => (int) $invoice->amount,
            'paid_at' => now()->toDateString(),
            'proof_path' => null,
            'gateway_reference' => $orderId,
            'status' => Payment::STATUS_PENDING,
        ]);

        return ApiResponse::success([
            'order_id' => $orderId,
            'token' => $snap['token'],
            'redirect_url' => $snap['redirect_url'],
            'client_key' => config('midtrans.client_key'),
            'snap_js_url' => config('midtrans.snap_url'),
        ], 'Transaksi pembayaran berhasil dibuat.');
    }
}
