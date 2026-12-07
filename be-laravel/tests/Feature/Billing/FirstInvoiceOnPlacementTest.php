<?php

namespace Tests\Feature\Billing;

use App\Models\Invoice;
use App\Models\Occupancy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

/**
 * Tagihan pertama terbit otomatis saat penyewa ditempatkan (API Specification 5.5).
 */
class FirstInvoiceOnPlacementTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    public function test_penempatan_penyewa_langsung_menerbitkan_tagihan_pertama(): void
    {
        $owner = $this->makeOwner();
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [6 => 5000000]));

        Sanctum::actingAs($owner, ['owner']);

        $response = $this->postJson('/api/v1/owner/occupancies', [
            'user_id' => $tenant->id,
            'room_id' => $room->id,
            'start_date' => '2026-12-01',
            'next_period_months' => 6,
        ]);

        $response->assertStatus(201);

        $occupancy = Occupancy::where('user_id', $tenant->id)->firstOrFail();
        $invoice = Invoice::where('occupancy_id', $occupancy->id)->first();

        $this->assertNotNull($invoice, 'Tagihan pertama harus terbit saat penempatan.');
        $this->assertSame('2026-12-01', $invoice->period_start->toDateString());
        $this->assertSame('2026-12-01', $invoice->due_date->toDateString());
        $this->assertSame(5000000, $invoice->amount);
        $this->assertSame(Invoice::STATUS_UNPAID, $invoice->status);
    }

    public function test_penempatan_gagal_tidak_meninggalkan_hunian_tanpa_tagihan(): void
    {
        $owner = $this->makeOwner();
        $tenant = $this->makeTenant();

        // Tipe kamar tanpa harga 1 bulan, sehingga penerbitan tagihan gagal.
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [6 => 5000000]));

        Sanctum::actingAs($owner, ['owner']);

        $this->postJson('/api/v1/owner/occupancies', [
            'user_id' => $tenant->id,
            'room_id' => $room->id,
            'start_date' => '2026-12-01',
            'next_period_months' => 1,
        ])->assertStatus(422);

        // Transaksi dibatalkan seluruhnya: tidak ada hunian menggantung.
        $this->assertSame(0, Occupancy::count());
        $this->assertSame(0, Invoice::count());
    }
}
