<?php

namespace App\Services\Gateway;

use App\Exceptions\ApiException;
use App\Models\Invoice;
use App\Models\Reservation;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Http\Client\ConnectionException;

/**
 * Integrasi Midtrans Snap.
 *
 * Catatan: fitur ini di luar lingkup MVP (API Specification 1.2). Seluruh
 * panggilan keluar dibungkus agar kegagalan gateway tidak merusak alur
 * pembayaran manual yang sudah berjalan.
 */
class MidtransService
{
    /** Base URL Snap sesuai environment. */
    private function baseUrl(): string
    {
        return config('midtrans.is_production')
            ? 'https://app.midtrans.com'
            : 'https://app.sandbox.midtrans.com';
    }

    /** Base URL Core API (status transaksi) sesuai environment. */
    private function apiBaseUrl(): string
    {
        return config('midtrans.is_production')
            ? 'https://api.midtrans.com'
            : 'https://api.sandbox.midtrans.com';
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
    public function createSnapTransaction(Invoice $invoice, string $orderId, ?int $amount = null): array
    {
        if (! $this->isConfigured()) {
            throw ApiException::unprocessable(
                'Payment gateway belum dikonfigurasi.',
                'GATEWAY_NOT_CONFIGURED',
            );
        }

        $invoice->loadMissing(['occupancy.user', 'occupancy.room']);
        $amount ??= (int) $invoice->amount;

        $payload = [
            'transaction_details' => [
                'order_id' => $orderId,
                'gross_amount' => $amount,
            ],
            'item_details' => [[
                'id' => (string) $invoice->id,
                'price' => $amount,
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

        try {
            $response = Http::withBasicAuth((string) config('midtrans.server_key'), '')
                ->acceptJson()
                ->timeout(30)
                ->post($this->baseUrl().'/snap/v1/transactions', $payload);
        } catch (ConnectionException $exception) {
            Log::warning('Midtrans Snap gagal dihubungi.', [
                'invoice_id' => $invoice->id,
                'message' => $exception->getMessage(),
            ]);

            throw ApiException::conflict(
                'Payment gateway tidak dapat dihubungi. Silakan coba kembali atau gunakan transfer manual.',
                'GATEWAY_REQUEST_FAILED',
            );
        }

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

        $token = $response->json('token');
        $redirectUrl = $response->json('redirect_url');
        if (! is_string($token) || $token === '' || ! is_string($redirectUrl) || $redirectUrl === '') {
            Log::warning('Respons Midtrans Snap tidak lengkap.', [
                'invoice_id' => $invoice->id,
                'status' => $response->status(),
            ]);

            throw ApiException::conflict(
                'Payment gateway mengembalikan respons yang tidak valid. Silakan coba kembali.',
                'GATEWAY_INVALID_RESPONSE',
            );
        }

        return [
            'token' => $token,
            'redirect_url' => $redirectUrl,
        ];
    }

    /**
     * Membuat transaksi Snap untuk DP reservasi kamar.
     *
     * @return array{token: string, redirect_url: string}
     */
    public function createReservationTransaction(Reservation $reservation): array
    {
        if (! $this->isConfigured()) {
            throw ApiException::unprocessable(
                'Payment gateway belum dikonfigurasi.',
                'GATEWAY_NOT_CONFIGURED',
            );
        }

        $reservation->loadMissing('room');
        $orderId = $reservation->gateway_reference;
        $amount = (int) $reservation->dp_amount;
        $payload = [
            'transaction_details' => [
                'order_id' => $orderId,
                'gross_amount' => $amount,
            ],
            'item_details' => [[
                'id' => (string) $reservation->booking_code,
                'price' => $amount,
                'quantity' => 1,
                'name' => mb_substr('DP reservasi kamar '.($reservation->room?->number ?? '-'), 0, 50),
            ]],
            'customer_details' => [
                'first_name' => mb_substr($reservation->guest_name, 0, 50),
                'phone' => $reservation->guest_phone,
                // Midtrans mengirim bukti pembayaran ke email ini; reservasi lama bisa kosong.
                ...($reservation->guest_email ? ['email' => $reservation->guest_email] : []),
            ],
            'expiry' => [
                'unit' => 'minutes',
                'duration' => (int) config('midtrans.reservation_hold_minutes'),
            ],
        ];

        try {
            $response = Http::withBasicAuth((string) config('midtrans.server_key'), '')
                ->acceptJson()
                ->timeout(30)
                ->post($this->baseUrl().'/snap/v1/transactions', $payload);
        } catch (ConnectionException $exception) {
            Log::warning('Midtrans Snap gagal dihubungi untuk reservasi.', [
                'reservation_id' => $reservation->id,
                'message' => $exception->getMessage(),
            ]);

            throw ApiException::conflict(
                'Payment gateway tidak dapat dihubungi. Silakan coba kembali.',
                'GATEWAY_REQUEST_FAILED',
            );
        }

        if ($response->failed()) {
            Log::warning('Midtrans Snap gagal membuat transaksi reservasi.', [
                'reservation_id' => $reservation->id,
                'status' => $response->status(),
                'body' => $response->json() ?: $response->body(),
            ]);

            throw ApiException::conflict(
                'Gagal membuat transaksi DP. Silakan coba kembali.',
                'GATEWAY_REQUEST_FAILED',
            );
        }

        $token = $response->json('token');
        $redirectUrl = $response->json('redirect_url');
        if (! is_string($token) || $token === '' || ! is_string($redirectUrl) || $redirectUrl === '') {
            Log::warning('Respons Midtrans Snap reservasi tidak lengkap.', [
                'reservation_id' => $reservation->id,
                'status' => $response->status(),
            ]);

            throw ApiException::conflict(
                'Payment gateway mengembalikan respons yang tidak valid. Silakan coba kembali.',
                'GATEWAY_INVALID_RESPONSE',
            );
        }

        return [
            'token' => $token,
            'redirect_url' => $redirectUrl,
        ];
    }

    /**
     * Mengambil status transaksi dari Midtrans Core API.
     *
     * Dipakai untuk sinkronisasi setelah Snap sukses, karena webhook tidak
     * dapat menjangkau server lokal saat pengembangan.
     *
     * @return array<string, mixed>|null null bila transaksi belum dikenal Midtrans
     */
    public function transactionStatus(string $orderId): ?array
    {
        if (! $this->isConfigured() || $orderId === '') {
            return null;
        }

        try {
            $response = Http::withBasicAuth((string) config('midtrans.server_key'), '')
                ->acceptJson()
                ->timeout(20)
                ->get($this->apiBaseUrl().'/v2/'.rawurlencode($orderId).'/status');
        } catch (ConnectionException $exception) {
            Log::warning('Midtrans status API gagal dihubungi.', [
                'order_id' => $orderId,
                'message' => $exception->getMessage(),
            ]);

            throw ApiException::conflict(
                'Status pembayaran belum dapat diperiksa. Silakan coba lagi.',
                'GATEWAY_REQUEST_FAILED',
            );
        }

        if ($response->status() === 404) {
            return null;
        }

        if ($response->failed()) {
            Log::warning('Midtrans status API mengembalikan error.', [
                'order_id' => $orderId,
                'status' => $response->status(),
                'body' => $response->json() ?: $response->body(),
            ]);

            throw ApiException::conflict(
                'Status pembayaran belum dapat diperiksa. Silakan coba lagi.',
                'GATEWAY_REQUEST_FAILED',
            );
        }

        $payload = $response->json();

        // Transaksi yang belum ada dibalas HTTP 200 dengan status_code "404" di badan, bukan HTTP 404.
        if (! is_array($payload) || (string) ($payload['status_code'] ?? '') === '404') {
            return null;
        }

        return $payload;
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

        // Signature Secret Key menggantikan Server Key; keduanya diterima agar notifikasi lama yang diulang tetap lolos.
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
