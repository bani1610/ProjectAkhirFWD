<?php

namespace App\Http\Controllers\Api\V1\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Gateway\MidtransService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

/**
 * Pembuatan transaksi Snap untuk pembayaran tagihan (di luar MVP).
 *
 * Penyewa hanya dapat membuat transaksi untuk tagihannya sendiri.
 */
class GatewayPaymentController extends Controller
{
    public function __construct(private readonly MidtransService $midtrans) {}

    /** POST /tenant/invoices/{invoice}/snap-token */
    public function snapToken(Request $request, Invoice $invoice): JsonResponse
    {
        Gate::authorize('view', $invoice);

        if (! $this->isPayable($invoice)) {
            return ApiResponse::error(
                'Tagihan ini tidak dapat dibayar pada status saat ini.',
                409,
                'INVOICE_NOT_PAYABLE',
            );
        }

        $amount = (int) $invoice->amount - (int) $invoice->payments()
            ->where('status', Payment::STATUS_APPROVED)
            ->sum('amount');
        if ($amount < 1) {
            return ApiResponse::error('Tagihan ini sudah lunas.', 409, 'INVOICE_NOT_PAYABLE');
        }

        $orderId = $this->makeOrderId($invoice);

        $snap = $this->midtrans->createSnapTransaction($invoice, $orderId, $amount);

        $payment = DB::transaction(function () use ($invoice, $orderId, $amount): Payment {
            // Transaksi gateway yang masih menggantung digantikan, agar
            // tagihan tidak menumpuk banyak transaksi aktif sekaligus.
            $invoice->payments()
                ->where('method', Payment::METHOD_GATEWAY)
                ->where('status', Payment::STATUS_PENDING)
                ->update([
                    'status' => Payment::STATUS_REJECTED,
                    'reject_reason' => 'Digantikan transaksi pembayaran yang lebih baru.',
                ]);

            $payment = Payment::create([
                'invoice_id' => $invoice->id,
                'method' => Payment::METHOD_GATEWAY,
                'amount' => $amount,
                // Tanggal bayar baru diisi saat Midtrans mengonfirmasi lunas.
                'paid_at' => null,
                'proof_path' => null,
                'gateway_reference' => $orderId,
                'status' => Payment::STATUS_PENDING,
            ]);

            // Membuka Snap belum berarti membayar: status tagihan tidak diubah
            // sampai Midtrans mengonfirmasi. Tagihan lama yang terlanjur
            // "menunggu verifikasi" karena Snap dikembalikan ke status tunggakan.
            if ($invoice->status === Invoice::STATUS_PENDING) {
                $invoice->update([
                    'status' => $invoice->due_date->lt(today())
                        ? Invoice::STATUS_OVERDUE
                        : Invoice::STATUS_UNPAID,
                ]);
            }

            return $payment;
        });

        return ApiResponse::success([
            'payment_id' => $payment->id,
            'order_id' => $orderId,
            'token' => $snap['token'],
            'redirect_url' => $snap['redirect_url'],
            'client_key' => config('midtrans.client_key'),
            'snap_js_url' => config('midtrans.snap_url'),
        ], 'Transaksi pembayaran berhasil dibuat.');
    }

    /**
     * Tagihan dapat dibayar bila belum lunas, atau bila sedang menunggu
     * pembayaran gateway yang masih berjalan (transaksi lama digantikan).
     */
    private function isPayable(Invoice $invoice): bool
    {
        if (in_array($invoice->status, [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE], true)) {
            return true;
        }

        return $invoice->status === Invoice::STATUS_PENDING
            && $invoice->payments()
                ->where('method', Payment::METHOD_GATEWAY)
                ->where('status', Payment::STATUS_PENDING)
                ->exists();
    }

    /**
     * order_id unik per percobaan. Midtrans menolak order_id yang sudah
     * dipakai, dan akhiran acak mencegah bentrok bila penyewa menekan tombol
     * dua kali dalam detik yang sama.
     */
    private function makeOrderId(Invoice $invoice): string
    {
        return sprintf('INV%d-%s-%s', $invoice->id, now()->format('YmdHis'), Str::upper(Str::random(6)));
    }
}
