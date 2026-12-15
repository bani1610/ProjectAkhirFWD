<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Payment;
use Illuminate\Support\Facades\DB;

class RentCreditService
{
    public function applyToInvoice(Occupancy $occupancy, Invoice $invoice): int
    {
        return DB::transaction(function () use ($occupancy, $invoice): int {
            $lockedOccupancy = Occupancy::query()
                ->whereKey($occupancy->id)
                ->lockForUpdate()
                ->firstOrFail();
            $lockedInvoice = Invoice::query()
                ->whereKey($invoice->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! in_array($lockedInvoice->status, [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE], true)) {
                return 0;
            }

            $balance = (int) $lockedOccupancy->rent_credit_balance;
            $approved = (int) $lockedInvoice->payments()
                ->where('status', Payment::STATUS_APPROVED)
                ->sum('amount');
            $amount = min($balance, max(0, (int) $lockedInvoice->amount - $approved));

            if ($amount === 0) {
                return 0;
            }

            Payment::create([
                'invoice_id' => $lockedInvoice->id,
                'method' => Payment::METHOD_RENT_CREDIT,
                'amount' => $amount,
                'paid_at' => now()->toDateString(),
                'proof_path' => null,
                'status' => Payment::STATUS_APPROVED,
                'verified_at' => now(),
            ]);

            $lockedOccupancy->decrement('rent_credit_balance', $amount);
            if ($approved + $amount >= (int) $lockedInvoice->amount) {
                $lockedInvoice->update(['status' => Invoice::STATUS_PAID]);
            }

            return $amount;
        });
    }

    /**
     * Mengembalikan kredit yang sudah memotong tagihan yang dibatalkan ke saldo
     * penyewa. Pembayaran kredit tidak dihapus, hanya ditandai ditolak agar
     * riwayatnya tetap ada. Dipanggil di dalam transaksi pembatalan.
     */
    public function refundFromInvoice(Invoice $invoice): int
    {
        $payments = $invoice->payments()
            ->where('method', Payment::METHOD_RENT_CREDIT)
            ->where('status', Payment::STATUS_APPROVED)
            ->lockForUpdate()
            ->get();
        $total = (int) $payments->sum('amount');

        if ($total === 0) {
            return 0;
        }

        $payments->each->update([
            'status' => Payment::STATUS_REJECTED,
            'reject_reason' => 'Kredit sewa dikembalikan karena tagihan dibatalkan.',
        ]);
        Occupancy::query()
            ->whereKey($this->creditOccupancy($invoice)->id)
            ->increment('rent_credit_balance', $total);

        return $total;
    }

    /**
     * Hunian yang memegang saldo kredit untuk tagihan ini. Saldo ikut pindah
     * saat pindah kamar, jadi yang dipakai hunian aktif penyewa bila ada.
     */
    public function creditOccupancy(Invoice $invoice): Occupancy
    {
        $occupancy = $invoice->occupancy;

        return Occupancy::query()
            ->where('user_id', $occupancy->user_id)
            ->where('status', Occupancy::STATUS_ACTIVE)
            ->first() ?? $occupancy;
    }

    public function applyAvailable(Occupancy $occupancy): void
    {
        $invoices = $occupancy->invoices()
            ->whereIn('status', [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE])
            ->orderBy('period_start')
            ->get();

        foreach ($invoices as $invoice) {
            if ((int) $occupancy->fresh()->rent_credit_balance === 0) {
                return;
            }

            $this->applyToInvoice($occupancy, $invoice);
        }
    }
}
