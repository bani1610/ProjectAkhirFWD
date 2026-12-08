<?php

namespace App\Http\Controllers\Api\V1\Gateway;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Reservation;
use App\Services\Gateway\MidtransService;
use App\Services\Notifier;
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
    public function __construct(
        private readonly MidtransService $midtrans,
        private readonly Notifier $notifier,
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
        $transactionStatus = (string) ($payload['transaction_status'] ?? '');
        $fraudStatus = (string) ($payload['fraud_status'] ?? 'accept');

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

            $result = $this->midtrans->interpretStatus($transactionStatus, $fraudStatus);
            if ($result['paid']) {
                if ($this->markReservationPaid($reservation, $payload['settlement_time'] ?? null)) {
                    $this->notifier->toOwners(
                        'reservation_paid',
                        'DP reservasi diterima',
                        "{$reservation->guest_name} telah membayar DP kamar {$reservation->room?->number}. Tinjau reservasi untuk membuat akun penyewa.",
                        "reservation-paid:{$reservation->id}",
                    );
                }
            } elseif ($result['failed']) {
                $this->markReservationFailed($reservation);
            }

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

            $invoice = Invoice::query()
                ->whereKey($locked->invoice_id)
                ->lockForUpdate()
                ->first();

            if ($invoice !== null) {
                $approved = (int) $invoice->payments()
                    ->where('status', Payment::STATUS_APPROVED)
                    ->sum('amount');
                $invoice->update([
                    'status' => $approved >= (int) $invoice->amount
                        ? Invoice::STATUS_PAID
                        : (Carbon::parse($invoice->due_date)->lt(now()->startOfDay())
                            ? Invoice::STATUS_OVERDUE
                            : Invoice::STATUS_UNPAID),
                ]);
            }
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

    private function markReservationPaid(Reservation $reservation, ?string $settledAt): bool
    {
        return DB::transaction(function () use ($reservation, $settledAt): bool {
            $locked = Reservation::query()
                ->whereKey($reservation->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->status !== Reservation::STATUS_PENDING_PAYMENT) {
                if ($locked->status !== Reservation::STATUS_PAID) {
                    Log::error('DP berhasil diterima untuk reservasi yang sudah tidak aktif.', [
                        'reservation_id' => $locked->id,
                        'status' => $locked->status,
                    ]);
                    $locked->update([
                        'status' => Reservation::STATUS_PAYMENT_CONFLICT,
                        'paid_at' => $settledAt !== null ? Carbon::parse($settledAt) : now(),
                    ]);
                }

                return false;
            }

            $room = \App\Models\Room::query()
                ->whereKey($locked->room_id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($room->status !== \App\Models\Room::STATUS_RESERVED) {
                Log::error('DP berhasil diterima tetapi kamar reservasi tidak lagi terkunci.', [
                    'reservation_id' => $locked->id,
                    'room_status' => $room->status,
                ]);
                $locked->update([
                    'status' => Reservation::STATUS_PAYMENT_CONFLICT,
                    'paid_at' => $settledAt !== null ? Carbon::parse($settledAt) : now(),
                ]);

                return false;
            }

            $locked->update([
                'status' => Reservation::STATUS_PAID,
                'paid_at' => $settledAt !== null ? Carbon::parse($settledAt) : now(),
            ]);

            return true;
        });
    }

    private function markReservationFailed(Reservation $reservation): void
    {
        DB::transaction(function () use ($reservation): void {
            $locked = Reservation::query()
                ->whereKey($reservation->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($locked->status !== Reservation::STATUS_PENDING_PAYMENT) {
                return;
            }

            $locked->update(['status' => Reservation::STATUS_EXPIRED]);
            \App\Models\Room::query()
                ->whereKey($locked->room_id)
                ->where('status', \App\Models\Room::STATUS_RESERVED)
                ->update(['status' => \App\Models\Room::STATUS_VACANT]);
        });
    }
}
