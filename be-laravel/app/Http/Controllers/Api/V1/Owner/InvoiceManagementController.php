<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Services\InvoiceService;
use App\Services\RentCreditService;
use Illuminate\Database\UniqueConstraintViolationException;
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

            // Kredit/DP yang sudah memotong tagihan ini tidak boleh ikut hangus.
            app(RentCreditService::class)->refundFromInvoice($currentInvoice);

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
        try {
            $newInvoice = DB::transaction(function () use ($invoice) {
                $currentInvoice = Invoice::query()
                    ->whereKey($invoice->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                if ($currentInvoice->status !== Invoice::STATUS_CANCELLED) {
                    return null;
                }

                // Scheduler boleh sudah menerbitkan ulang periode ini; jangan sampai ada dua tagihan aktif.
                $userId = $currentInvoice->occupancy->user_id;
                $periodTaken = Invoice::query()
                    ->whereHas('occupancy', fn ($q) => $q->where('user_id', $userId))
                    ->whereDate('period_start', $currentInvoice->period_start)
                    ->where('status', '!=', Invoice::STATUS_CANCELLED)
                    ->lockForUpdate()
                    ->exists();

                if ($periodTaken) {
                    return false;
                }

                $reissued = Invoice::create([
                    'number' => app(InvoiceService::class)->generateNumber(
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

                // Kredit yang dikembalikan saat pembatalan langsung dipakai lagi, sama seperti tagihan baru.
                $credits = app(RentCreditService::class);
                $credits->applyToInvoice($credits->creditOccupancy($reissued), $reissued);

                return $reissued->fresh();
            });
        } catch (UniqueConstraintViolationException) {
            // Penerbitan lain untuk periode yang sama lolos bersamaan; unique index menahannya.
            $newInvoice = false;
        }

        if ($newInvoice === false) {
            return ApiResponse::error(
                'Periode ini sudah punya tagihan aktif. Gunakan tagihan tersebut, tidak perlu diterbitkan ulang.',
                409,
                'INVOICE_PERIOD_ALREADY_BILLED'
            );
        }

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
}
