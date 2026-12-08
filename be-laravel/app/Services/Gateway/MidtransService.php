<?php

namespace App\Services\Gateway;

use App\Exceptions\ApiException;
use App\Models\Invoice;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Integrasi Midtrans Snap.
 *
 * Catatan: fitur ini di luar lingkup MVP (API Specification 1.2). Seluruh
 * panggilan keluar dibungkus agar kegagalan gateway tidak merusak alur
 * pembayaran manual yang sudah berjalan.
 */
class MidtransService
{
    /** Base URL API sesuai environment. */
    private function baseUrl(): string
    {
        return config('midtrans.is_production')
            ? 'https://app.midtrans.com'
            : 'https://app.sandbox.midtrans.com';
    }

    /** Memastikan konfigurasi lengkap sebelum memanggil gateway. */
    private function isConfigured(): bool
    {
        return (bool) config('midtrans.enabled')
            && filled(config('midtrans.server_key'))
            && filled(config('midtrans.client_key'));
    }

    /**
     * Membuat transaksi Snap dan mengembalikan token untuk Snap.js.
     *
     * @return array{token: string, redirect_url: string}
     */
    public function createSnapTransaction(Invoice $invoice, string $orderId): array
    {
        if (! $this->isConfigured()) {
            throw ApiException::unprocessable(
                'Payment gateway belum dikonfigurasi.',
                'GATEWAY_NOT_CONFIGURED',
            );
        }

        $invoice->loadMissing(['occupancy.user', 'occupancy.room']);

        $payload = [
            'transaction_details' => [
                'order_id' => $orderId,
                'gross_amount' => (int) $invoice->amount,
            ],
            'item_details' => [[
                'id' => (string) $invoice->id,
                'price' => (int) $invoice->amount,
                'quantity' => 1,
                'name' => mb_substr('Sewa kamar '.($invoice->occupancy?->room?->number ?? '-'), 0, 50),
            ]],
            'customer_details' => [
                'first_name' => mb_substr((string) $invoice->occupancy?->user?->name, 0, 50),
                'phone' => $invoice->occupancy?->user?->phone,
            ],
            'expiry' => [
                'unit' => 'minutes',
                'duration' => (int) config('midtrans.expiry_minutes'),
            ],
        ];

        $response = Http::withBasicAuth((string) config('midtrans.server_key'), '')
            ->acceptJson()
            ->timeout(30)
            ->post($this->baseUrl().'/snap/v1/transactions', $payload);

        if ($response->failed()) {
            Log::warning('Midtrans Snap gagal membuat transaksi.', [
                'invoice_id' => $invoice->id,
                'status' => $response->status(),
                'body' => $response->json() ?: $response->body(),
            ]);

            throw ApiException::conflict(
                'Gagal membuat transaksi pembayaran. Coba lagi atau gunakan transfer manual.',
                'GATEWAY_REQUEST_FAILED',
            );
        }

        return [
            'token' => (string) $response->json('token'),
            'redirect_url' => (string) $response->json('redirect_url'),
        ];
    }

    /**
     * Memverifikasi signature notifikasi HTTP dari Midtrans.
     *
     * Rumus resmi sejak 28 Oktober 2026:
     * SHA512(order_id + status_code + gross_amount + Signature Secret Key)
     *
     * @param  array<string, mixed>  $payload
     */
    public function verifySignature(array $payload): bool
    {
        $orderId = (string) ($payload['order_id'] ?? '');
        $statusCode = (string) ($payload['status_code'] ?? '');
        $grossAmount = (string) ($payload['gross_amount'] ?? '');
        $signature = (string) ($payload['signature_key'] ?? '');

        if ($orderId === '' || $signature === '') {
            return false;
        }

        // Midtrans memakai Signature Secret Key sejak 28 Oktober 2026.
        // Sebelumnya rumus ini memakai Server Key. Keduanya diterima agar
        // notifikasi lama yang masih diulang tetap dapat diverifikasi
        // (sesuai anjuran Midtrans saat masa transisi).
        $secrets = array_filter([
            (string) config('midtrans.signature_key'),
            (string) config('midtrans.server_key'),
        ]);

        foreach ($secrets as $secret) {
            $expected = hash('sha512', $orderId.$statusCode.$grossAmount.$secret);

            // hash_equals mencegah serangan berbasis waktu.
            if (hash_equals($expected, $signature)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Menerjemahkan status Midtrans menjadi status internal.
     *
     * @return array{paid: bool, failed: bool}
     */
    public function interpretStatus(string $transactionStatus, string $fraudStatus = 'accept'): array
    {
        // Pembayaran dianggap lunas hanya bila settlement dan lolos fraud check.
        $paid = in_array($transactionStatus, ['settlement', 'capture'], true)
            && in_array($fraudStatus, ['accept', ''], true);

        $failed = in_array($transactionStatus, ['deny', 'cancel', 'expire', 'failure'], true);

        return ['paid' => $paid, 'failed' => $failed];
    }
}
