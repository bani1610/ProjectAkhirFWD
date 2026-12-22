<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\Setting;
use App\Services\ImageStorageService;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Response;

/**
 * Kuitansi PDF untuk tagihan yang sudah lunas (F-BILL-08).
 *
 * Penyewa dapat mengunduh kuitansinya sendiri lewat endpoint tenant;
 * pemilik dapat mengunduh kuitansi pembayaran mana pun yang sudah diterima.
 */
class ReceiptController extends Controller
{
    /** GET /owner/payments/{payment}/receipt */
    public function owner(Payment $payment, ImageStorageService $storage): Response
    {
        if ($payment->status !== Payment::STATUS_APPROVED) {
            abort(409, 'Kuitansi hanya tersedia untuk pembayaran yang sudah diterima.');
        }

        return $this->build($payment, $storage);
    }

    /**
     * Membangun PDF kuitansi dari data pembayaran.
     */
    private function build(Payment $payment, ImageStorageService $storage): Response
    {
        $payment->load([
            'invoice.occupancy.user:id,name,phone',
            'invoice.occupancy.room:id,number,floor',
            'invoice.payments',
            'verifier:id,name',
        ]);

        $invoice = $payment->invoice;
        $tenant = $invoice?->occupancy?->user;

        $pdf = Pdf::loadView('receipts.payment', [
            'payment' => $payment,
            'invoice' => $invoice,
            'tenant' => $tenant,
            'room' => $invoice?->occupancy?->room,
            'kostName' => Setting::get('kost_name', 'KostKuy'),
            'kostAddress' => Setting::get('kost_address'),
            'kostWhatsapp' => Setting::get('kost_whatsapp'),
            'issuedAt' => now(),
        ])->setPaper('a5');

        $filename = 'kuitansi-'.($invoice?->number ?? $payment->id).'.pdf';

        return $pdf->download($filename);
    }
}
