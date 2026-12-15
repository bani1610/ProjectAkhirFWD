<?php

namespace Tests\Feature\Api\V1\Owner;

use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Payment;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InvoiceManagementTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $tenant;

    private Occupancy $occupancy;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::create([
            'role' => User::ROLE_OWNER,
            'name' => 'Pemilik KostKuy',
            'phone' => '081200000001',
            'password' => 'password',
            'is_active' => true,
            'must_change_password' => false,
        ]);

        $this->tenant = User::create([
            'role' => User::ROLE_TENANT,
            'name' => 'Tenant Pengujian',
            'phone' => '081200000002',
            'password' => 'password',
            'is_active' => true,
            'must_change_password' => false,
        ]);

        $roomType = RoomType::create([
            'name' => 'AC',
        ]);

        $room = Room::create([
            'number' => '101',
            'floor' => 1,
            'room_type_id' => $roomType->id,
            'status' => Room::STATUS_OCCUPIED,
        ]);

        $this->occupancy = Occupancy::create([
            'user_id' => $this->tenant->id,
            'room_id' => $room->id,
            'start_date' => '2026-11-01',
            'next_period_months' => 1,
            'status' => Occupancy::STATUS_ACTIVE,
        ]);

        Sanctum::actingAs($this->owner, ['owner']);
    }

    private function buatTagihan(
        string $status = Invoice::STATUS_UNPAID
    ): Invoice {
        return Invoice::create([
            'number' => 'INV-202611-0001',
            'occupancy_id' => $this->occupancy->id,
            'period_start' => '2026-11-01',
            'period_end' => '2026-11-30',
            'period_months' => 1,
            'amount' => 900000,
            'due_date' => '2026-11-10',
            'status' => $status,
        ]);
    }

    public function test_owner_dapat_membatalkan_tagihan_unpaid(): void
    {
        $invoice = $this->buatTagihan();

        $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/cancel',
            [
                'cancel_reason' => 'Tagihan dibuat dengan nominal yang salah.',
            ]
        )
            ->assertSuccessful()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.status', Invoice::STATUS_CANCELLED)
            ->assertJsonPath(
                'data.cancel_reason',
                'Tagihan dibuat dengan nominal yang salah.'
            );

        $this->assertDatabaseHas('invoices', [
            'id' => $invoice->id,
            'status' => Invoice::STATUS_CANCELLED,
            'cancel_reason' => 'Tagihan dibuat dengan nominal yang salah.',
        ]);
    }

    public function test_owner_dapat_membatalkan_tagihan_overdue(): void
    {
        $invoice = $this->buatTagihan(Invoice::STATUS_OVERDUE);

        $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/cancel',
            [
                'cancel_reason' => 'Tagihan perlu diperbaiki.',
            ]
        )
            ->assertSuccessful()
            ->assertJsonPath('data.status', Invoice::STATUS_CANCELLED);
    }

    public function test_pembatalan_tagihan_mewajibkan_alasan(): void
    {
        $invoice = $this->buatTagihan();

        $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/cancel',
            []
        )
            ->assertStatus(422)
            ->assertJsonValidationErrors('cancel_reason');

        $this->assertDatabaseHas('invoices', [
            'id' => $invoice->id,
            'status' => Invoice::STATUS_UNPAID,
        ]);
    }

    public function test_tagihan_paid_tidak_dapat_dibatalkan(): void
    {
        $invoice = $this->buatTagihan(Invoice::STATUS_PAID);

        $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/cancel',
            [
                'cancel_reason' => 'Percobaan pembatalan.',
            ]
        )
            ->assertStatus(409)
            ->assertJsonPath('success', false)
            ->assertJsonPath(
                'code',
                'INVOICE_CANCELLATION_CONFLICT'
            );

        $this->assertDatabaseHas('invoices', [
            'id' => $invoice->id,
            'status' => Invoice::STATUS_PAID,
        ]);
    }

    public function test_tagihan_pending_verification_tidak_dapat_dibatalkan(): void
    {
        $invoice = $this->buatTagihan(Invoice::STATUS_PENDING);

        $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/cancel',
            [
                'cancel_reason' => 'Percobaan pembatalan.',
            ]
        )
            ->assertStatus(409)
            ->assertJsonPath(
                'code',
                'INVOICE_CANCELLATION_CONFLICT'
            );

        $this->assertDatabaseHas('invoices', [
            'id' => $invoice->id,
            'status' => Invoice::STATUS_PENDING,
        ]);
    }

    public function test_owner_dapat_menerbitkan_ulang_tagihan_cancelled(): void
    {
        $invoice = $this->buatTagihan(Invoice::STATUS_CANCELLED);

        $response = $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/reissue'
        );

        $response
            ->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.status', Invoice::STATUS_UNPAID)
            ->assertJsonPath('data.occupancy_id', $this->occupancy->id)
            ->assertJsonPath('data.period_months', 1)
            ->assertJsonPath('data.amount', 900000);

        $newInvoiceId = $response->json('data.id');

        $this->assertNotEquals($invoice->id, $newInvoiceId);

        $newInvoice = Invoice::findOrFail($newInvoiceId);

        $this->assertNotEquals($invoice->number, $newInvoice->number);

        $this->assertDatabaseHas('invoices', [
            'id' => $invoice->id,
            'status' => Invoice::STATUS_CANCELLED,
        ]);

        $this->assertDatabaseHas('invoices', [
            'id' => $newInvoiceId,
            'occupancy_id' => $invoice->occupancy_id,
            'period_start' => '2026-11-01 00:00:00',
            'period_end' => '2026-11-30 00:00:00',
            'period_months' => 1,
            'amount' => 900000,
            'due_date' => '2026-11-10 00:00:00',
            'status' => Invoice::STATUS_UNPAID,
        ]);

        $this->assertDatabaseCount('invoices', 2);
    }

    public function test_tagihan_unpaid_tidak_dapat_diterbitkan_ulang(): void
    {
        $invoice = $this->buatTagihan();

        $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/reissue'
        )
            ->assertStatus(409)
            ->assertJsonPath('success', false)
            ->assertJsonPath(
                'code',
                'INVOICE_REISSUE_CONFLICT'
            );

        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_kredit_sewa_kembali_saat_batal_dan_terpakai_lagi_saat_terbit_ulang(): void
    {
        $invoice = $this->buatTagihan();
        $credit = Payment::create([
            'invoice_id' => $invoice->id,
            'method' => Payment::METHOD_RENT_CREDIT,
            'amount' => 500000,
            'paid_at' => '2026-11-01',
            'status' => Payment::STATUS_APPROVED,
            'verified_at' => now(),
        ]);

        $this->postJson('/api/v1/owner/invoices/'.$invoice->id.'/cancel', [
            'cancel_reason' => 'Nominal salah.',
        ])->assertOk();

        // Kredit tidak hangus: saldo kembali, pembayaran kredit lama tetap tercatat.
        $this->assertSame(500000, (int) $this->occupancy->fresh()->rent_credit_balance);
        $this->assertSame(Payment::STATUS_REJECTED, $credit->fresh()->status);

        $newId = $this->postJson('/api/v1/owner/invoices/'.$invoice->id.'/reissue')
            ->assertCreated()
            ->json('data.id');

        // Tagihan pengganti langsung dipotong kredit yang sama, sisanya yang ditagih.
        $this->assertSame(0, (int) $this->occupancy->fresh()->rent_credit_balance);
        $this->assertSame(500000, (int) Payment::where('invoice_id', $newId)
            ->where('method', Payment::METHOD_RENT_CREDIT)
            ->where('status', Payment::STATUS_APPROVED)
            ->sum('amount'));
        $this->assertSame(Invoice::STATUS_UNPAID, Invoice::find($newId)->status);
    }

    public function test_terbit_ulang_ditolak_bila_periode_sudah_punya_tagihan_aktif(): void
    {
        $cancelled = $this->buatTagihan(Invoice::STATUS_CANCELLED);
        // Misalnya scheduler sudah menerbitkan ulang periode yang sama.
        Invoice::create([
            'number' => 'INV-202611-0002',
            'occupancy_id' => $this->occupancy->id,
            'period_start' => '2026-11-01',
            'period_end' => '2026-11-30',
            'period_months' => 1,
            'amount' => 900000,
            'due_date' => '2026-11-01',
            'status' => Invoice::STATUS_UNPAID,
        ]);

        $this->postJson('/api/v1/owner/invoices/'.$cancelled->id.'/reissue')
            ->assertStatus(409)
            ->assertJsonPath('code', 'INVOICE_PERIOD_ALREADY_BILLED');

        $this->assertSame(1, Invoice::where('status', '!=', Invoice::STATUS_CANCELLED)->count());
    }

    public function test_penerbitan_ulang_tidak_menghapus_riwayat_pembayaran_lama(): void
    {
        $invoice = $this->buatTagihan(Invoice::STATUS_CANCELLED);

        $payment = Payment::create([
            'invoice_id' => $invoice->id,
            'method' => 'transfer',
            'amount' => 900000,
            'paid_at' => '2026-11-05',
            'proof_path' => 'payments/bukti-transfer.jpg',
            'status' => Payment::STATUS_REJECTED,
            'reject_reason' => 'Bukti transfer tidak sesuai.',
        ]);

        $response = $this->postJson(
            '/api/v1/owner/invoices/'.$invoice->id.'/reissue'
        );

        $response->assertCreated();

        $this->assertDatabaseHas('payments', [
            'id' => $payment->id,
            'invoice_id' => $invoice->id,
            'status' => Payment::STATUS_REJECTED,
            'reject_reason' => 'Bukti transfer tidak sesuai.',
        ]);

        $this->assertDatabaseCount('payments', 1);
    }
}
