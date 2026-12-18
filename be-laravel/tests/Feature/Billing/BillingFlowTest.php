<?php

namespace Tests\Feature\Billing;

use App\Models\Invoice;
use App\Models\Payment;
use App\Services\InvoiceService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

/**
 * Alur tagihan dan pembayaran lewat HTTP (API Specification 4.5, 5.9-5.11).
 */
class BillingFlowTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    private $owner;

    private $budi;

    private $siti;

    private Invoice $invoiceBudi;

    private Invoice $invoiceSiti;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');

        $this->owner = $this->makeOwner();
        $this->budi = $this->makeTenant('081311110001', 'Budi Santoso');
        $this->siti = $this->makeTenant('081311110002', 'Siti Rahmawati');

        $type = $this->makeRoomType();

        $occBudi = $this->makeOccupancy($this->budi, $this->makeRoom('101', $type), '2026-12-01', 1);
        $occSiti = $this->makeOccupancy($this->siti, $this->makeRoom('201', $type), '2026-12-01', 1);

        $this->invoiceBudi = app(InvoiceService::class)->issueFirst($occBudi);
        $this->invoiceSiti = app(InvoiceService::class)->issueFirst($occSiti);
    }

    private function proof(): UploadedFile
    {
        return UploadedFile::fake()->image('bukti.jpg', 800, 600);
    }

    // ------------------------------------------------------------- penyewa

    public function test_penyewa_hanya_melihat_tagihan_miliknya(): void
    {
        Sanctum::actingAs($this->budi, ['tenant']);

        $this->getJson('/api/v1/tenant/invoices')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $this->invoiceBudi->id);
    }

    public function test_penyewa_tidak_bisa_membuka_tagihan_penyewa_lain(): void
    {
        Sanctum::actingAs($this->budi, ['tenant']);

        $this->getJson('/api/v1/tenant/invoices/'.$this->invoiceSiti->id)
            ->assertStatus(403)
            ->assertJsonPath('code', 'FORBIDDEN');
    }

    public function test_unggah_bukti_transfer_sudah_tidak_tersedia(): void
    {
        Sanctum::actingAs($this->budi, ['tenant']);

        $this->postJson('/api/v1/tenant/invoices/'.$this->invoiceBudi->id.'/payments', [
            'amount' => $this->invoiceBudi->amount,
            'paid_at' => '2026-12-01',
            'proof' => $this->proof(),
        ])->assertNotFound();

        $this->assertSame(0, Payment::count());
    }

    // -------------------------------------------------------------- pemilik

    public function test_pemilik_melihat_daftar_pembayaran_menunggu_verifikasi(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->getJson('/api/v1/owner/payments/pending')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $payment->id);
    }

    public function test_pemilik_menerima_pembayaran_dan_tagihan_menjadi_lunas(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', ['decision' => 'accept'])
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');

        $this->assertSame(Invoice::STATUS_PAID, $this->invoiceBudi->fresh()->status);
    }

    public function test_penolakan_wajib_menyertakan_alasan(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', ['decision' => 'reject'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('reason');
    }

    public function test_penolakan_mengembalikan_tagihan_ke_status_belum_lunas_yang_sesuai(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', [
            'decision' => 'reject',
            'reason' => 'Nominal tidak sesuai.',
        ])->assertOk();

        // PRD: tagihan kembali ke Belum bayar, atau Terlambat bila jatuh
        // tempo sudah lewat.
        $status = $this->invoiceBudi->fresh()->status;
        $this->assertContains($status, [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE]);
        $this->assertSame('Nominal tidak sesuai.', $payment->fresh()->reject_reason);
    }

    public function test_penolakan_sebelum_jatuh_tempo_mengembalikan_ke_belum_bayar(): void
    {
        // Tagihan dengan jatuh tempo di masa depan harus kembali ke unpaid.
        $this->travelTo(CarbonImmutable::parse('2026-11-20 09:00:00'));

        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', [
            'decision' => 'reject',
            'reason' => 'Bukti tidak jelas.',
        ])->assertOk();

        $this->assertSame(Invoice::STATUS_UNPAID, $this->invoiceBudi->fresh()->status);
    }

    public function test_pembayaran_yang_sudah_diverifikasi_tidak_bisa_diverifikasi_ulang(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', ['decision' => 'accept'])->assertOk();

        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', ['decision' => 'accept'])
            ->assertStatus(409)
            ->assertJsonPath('code', 'PAYMENT_ALREADY_PROCESSED');
    }

    public function test_pemilik_mencatat_pembayaran_tunai(): void
    {
        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/invoices/'.$this->invoiceBudi->id.'/cash-payment', [
            'amount' => $this->invoiceBudi->amount,
            'paid_at' => '2026-12-01',
            'note' => 'Diterima langsung',
        ])->assertStatus(201);

        $this->assertSame(Invoice::STATUS_PAID, $this->invoiceBudi->fresh()->status);
        $this->assertDatabaseHas('payments', ['method' => 'cash', 'status' => 'approved']);
    }

    public function test_penyewa_tidak_bisa_mencatat_pembayaran_tunai(): void
    {
        Sanctum::actingAs($this->budi, ['tenant']);

        $this->postJson('/api/v1/owner/invoices/'.$this->invoiceBudi->id.'/cash-payment', [
            'amount' => $this->invoiceBudi->amount,
            'paid_at' => '2026-12-01',
        ])->assertStatus(403);
    }

    // ------------------------------------------------------------- kuitansi

    public function test_penyewa_mengunduh_kuitansi_setelah_lunas(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', ['decision' => 'accept'])->assertOk();

        Sanctum::actingAs($this->budi, ['tenant']);
        $response = $this->get('/api/v1/tenant/payments/'.$payment->id.'/receipt');

        $response->assertOk();
        $this->assertStringContainsString('application/pdf', $response->headers->get('Content-Type'));
    }

    public function test_kuitansi_tagihan_terlambat_yang_dilunasi_lewat_gateway_bisa_diunduh(): void
    {
        $this->invoiceBudi->update(['due_date' => now()->subDays(10)->toDateString(), 'status' => Invoice::STATUS_OVERDUE]);
        $payment = Payment::create([
            'invoice_id' => $this->invoiceBudi->id,
            'method' => Payment::METHOD_GATEWAY,
            'amount' => $this->invoiceBudi->amount,
            'paid_at' => now()->toDateString(),
            'status' => Payment::STATUS_APPROVED,
            'verified_at' => now(),
        ]);
        $this->invoiceBudi->update(['status' => Invoice::STATUS_PAID]);

        Sanctum::actingAs($this->budi, ['tenant']);
        $this->getJson('/api/v1/tenant/invoices')->assertOk();
        $this->get('/api/v1/tenant/payments/'.$payment->id.'/receipt')->assertOk();

        Sanctum::actingAs($this->owner, ['owner']);
        $this->get('/api/v1/owner/payments/'.$payment->id.'/receipt')->assertOk();
    }

    public function test_kuitansi_tagihan_dengan_kredit_dp_dan_pelunasan_terlambat_bisa_diunduh(): void
    {
        $this->invoiceBudi->update(['due_date' => now()->subDays(10)->toDateString(), 'status' => Invoice::STATUS_OVERDUE]);
        $credit = Payment::create(['invoice_id' => $this->invoiceBudi->id, 'method' => Payment::METHOD_RENT_CREDIT, 'amount' => 500000, 'paid_at' => now()->subDays(10)->toDateString(), 'status' => Payment::STATUS_APPROVED, 'verified_at' => now()]);
        $rest = Payment::create(['invoice_id' => $this->invoiceBudi->id, 'method' => Payment::METHOD_GATEWAY, 'amount' => $this->invoiceBudi->amount - 500000, 'paid_at' => now()->toDateString(), 'status' => Payment::STATUS_APPROVED, 'verified_at' => now()]);
        $this->invoiceBudi->update(['status' => Invoice::STATUS_PAID]);

        Sanctum::actingAs($this->budi, ['tenant']);
        foreach ([$credit, $rest] as $payment) {
            $this->get('/api/v1/tenant/payments/'.$payment->id.'/receipt')->assertOk();
        }
    }

    public function test_kuitansi_belum_tersedia_sebelum_pembayaran_diterima(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->budi, ['tenant']);

        $this->getJson('/api/v1/tenant/payments/'.$payment->id.'/receipt')->assertStatus(409);
    }

    public function test_pemilik_tidak_bisa_mengunduh_kuitansi_pembayaran_yang_belum_diterima(): void
    {
        $payment = $this->payFor($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);
        $this->getJson('/api/v1/owner/payments/'.$payment->id.'/receipt')->assertStatus(409);

        $this->postJson('/api/v1/owner/payments/'.$payment->id.'/verify', ['decision' => 'accept'])->assertOk();
        $this->get('/api/v1/owner/payments/'.$payment->id.'/receipt')->assertOk();
    }

    public function test_database_menolak_dua_tagihan_aktif_di_periode_yang_sama(): void
    {
        $this->expectException(\Illuminate\Database\UniqueConstraintViolationException::class);

        Invoice::create([...$this->invoiceBudi->only(['occupancy_id', 'period_start', 'period_end', 'period_months', 'amount', 'due_date']), 'number' => 'INV-DUP-1', 'status' => Invoice::STATUS_UNPAID]);
    }

    public function test_tagihan_batal_tidak_menghalangi_tagihan_baru_di_periode_yang_sama(): void
    {
        $this->invoiceBudi->update(['status' => Invoice::STATUS_CANCELLED]);

        Invoice::create([...$this->invoiceBudi->only(['occupancy_id', 'period_start', 'period_end', 'period_months', 'amount', 'due_date']), 'number' => 'INV-DUP-2', 'status' => Invoice::STATUS_UNPAID]);

        $this->assertSame(2, Invoice::where('occupancy_id', $this->invoiceBudi->occupancy_id)->count());
    }

    public function test_penerbitan_bersamaan_memakai_tagihan_yang_sudah_terbit(): void
    {
        $occupancy = $this->invoiceBudi->occupancy;
        $this->invoiceBudi->update(['status' => Invoice::STATUS_CANCELLED]);
        $racing = $this->simulateRacingInsert($this->invoiceBudi);

        $invoice = app(InvoiceService::class)->issueFirst($occupancy);

        $this->assertSame($racing(), $invoice->id);
    }

    public function test_terbit_ulang_bersamaan_dijawab_409_bukan_error_server(): void
    {
        $this->invoiceBudi->update(['status' => Invoice::STATUS_CANCELLED]);
        $this->simulateRacingInsert($this->invoiceBudi);

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson('/api/v1/owner/invoices/'.$this->invoiceBudi->id.'/reissue')
            ->assertStatus(409)
            ->assertJsonPath('code', 'INVOICE_PERIOD_ALREADY_BILLED');
    }

    /**
     * Sesaat sebelum Invoice::create berikutnya, "proses lain" menyisipkan tagihan aktif
     * di periode yang sama. Mengembalikan fungsi pembaca id tagihan sisipan itu.
     */
    private function simulateRacingInsert(Invoice $source): \Closure
    {
        $id = null;
        Invoice::creating(function () use ($source, &$id) {
            $id ??= DB::table('invoices')->insertGetId([
                // Nilai mentah, supaya format tanggal sama persis dengan yang ditulis Eloquent.
                ...array_intersect_key($source->getRawOriginal(), array_flip(['occupancy_id', 'period_start', 'period_end', 'period_months', 'amount', 'due_date'])),
                'number' => 'INV-RACE-1',
                'status' => Invoice::STATUS_UNPAID,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });

        return function () use (&$id) {
            return $id;
        };
    }

    /** Bukti transfer lama yang masih menunggu verifikasi (unggah baru sudah dihapus). */
    private function payFor(Invoice $invoice): Payment
    {
        $invoice->update(['status' => Invoice::STATUS_PENDING]);

        return Payment::create([
            'invoice_id' => $invoice->id,
            'method' => 'transfer',
            'amount' => $invoice->amount,
            'paid_at' => '2026-12-01',
            'proof_path' => 'payments/bukti-lama.jpg',
            'status' => Payment::STATUS_PENDING,
        ]);
    }
}
