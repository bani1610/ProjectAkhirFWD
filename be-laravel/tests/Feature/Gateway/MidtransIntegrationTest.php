<?php

namespace Tests\Feature\Gateway;

use App\Exceptions\ApiException;
use App\Models\AppNotification;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\InvoiceService;
use App\Services\PaymentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

/**
 * Integrasi Midtrans Snap (di luar MVP).
 *
 * Seluruh panggilan keluar dipalsukan dengan Http::fake agar pengujian tidak
 * bergantung pada jaringan maupun kredensial sandbox.
 */
class MidtransIntegrationTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    private const SECRET = 'test-signature-secret';

    private $owner;

    private $budi;

    private $siti;

    private Invoice $invoice;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('midtrans.enabled', true);
        config()->set('midtrans.is_production', false);
        config()->set('midtrans.server_key', 'SB-Mid-server-test');
        config()->set('midtrans.client_key', 'SB-Mid-client-test');
        config()->set('midtrans.signature_key', self::SECRET);

        $this->owner = $this->makeOwner();
        $this->budi = $this->makeTenant('081311110001', 'Budi');
        $this->siti = $this->makeTenant('081311110002', 'Siti');

        $type = $this->makeRoomType();
        $occ = $this->makeOccupancy($this->budi, $this->makeRoom('101', $type), '2026-12-01', 1);
        $this->invoice = app(InvoiceService::class)->issueFirst($occ);
    }

    private function signature(string $orderId, string $statusCode, string $grossAmount): string
    {
        return hash('sha512', $orderId.$statusCode.$grossAmount.self::SECRET);
    }

    // ------------------------------------------------------------- snap token

    public function test_penyewa_membuat_snap_token_untuk_tagihannya(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response([
                'token' => 'snap-token-abc123',
                'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v3/redirection/abc123',
            ], 201),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')
            ->assertOk()
            ->assertJsonPath('data.token', 'snap-token-abc123')
            ->assertJsonPath('data.client_key', 'SB-Mid-client-test');

        Http::assertSent(fn ($request): bool =>
            $request['transaction_details']['gross_amount'] === (int) $this->invoice->amount
            && $request['item_details'][0]['price'] === (int) $this->invoice->amount
        );

        $this->assertDatabaseHas('payments', [
            'invoice_id' => $this->invoice->id,
            'method' => 'gateway',
            'status' => 'pending',
        ]);
    }

    public function test_koneksi_gateway_gagal_dibalas_dengan_error_terkendali(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::failedConnection('Connection refused'),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')
            ->assertStatus(409)
            ->assertJsonPath('code', 'GATEWAY_REQUEST_FAILED');

        $this->assertDatabaseCount('payments', 0);
    }

    public function test_server_key_tidak_pernah_dikirim_ke_klien(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/*' => Http::response([
                'token' => 'tok', 'redirect_url' => 'https://x',
            ], 201),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);

        $response = $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token');

        $body = $response->getContent();
        $this->assertStringNotContainsString('SB-Mid-server-test', $body);
    }

    public function test_penyewa_tidak_bisa_membuat_token_untuk_tagihan_orang_lain(): void
    {
        Sanctum::actingAs($this->siti, ['tenant']);

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')
            ->assertStatus(403);
    }

    public function test_gateway_belum_dikonfigurasi_menghasilkan_galat_jelas(): void
    {
        config()->set('midtrans.server_key', null);

        Sanctum::actingAs($this->budi, ['tenant']);

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')
            ->assertStatus(422)
            ->assertJsonPath('code', 'GATEWAY_NOT_CONFIGURED');
    }

    // --------------------------------------------------------------- webhook

    public function test_pelunasan_terlambat_setelah_kredit_dp_menghasilkan_kuitansi_tersedia(): void
    {
        $this->invoice->update(['due_date' => now()->subDays(9)->toDateString(), 'status' => Invoice::STATUS_OVERDUE]);
        $this->invoice->occupancy->update(['rent_credit_balance' => 500000]);
        app(\App\Services\RentCreditService::class)->applyToInvoice($this->invoice->occupancy->fresh(), $this->invoice->fresh());

        Http::fake(['app.sandbox.midtrans.com/snap/v1/transactions' => Http::response(['token' => 't', 'redirect_url' => 'https://x.test'], 201)]);
        Sanctum::actingAs($this->budi, ['tenant']);
        $paymentId = $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->assertOk()->json('data.payment_id');
        $payment = Payment::findOrFail($paymentId);

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $payment->gateway_reference,
            'status_code' => '200',
            'gross_amount' => (string) $payment->amount,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'signature_key' => $this->signature($payment->gateway_reference, '200', (string) $payment->amount),
        ])->assertOk();

        $invoice = collect($this->getJson('/api/v1/tenant/invoices')->assertOk()->json('data'))->firstWhere('id', $this->invoice->id);
        $this->assertSame('paid', $invoice['status']);
        $approved = collect($invoice['payments'])->where('status', 'approved');
        $this->assertCount(2, $approved);
        $this->get('/api/v1/tenant/payments/'.$payment->id.'/receipt')->assertOk();
    }

    public function test_notifikasi_dengan_signature_valid_menandai_lunas(): void
    {
        $payment = $this->makeGatewayPayment();
        $orderId = $payment->gateway_reference;
        $gross = (string) $payment->amount;

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $orderId,
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'signature_key' => $this->signature($orderId, '200', $gross),
        ])->assertOk();

        $this->assertSame(Payment::STATUS_APPROVED, $payment->fresh()->status);
        $this->assertSame(Invoice::STATUS_PAID, $this->invoice->fresh()->status);
    }

    public function test_notifikasi_dengan_signature_palsu_ditolak(): void
    {
        $payment = $this->makeGatewayPayment();

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $payment->gateway_reference,
            'status_code' => '200',
            'gross_amount' => (string) $payment->amount,
            'transaction_status' => 'settlement',
            'signature_key' => hash('sha512', 'palsu'),
        ])->assertStatus(401)->assertJsonPath('code', 'INVALID_SIGNATURE');

        $this->assertSame(Payment::STATUS_PENDING, $payment->fresh()->status);
        $this->assertSame(Invoice::STATUS_UNPAID, $this->invoice->fresh()->status);
    }

    public function test_notifikasi_tanpa_signature_ditolak(): void
    {
        $payment = $this->makeGatewayPayment();

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $payment->gateway_reference,
            'transaction_status' => 'settlement',
        ])->assertStatus(401);
    }

    public function test_notifikasi_ganda_tidak_mengubah_apa_pun_kedua_kali(): void
    {
        $payment = $this->makeGatewayPayment();
        $orderId = $payment->gateway_reference;
        $gross = (string) $payment->amount;
        $sig = $this->signature($orderId, '200', $gross);

        $payload = [
            'order_id' => $orderId,
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'signature_key' => $sig,
        ];

        $this->postJson('/api/v1/webhooks/midtrans', $payload)->assertOk();
        $this->postJson('/api/v1/webhooks/midtrans', $payload)->assertOk();

        $this->assertSame(1, Payment::where('invoice_id', $this->invoice->id)->count());
        $this->assertSame(Invoice::STATUS_PAID, $this->invoice->fresh()->status);
    }

    public function test_notifikasi_expire_mengembalikan_tagihan_belum_bayar(): void
    {
        $payment = $this->makeGatewayPayment();
        $orderId = $payment->gateway_reference;
        $gross = (string) $payment->amount;

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $orderId,
            'status_code' => '407',
            'gross_amount' => $gross,
            'transaction_status' => 'expire',
            'signature_key' => $this->signature($orderId, '407', $gross),
        ])->assertOk();

        $this->assertSame(Payment::STATUS_REJECTED, $payment->fresh()->status);
        $this->assertContains(
            $this->invoice->fresh()->status,
            [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE],
        );
    }

    public function test_order_yang_tidak_dikenal_tetap_dibalas_ok(): void
    {
        $orderId = 'INV999-20260101000000';
        $gross = '1000';

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $orderId,
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'signature_key' => $this->signature($orderId, '200', $gross),
        ])->assertOk();
    }

    // ------------------------------------------------- perbaikan hasil audit

    public function test_paid_at_kosong_selama_transaksi_belum_dibayar(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/*' => Http::response([
                'token' => 'tok', 'redirect_url' => 'https://x',
            ], 201),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->assertOk();

        $payment = Payment::where('invoice_id', $this->invoice->id)->firstOrFail();

        // Transaksi yang belum dibayar tidak boleh memiliki tanggal bayar.
        $this->assertNull($payment->paid_at);
    }

    public function test_paid_at_diisi_dari_waktu_settlement_midtrans(): void
    {
        $payment = $this->makeGatewayPayment();
        $orderId = $payment->gateway_reference;
        $gross = (string) $payment->amount;

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $orderId,
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'settlement_time' => '2026-12-03 10:15:00',
            'signature_key' => $this->signature($orderId, '200', $gross),
        ])->assertOk();

        $this->assertSame('2026-12-03', $payment->fresh()->paid_at->toDateString());
    }

    public function test_transaksi_gateway_lama_digantikan_saat_membuat_token_baru(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/*' => Http::response([
                'token' => 'tok', 'redirect_url' => 'https://x',
            ], 201),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->assertOk();
        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->assertOk();

        $payments = Payment::where('invoice_id', $this->invoice->id)->orderBy('id')->get();

        $this->assertCount(2, $payments);
        // Hanya transaksi terakhir yang masih menunggu pembayaran.
        $this->assertSame(Payment::STATUS_REJECTED, $payments[0]->status);
        $this->assertSame(Payment::STATUS_PENDING, $payments[1]->status);
    }

    public function test_order_id_berbeda_untuk_setiap_percobaan(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/*' => Http::response([
                'token' => 'tok', 'redirect_url' => 'https://x',
            ], 201),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);

        $first = $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->json('data.order_id');
        $second = $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->json('data.order_id');

        $this->assertNotSame($first, $second);
    }

    public function test_pembayaran_tunai_tetap_bisa_dicatat_setelah_snap_dibuka(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/*' => Http::response([
                'token' => 'tok', 'redirect_url' => 'https://x',
            ], 201),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);
        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->assertOk();

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson('/api/v1/owner/invoices/'.$this->invoice->id.'/cash-payment', [
            'amount' => $this->invoice->amount,
            'paid_at' => '2026-12-07',
        ])->assertSuccessful();

        $this->assertSame(Invoice::STATUS_PAID, $this->invoice->fresh()->status);
        $this->assertSame(0, Payment::where('status', Payment::STATUS_PENDING)->count());
    }

    public function test_transaksi_gateway_kedua_tetap_diizinkan(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/*' => Http::response([
                'token' => 'tok', 'redirect_url' => 'https://x',
            ], 201),
        ]);

        Sanctum::actingAs($this->budi, ['tenant']);

        $before = $this->invoice->fresh()->status;

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->assertOk();
        $this->postJson('/api/v1/tenant/invoices/'.$this->invoice->id.'/snap-token')->assertOk();

        // Membuka Snap tanpa membayar tidak mengubah status tagihan (AUDIT-008).
        $this->assertSame($before, $this->invoice->fresh()->status);
    }

    public function test_settlement_terlambat_untuk_snap_yang_digantikan_tunai_dicatat_sebagai_konflik(): void
    {
        $payment = $this->makeGatewayPayment();

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson('/api/v1/owner/invoices/'.$this->invoice->id.'/cash-payment', [
            'amount' => $this->invoice->amount,
            'paid_at' => '2026-12-07',
        ])->assertSuccessful();
        $this->assertSame(Payment::STATUS_REJECTED, $payment->fresh()->status);

        $this->sendSettlement($payment, (string) $payment->amount)->assertOk();
        // Notifikasi yang diulang Midtrans tidak membuat notifikasi konflik kedua.
        $this->sendSettlement($payment, (string) $payment->amount)->assertOk();

        $fresh = $payment->fresh();
        $this->assertSame(Payment::STATUS_REJECTED, $fresh->status);
        $this->assertStringStartsWith('KONFLIK:', $fresh->reject_reason);
        $this->assertSame(1, Payment::where('invoice_id', $this->invoice->id)
            ->where('status', Payment::STATUS_APPROVED)->count());
        $this->assertSame(1, AppNotification::where('type', 'payment_conflict')
            ->where('user_id', $this->owner->id)->count());
    }

    public function test_settlement_dengan_nominal_berbeda_tidak_melunasi_tagihan(): void
    {
        $payment = $this->makeGatewayPayment();

        $this->sendSettlement($payment, (string) ($payment->amount - 1000))->assertOk();

        $this->assertSame(Payment::STATUS_PENDING, $payment->fresh()->status);
        $this->assertNotSame(Invoice::STATUS_PAID, $this->invoice->fresh()->status);
    }

    public function test_verifikasi_dengan_data_basi_ditolak_setelah_lock(): void
    {
        $payment = Payment::create([
            'invoice_id' => $this->invoice->id,
            'method' => 'transfer',
            'amount' => (int) $this->invoice->amount,
            'paid_at' => '2026-12-07',
            'proof_path' => null,
            'status' => Payment::STATUS_PENDING,
        ]);
        $stale = $payment->fresh();
        $service = app(PaymentService::class);

        $service->verify($payment, 'accept', null, $this->owner);

        // Permintaan kedua masih membawa model berstatus pending (dua tab / klik ganda).
        try {
            $service->verify($stale, 'reject', 'Salah', $this->owner);
            $this->fail('Verifikasi kedua seharusnya ditolak.');
        } catch (ApiException $e) {
            $this->assertSame('Pembayaran ini sudah diproses sebelumnya.', $e->getMessage());
        }

        $this->assertSame(Payment::STATUS_APPROVED, $payment->fresh()->status);
    }

    private function sendSettlement(Payment $payment, string $gross): TestResponse
    {
        $orderId = $payment->gateway_reference;

        return $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $orderId,
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'signature_key' => $this->signature($orderId, '200', $gross),
        ]);
    }

    /** Membuat payment gateway pending untuk tagihan pada setUp. */
    private function makeGatewayPayment(): Payment
    {
        return Payment::create([
            'invoice_id' => $this->invoice->id,
            'method' => Payment::METHOD_GATEWAY,
            'amount' => (int) $this->invoice->amount,
            'paid_at' => now()->toDateString(),
            'proof_path' => null,
            'gateway_reference' => 'INV'.$this->invoice->id.'-20261201000000',
            'status' => Payment::STATUS_PENDING,
        ]);
    }
}
