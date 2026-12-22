<?php

namespace App\Http\Controllers\Api\V1\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\Setting;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;

/**
 * Kuitansi PDF untuk penyewa (API Specification 4.5).
 */
class ReceiptController extends Controller
{
    /** GET /tenant/payments/{payment}/receipt */
    public function show(Request $request, Payment $payment)
    {
        $payment->load([
            'invoice.occupancy.user:id,name,phone',
            'invoice.occupancy.room:id,number,floor',
            'invoice.payments',
            'verifier:id,name',
        ]);

        // Penyewa hanya boleh mengunduh kuitansi miliknya sendiri.
        if ($payment->invoice?->occupancy?->user_id !== $request->user()->id) {
            abort(404, 'Kuitansi tidak ditemukan.');
        }

        if ($payment->status !== Payment::STATUS_APPROVED) {
            abort(409, 'Kuitansi hanya tersedia untuk pembayaran yang sudah diterima.');
        }

        $invoice = $payment->invoice;

        $pdf = Pdf::loadView('receipts.payment', [
            'payment' => $payment,
            'invoice' => $invoice,
            'tenant' => $invoice?->occupancy?->user,
            'room' => $invoice?->occupancy?->room,
            'kostName' => Setting::get('kost_name', 'KostKuy'),
            'kostAddress' => Setting::get('kost_address'),
            'kostWhatsapp' => Setting::get('kost_whatsapp'),
            'issuedAt' => now(),
        ])->setPaper('a5');

        return $pdf->download('kuitansi-'.($invoice?->number ?? $payment->id).'.pdf');
    }
}
