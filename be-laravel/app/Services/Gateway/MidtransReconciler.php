<?php

namespace App\Services\Gateway;

use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\Room;
use App\Services\Notifier;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Menyamakan status pembayaran internal dengan status transaksi Midtrans.
 *
 * Dipakai oleh dua jalur:
 * - webhook (produksi, Midtrans memanggil server), dan
 * - sinkronisasi manual setelah Snap sukses (lingkungan lokal yang tidak
 *   dapat menerima webhook dari internet).
 */
class MidtransReconciler
{
    public function __construct(
        private readonly MidtransService $midtrans,
        private readonly Notifier $notifier,
    ) {}

    /**
     * Menanyakan status reservasi ke Midtrans lalu menerapkannya.
     *
     * @return array{status: string, paid: bool, found: bool}
     */
    public function syncReservation(Reservation $reservation): array
    {
        $payload = $this->midtrans->transactionStatus($reservation->gateway_reference);

        if ($payload === null) {
            return [
                'status' => $reservation->fresh()->status,
                'paid' => $reservation->fresh()->status === Reservation::STATUS_PAID,
                'found' => false,
            ];
        }

        return $this->applyReservationStatus($reservation, $payload);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{status: string, paid: bool, found: bool}
     */
    public function applyReservationStatus(Reservation $reservation, array $payload): array
    {
        $grossAmount = (int) round((float) ($payload['gross_amount'] ?? 0));

        if ($grossAmount !== 0 && $grossAmount !== (int) $reservation->dp_amount) {
            Log::error('Nominal notifikasi DP reservasi tidak sesuai.', [
                'reservation_id' => $reservation->id,
                'gross_amount' => $payload['gross_amount'] ?? null,
            ]);

            return [
                'status' => $reservation->fresh()->status,
                'paid' => false,
                'found' => true,
            ];
        }

        $result = $this->midtrans->interpretStatus(
            (string) ($payload['transaction_status'] ?? ''),
            (string) ($payload['fraud_status'] ?? 'accept'),
        );

        if ($result['paid']) {
            if ($this->markReservationPaid($reservation, $payload['settlement_time'] ?? null)) {
                $this->notifier->toOwners(
                    'reservation_paid',
                    'DP reservasi diterima',
                    "{$reservation->guest_name} telah membayar DP kamar {$reservation->room?->number}. Tinjau reservasi untuk membuat akun penyewa.",
                    "reservation-paid:{$reservation->id}",
                    ['reservation_id' => $reservation->id],
                );
            }
        } elseif ($result['failed']) {
            $this->markReservationFailed($reservation);
        }

        $fresh = $reservation->fresh();

        return [
            'status' => $fresh->status,
            'paid' => $fresh->status === Reservation::STATUS_PAID,
            'found' => true,
        ];
    }

    /**
     * Menanyakan status transaksi tagihan ke Midtrans lalu menerapkannya.
     *
     * @return array{status: string, paid: bool, found: bool}
     */
    public function syncPayment(Payment $payment): array
    {
        $reference = (string) $payment->gateway_reference;

        if ($reference === '') {
            return [
                'status' => $payment->fresh()->status,
                'paid' => $payment->fresh()->status === Payment::STATUS_APPROVED,
                'found' => false,
            ];
        }

        $payload = $this->midtrans->transactionStatus($reference);

        if ($payload === null) {
            return [
                'status' => $payment->fresh()->status,
                'paid' => $payment->fresh()->status === Payment::STATUS_APPROVED,
                'found' => false,
            ];
        }

        return $this->applyPaymentStatus($payment, $payload);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{status: string, paid: bool, found: bool}
     */
    public function applyPaymentStatus(Payment $payment, array $payload): array
    {
        $result = $this->midtrans->interpretStatus(
            (string) ($payload['transaction_status'] ?? ''),
            (string) ($payload['fraud_status'] ?? 'accept'),
        );

        if ($result['paid']) {
            $grossAmount = (int) round((float) ($payload['gross_amount'] ?? 0));

            if ($grossAmount !== (int) $payment->amount) {
                // Lunas hanya diakui bila nominal Midtrans sama dengan transaksi internal.
                Log::error('Nominal notifikasi pembayaran tagihan tidak sesuai.', [
                    'payment_id' => $payment->id,
                    'gross_amount' => $payload['gross_amount'] ?? null,
                    'expected' => $payment->amount,
                ]);
            } elseif ($this->markPaid($payment, $payload['settlement_time'] ?? null) === 'conflict') {
                $payment->loadMissing('invoice');
                $number = $payment->invoice?->number ?? '#'.$payment->invoice_id;
                $this->notifier->toOwners(
                    'payment_conflict',
                    'Pembayaran gateway perlu diperiksa',
                    "Midtrans melaporkan pembayaran lunas untuk tagihan {$number}, tetapi transaksi itu sudah digantikan pembayaran lain. Periksa apakah penyewa membayar dua kali.",
                    "payment-conflict:{$payment->id}",
                    ['payment_id' => $payment->id, 'invoice_id' => $payment->invoice_id],
                );
            }
        } elseif ($result['failed']) {
            $this->markFailed($payment, (string) ($payload['transaction_status'] ?? 'failed'));
        }

        $fresh = $payment->fresh();

        return [
            'status' => $fresh->status,
            'paid' => $fresh->status === Payment::STATUS_APPROVED,
            'found' => true,
        ];
    }

    /**
     * @return 'approved'|'already'|'conflict'
     */
    private function markPaid(Payment $payment, ?string $settledAt): string
    {
        return DB::transaction(function () use ($payment, $settledAt): string {
            $locked = Payment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === Payment::STATUS_APPROVED) {
                return 'already'; // Sudah diproses, jaga idempotensi.
            }

            if ($locked->status !== Payment::STATUS_PENDING) {
                // Transaksi yang sudah digantikan transfer/tunai/Snap baru tidak boleh
                // otomatis lunas: tagihan bisa terhitung dibayar dua kali.
                $marker = 'KONFLIK: Midtrans melaporkan lunas setelah transaksi ini digantikan.';
                if (! str_starts_with((string) $locked->reject_reason, 'KONFLIK:')) {
                    Log::error('Settlement Midtrans untuk pembayaran yang sudah ditolak.', [
                        'payment_id' => $locked->id,
                        'reject_reason' => $locked->reject_reason,
                    ]);
                    $locked->update(['reject_reason' => $marker.' Sebelumnya: '.$locked->reject_reason]);

                    return 'conflict';
                }

                return 'already';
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

            return 'approved';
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

            // paid_at terisi: DP sudah pernah dicatat, ini notifikasi Midtrans yang diulang.
            if ($locked->paid_at !== null) {
                return false;
            }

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

            $room = Room::query()
                ->whereKey($locked->room_id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($room->status !== Room::STATUS_RESERVED) {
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
            Room::query()
                ->whereKey($locked->room_id)
                ->where('status', Room::STATUS_RESERVED)
                ->update(['status' => Room::STATUS_VACANT]);
        });
    }
}
