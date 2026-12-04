<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class InvoiceManagementController extends Controller
{
    /**
     * Membatalkan tagihan yang belum dibayar atau sudah terlambat.
     */
    public function cancel(Request $request, Invoice $invoice)
    {
        $validated = $request->validate([
            'cancel_reason' => ['required', 'string', 'max:2000'],
        ]);

        $cancelledInvoice = DB::transaction(function () use ($invoice, $validated) {
            $currentInvoice = Invoice::query()
                ->whereKey($invoice->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! in_array($currentInvoice->status, [
                Invoice::STATUS_UNPAID,
                Invoice::STATUS_OVERDUE,
            ], true)) {
                return null;
            }

            $currentInvoice->update([
                'status' => Invoice::STATUS_CANCELLED,
                'cancel_reason' => $validated['cancel_reason'],
            ]);

            return $currentInvoice->fresh();
        });

        if (! $cancelledInvoice) {
            return ApiResponse::error(
                'Tagihan tidak dapat dibatalkan karena statusnya bukan unpaid atau overdue.',
                409,
                'INVOICE_CANCELLATION_CONFLICT'
            );
        }

        return ApiResponse::success(
            $cancelledInvoice,
            'Tagihan berhasil dibatalkan.'
        );
    }

    /**
     * Menerbitkan tagihan baru berdasarkan tagihan yang dibatalkan.
     */
    public function reissue(Invoice $invoice)
    {
        $newInvoice = DB::transaction(function () use ($invoice) {
            $currentInvoice = Invoice::query()
                ->whereKey($invoice->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($currentInvoice->status !== Invoice::STATUS_CANCELLED) {
                return null;
            }

            return Invoice::create([
                'number' => $this->generateInvoiceNumber(
                    $currentInvoice->period_start
                ),
                'occupancy_id' => $currentInvoice->occupancy_id,
                'period_start' => $currentInvoice->period_start,
                'period_end' => $currentInvoice->period_end,
                'period_months' => $currentInvoice->period_months,
                'amount' => $currentInvoice->amount,
                'due_date' => $currentInvoice->due_date,
                'status' => Invoice::STATUS_UNPAID,
                'cancel_reason' => null,
            ]);
        });

        if (! $newInvoice) {
            return ApiResponse::error(
                'Tagihan hanya dapat diterbitkan ulang jika statusnya cancelled.',
                409,
                'INVOICE_REISSUE_CONFLICT'
            );
        }

        return ApiResponse::success(
            $newInvoice,
            'Tagihan berhasil diterbitkan ulang.',
            201
        );
    }

    /**
     * Membuat nomor tagihan baru dengan format INV-YYYYMM-XXXX.
     */
    private function generateInvoiceNumber($periodStart): string
    {
        $prefix = 'INV-'.$periodStart->format('Ym').'-';

        $existingNumbers = Invoice::query()
            ->where('number', 'like', $prefix.'%')
            ->pluck('number');

        $lastSequence = $existingNumbers
            ->map(fn ($number) => (int) substr($number, strlen($prefix)))
            ->max() ?? 0;

        $sequence = $lastSequence + 1;

        do {
            $number = $prefix.str_pad(
                (string) $sequence,
                4,
                '0',
                STR_PAD_LEFT
            );

            $sequence++;
        } while (Invoice::where('number', $number)->exists());

        return $number;
    }
}
