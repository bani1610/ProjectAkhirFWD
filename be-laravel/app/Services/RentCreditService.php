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
