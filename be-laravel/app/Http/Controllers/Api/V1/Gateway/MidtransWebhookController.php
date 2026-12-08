<?php

namespace App\Http\Controllers\Api\V1\Gateway;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Gateway\MidtransService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Menerima notifikasi HTTP dari Midtrans.
 *
 * Endpoint ini publik karena dipanggil server Midtrans, sehingga keaslian
 * permintaan dipastikan lewat signature_key, bukan token pengguna.
 *
 * Catatan: fitur payment gateway berada di luar MVP (API Specification 1.2).
 */
class MidtransWebhookController extends Controller
{
    public function __construct(private readonly MidtransService $midtrans) {}

    public function handle(Request $request): JsonResponse
    {
        $payload = $request->all();

        if (! $this->midtrans->verifySignature($payload)) {
            Log::warning('Notifikasi Midtrans ditolak: signature tidak valid.', [
                'order_id' => $payload['order_id'] ?? null,
            ]);

            return ApiResponse::error('Signature tidak valid.', 401, 'INVALID_SIGNATURE');
        }

        $orderId = (string) ($payload['order_id'] ?? '');
        $transactionStatus = (string) ($payload['transaction_status'] ?? '');
        $fraudStatus = (string) ($payload['fraud_status'] ?? 'accept');

        $payment = Payment::query()
            ->where('gateway_reference', $orderId)
            ->first();

        if ($payment === null) {
            // Bukan transaksi yang kita kenal; jawab 200 agar Midtrans tidak
            // mengulang tanpa henti, tetapi catat untuk penelusuran.
            Log::warning('Notifikasi Midtrans untuk order yang tidak dikenal.', ['order_id' => $orderId]);

            return ApiResponse::success(null, 'Notifikasi diterima.');
        }

        $result = $this->midtrans->interpretStatus($transactionStatus, $fraudStatus);

        if ($result['paid']) {
            $this->markPaid($payment, $payload['settlement_time'] ?? null);
        } elseif ($result['failed']) {
            $this->markFailed($payment, $transactionStatus);
        }
        // Status pending tidak mengubah apa pun.

        return ApiResponse::success(null, 'Notifikasi diproses.');
    }

    private function markPaid(Payment $payment, ?string $settledAt): void
    {
        DB::transaction(function () use ($payment, $settledAt): void {
            $locked = Payment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === Payment::STATUS_APPROVED) {
                return; // Sudah diproses, jaga idempotensi.
            }

            $locked->update([
                'status' => Payment::STATUS_APPROVED,
                // Tanggal bayar diambil dari Midtrans, bukan waktu notifikasi.
                'paid_at' => $settledAt !== null
                    ? Carbon::parse($settledAt)->toDateString()
                    : now()->toDateString(),
                'verified_at' => now(),
            ]);

            Invoice::query()
                ->whereKey($locked->invoice_id)
                ->lockForUpdate()
                ->first()
                ?->update(['status' => Invoice::STATUS_PAID]);
        });
    }

    private function markFailed(Payment $payment, string $transactionStatus): void
    {
        DB::transaction(function () use ($payment, $transactionStatus): void {
            $locked = Payment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === Payment::STATUS_APPROVED) {
                return; // Pembayaran lunas tidak dibatalkan oleh notifikasi susulan.
            }

            $locked->update([
                'status' => Payment::STATUS_REJECTED,
                'reject_reason' => 'Pembayaran gateway: '.$transactionStatus,
            ]);

            $invoice = Invoice::query()->whereKey($locked->invoice_id)->lockForUpdate()->first();

            if ($invoice !== null && $invoice->status === Invoice::STATUS_PENDING) {
                $invoice->update([
                    'status' => Carbon::parse($invoice->due_date)->lt(now()->startOfDay())
                        ? Invoice::STATUS_OVERDUE
                        : Invoice::STATUS_UNPAID,
                ]);
            }
        });
    }
}
