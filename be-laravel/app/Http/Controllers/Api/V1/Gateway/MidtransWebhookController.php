<?php

namespace App\Http\Controllers\Api\V1\Gateway;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Payment;
use App\Models\Reservation;
use App\Services\Gateway\MidtransReconciler;
use App\Services\Gateway\MidtransService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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
    public function __construct(
        private readonly MidtransService $midtrans,
        private readonly MidtransReconciler $reconciler,
    ) {}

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

        if (str_starts_with($orderId, 'RSV-')) {
            $reservation = Reservation::query()
                ->where('gateway_reference', $orderId)
                ->first();

            if ($reservation === null) {
                Log::warning('Notifikasi Midtrans untuk reservasi yang tidak dikenal.', ['order_id' => $orderId]);

                return ApiResponse::success(null, 'Notifikasi diterima.');
            }

            if ((int) round((float) ($payload['gross_amount'] ?? 0)) !== $reservation->dp_amount) {
                Log::error('Nominal notifikasi DP reservasi tidak sesuai.', [
                    'reservation_id' => $reservation->id,
                    'gross_amount' => $payload['gross_amount'] ?? null,
                ]);

                return ApiResponse::error('Nominal pembayaran tidak sesuai.', 422, 'RESERVATION_AMOUNT_MISMATCH');
            }

            $this->reconciler->applyReservationStatus($reservation, $payload);

            return ApiResponse::success(null, 'Notifikasi reservasi diproses.');
        }

        $payment = Payment::query()
            ->where('gateway_reference', $orderId)
            ->first();

        if ($payment === null) {
            // Bukan transaksi yang kita kenal; jawab 200 agar Midtrans tidak
            // mengulang tanpa henti, tetapi catat untuk penelusuran.
            Log::warning('Notifikasi Midtrans untuk order yang tidak dikenal.', ['order_id' => $orderId]);

            return ApiResponse::success(null, 'Notifikasi diterima.');
        }

        // Status pending tidak mengubah apa pun.
        $this->reconciler->applyPaymentStatus($payment, $payload);

        return ApiResponse::success(null, 'Notifikasi diproses.');
    }
}
