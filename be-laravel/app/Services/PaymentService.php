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
 * - Pembayaran harus melunasi seluruh saldo tersisa pada tagihan.
 * - Bukti transfer disimpan pada penyimpanan privat.
 * - Verifikasi hanya oleh pemilik dan bersifat transaksional.
 * - Setiap percobaan pembayaran tetap tersimpan sebagai histori.
 */
class PaymentService
{
    public function __construct(
        private readonly ImageStorageService $storage,
        private readonly Notifier $notifier,
    ) {}

    /**
     * Menyimpan percobaan pembayaran transfer dari penyewa.
     */
    public function submitTransfer(Invoice $invoice, array $data, UploadedFile $proof): Payment
    {
        $this->assertPayable($invoice);

        if ((int) $data['amount'] !== $this->outstandingAmount($invoice)) {
            throw ApiException::unprocessable(
                'Nominal harus sama dengan sisa tagihan setelah kredit dan pembayaran sebelumnya.',
                'PAYMENT_AMOUNT_MISMATCH',
                ['amount' => ['Nominal harus sama dengan sisa tagihan.']],
            );
        }

        $path = $this->storage->storeImageOrDocument($proof, 'payments');

        $payment = DB::transaction(function () use ($invoice, $data, $path): Payment {
            $lockedInvoice = Invoice::query()->whereKey($invoice->id)->lockForUpdate()->firstOrFail();
            $this->assertPayable($lockedInvoice);
            if ((int) $data['amount'] !== $this->outstandingAmount($lockedInvoice)) {
                throw ApiException::conflict(
                    'Sisa tagihan berubah. Muat ulang sebelum mengirim pembayaran.',
                    'INVOICE_BALANCE_CHANGED',
                );
            }

            $this->supersedePendingGateway($lockedInvoice);

            $payment = Payment::create([
                'invoice_id' => $lockedInvoice->id,
                'method' => 'transfer',
                'amount' => (int) $data['amount'],
                'paid_at' => $data['paid_at'],
                'proof_path' => $path,
                'status' => Payment::STATUS_PENDING,
            ]);

            $lockedInvoice->update(['status' => Invoice::STATUS_PENDING]);

            return $payment;
        });

        $invoice->loadMissing('occupancy.user');
        $tenantName = $invoice->occupancy?->user?->name ?? 'Penyewa';

        $this->notifier->toOwners(
            'payment_submitted',
            'Bukti transfer baru',
            "{$tenantName} mengunggah bukti transfer untuk tagihan {$invoice->number}. Tinjau dan verifikasi pembayaran.",
            "payment-submitted:{$payment->id}",
            ['payment_id' => $payment->id, 'invoice_id' => $invoice->id],
        );

        return $payment;
    }

    /**
     * Memverifikasi atau menolak bukti pembayaran oleh pemilik.
     */
    public function verify(Payment $payment, string $decision, ?string $reason, User $owner): Payment
    {
        $verified = DB::transaction(function () use ($payment, $decision, $reason, $owner): Payment {
            $payment = Payment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();

            // Diperiksa setelah lock: dua keputusan yang masuk bersamaan tidak saling menimpa.
            if ($payment->status !== Payment::STATUS_PENDING) {
                throw ApiException::conflict(
                    'Pembayaran ini sudah diproses sebelumnya.',
                    'PAYMENT_ALREADY_PROCESSED',
                );
            }

            $invoice = Invoice::query()->whereKey($payment->invoice_id)->lockForUpdate()->firstOrFail();

            if ($decision === 'accept') {
                $payment->update([
                    'status' => Payment::STATUS_APPROVED,
                    'reject_reason' => null,
                    'verified_by' => $owner->id,
                    'verified_at' => now(),
                ]);

                $approved = (int) $invoice->payments()
                    ->where('status', Payment::STATUS_APPROVED)
                    ->sum('amount');
                $invoice->update([
                    'status' => $approved >= (int) $invoice->amount
                        ? Invoice::STATUS_PAID
                        : $this->unpaidStatusFor($invoice),
                ]);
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

        $verified->loadMissing('invoice.occupancy');
        $invoice = $verified->invoice;
        $tenantId = $invoice?->occupancy?->user_id;

        if ($invoice !== null && $tenantId !== null) {
            if ($decision === 'accept') {
                $this->notifier->send(
                    $tenantId,
                    'payment_verified',
                    'Pembayaran diterima',
                    "Bukti transfer untuk tagihan {$invoice->number} telah diterima.",
                    "payment-verified:{$verified->id}",
                    ['payment_id' => $verified->id, 'invoice_id' => $invoice->id],
                );
            } else {
                $reasonText = $reason ? " Alasan: {$reason}" : '';

                $this->notifier->send(
                    $tenantId,
                    'payment_rejected',
                    'Bukti pembayaran ditolak',
                    "Bukti transfer untuk tagihan {$invoice->number} ditolak.{$reasonText}",
                    "payment-rejected:{$verified->id}",
                    ['payment_id' => $verified->id, 'invoice_id' => $invoice->id],
                );
            }
        }

        return $verified;
    }

    /**
     * Mencatat pembayaran tunai yang diterima pemilik.
     */
    public function recordCash(Invoice $invoice, array $data, User $owner): Payment
    {
        return DB::transaction(function () use ($invoice, $data, $owner): Payment {
            $lockedInvoice = Invoice::query()->whereKey($invoice->id)->lockForUpdate()->firstOrFail();
            $this->assertPayable($lockedInvoice);
            if ((int) $data['amount'] !== $this->outstandingAmount($lockedInvoice)) {
                throw ApiException::unprocessable(
                    'Nominal pembayaran tunai harus sama dengan sisa tagihan.',
                    'PAYMENT_AMOUNT_MISMATCH',
                    ['amount' => ['Nominal harus sama dengan sisa tagihan.']],
                );
            }

            $this->supersedePendingGateway($lockedInvoice);

            $payment = Payment::create([
                'invoice_id' => $lockedInvoice->id,
                'method' => 'cash',
                'amount' => (int) $data['amount'],
                'paid_at' => $data['paid_at'],
                'proof_path' => null,
                'status' => Payment::STATUS_APPROVED,
                'verified_by' => $owner->id,
                'verified_at' => now(),
            ]);

            $lockedInvoice->update(['status' => Invoice::STATUS_PAID]);

            return $payment;
        });
    }

    public function outstandingAmount(Invoice $invoice): int
    {
        $approved = (int) $invoice->payments()
            ->where('status', Payment::STATUS_APPROVED)
            ->sum('amount');

        return max(0, (int) $invoice->amount - $approved);
    }

    /**
     * Transaksi Snap yang dibuka tapi belum dibayar digantikan oleh jalur
     * transfer/tunai, agar pemilik tidak melihat dua pembayaran menunggu.
     */
    private function supersedePendingGateway(Invoice $invoice): void
    {
        $invoice->payments()
            ->where('method', Payment::METHOD_GATEWAY)
            ->where('status', Payment::STATUS_PENDING)
            ->update([
                'status' => Payment::STATUS_REJECTED,
                'reject_reason' => 'Digantikan pembayaran transfer atau tunai.',
            ]);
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
