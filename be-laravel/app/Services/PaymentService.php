<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Alur pembayaran tagihan (API Specification 5.9, 5.10, 5.11).
 *
 * Aturan yang diterapkan:
 * - Pembayaran harus penuh; pembayaran sebagian tidak didukung.
 * - Bukti transfer disimpan pada penyimpanan privat.
 * - Verifikasi hanya oleh pemilik dan bersifat transaksional.
 * - Setiap percobaan pembayaran tetap tersimpan sebagai histori.
 */
class PaymentService
{
    public function __construct(private readonly ImageStorageService $storage) {}

    /**
     * Menyimpan percobaan pembayaran transfer dari penyewa.
     */
    public function submitTransfer(Invoice $invoice, array $data, UploadedFile $proof): Payment
    {
        $this->assertPayable($invoice);

        if ((int) $data['amount'] !== (int) $invoice->amount) {
            throw ApiException::unprocessable(
                'Pembayaran harus penuh sesuai nilai tagihan.',
                'PAYMENT_AMOUNT_MISMATCH',
                ['amount' => ['Nominal harus sama dengan nilai tagihan.']],
            );
        }

        $path = $this->storage->storeImageOrDocument($proof, 'payments');

        return DB::transaction(function () use ($invoice, $data, $path): Payment {
            $payment = Payment::create([
                'invoice_id' => $invoice->id,
                'method' => 'transfer',
                'amount' => (int) $data['amount'],
                'paid_at' => $data['paid_at'],
                'proof_path' => $path,
                'status' => Payment::STATUS_PENDING,
            ]);

            $invoice->update(['status' => Invoice::STATUS_PENDING]);

            return $payment;
        });
    }

    /**
     * Memverifikasi atau menolak bukti pembayaran oleh pemilik.
     */
    public function verify(Payment $payment, string $decision, ?string $reason, User $owner): Payment
    {
        if ($payment->status !== Payment::STATUS_PENDING) {
            throw ApiException::conflict(
                'Pembayaran ini sudah diproses sebelumnya.',
                'PAYMENT_ALREADY_PROCESSED',
            );
        }

        return DB::transaction(function () use ($payment, $decision, $reason, $owner): Payment {
            $payment = Payment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();
            $invoice = Invoice::query()->whereKey($payment->invoice_id)->lockForUpdate()->firstOrFail();

            if ($decision === 'accept') {
                $payment->update([
                    'status' => Payment::STATUS_APPROVED,
                    'reject_reason' => null,
                    'verified_by' => $owner->id,
                    'verified_at' => now(),
                ]);

                $invoice->update(['status' => Invoice::STATUS_PAID]);
            } else {
                $payment->update([
                    'status' => Payment::STATUS_REJECTED,
                    'reject_reason' => $reason,
                    'verified_by' => $owner->id,
                    'verified_at' => now(),
                ]);

                // Tagihan kembali ke status sebelum bukti diunggah.
                $invoice->update(['status' => $this->unpaidStatusFor($invoice)]);
            }

            return $payment->fresh();
        });
    }

    /**
     * Mencatat pembayaran tunai yang diterima pemilik.
     */
    public function recordCash(Invoice $invoice, array $data, User $owner): Payment
    {
        $this->assertPayable($invoice);

        if ((int) $data['amount'] !== (int) $invoice->amount) {
            throw ApiException::unprocessable(
                'Pembayaran tunai harus penuh sesuai nilai tagihan.',
                'PAYMENT_AMOUNT_MISMATCH',
                ['amount' => ['Nominal harus sama dengan nilai tagihan.']],
            );
        }

        return DB::transaction(function () use ($invoice, $data, $owner): Payment {
            $payment = Payment::create([
                'invoice_id' => $invoice->id,
                'method' => 'cash',
                'amount' => (int) $data['amount'],
                'paid_at' => $data['paid_at'],
                'proof_path' => null,
                'status' => Payment::STATUS_APPROVED,
                'verified_by' => $owner->id,
                'verified_at' => now(),
            ]);

            $invoice->update(['status' => Invoice::STATUS_PAID]);

            return $payment;
        });
    }

    /** Tagihan hanya dapat dibayar saat belum lunas dan belum menunggu verifikasi. */
    private function assertPayable(Invoice $invoice): void
    {
        if (! in_array($invoice->status, [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE], true)) {
            throw ApiException::conflict(
                'Tagihan ini tidak dapat dibayar pada status saat ini.',
                'INVOICE_NOT_PAYABLE',
            );
        }
    }

    /** Status tagihan setelah pembayaran ditolak atau dibatalkan. */
    private function unpaidStatusFor(Invoice $invoice): string
    {
        return Carbon::parse($invoice->due_date)->lt(Carbon::today())
            ? Invoice::STATUS_OVERDUE
            : Invoice::STATUS_UNPAID;
    }
}
