<?php

namespace Tests\Feature\Billing;

use App\Exceptions\ApiException;
use App\Models\Invoice;
use App\Services\InvoiceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

/**
 * Perhitungan periode dan penerbitan tagihan (PRD bagian 6).
 */
class InvoiceServiceTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    public function test_tagihan_pertama_memakai_tanggal_masuk_sebagai_jatuh_tempo(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [6 => 5000000]));
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-01-10', 6);

        $invoice = app(InvoiceService::class)->issueFirst($occupancy);

        $this->assertSame('2026-01-10', $invoice->period_start->toDateString());
        $this->assertSame('2026-07-09', $invoice->period_end->toDateString());
        $this->assertSame('2026-01-10', $invoice->due_date->toDateString());
        $this->assertSame(5000000, $invoice->amount);
        $this->assertSame(Invoice::STATUS_UNPAID, $invoice->status);
    }

    public function test_nominal_diambil_dari_harga_tipe_kamar_sesuai_periode(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [1 => 900000, 12 => 9600000]));
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-01-10', 12);

        $this->assertSame(9600000, app(InvoiceService::class)->issueFirst($occupancy)->amount);
    }

    public function test_tanggal_31_dipangkas_ke_akhir_bulan_pendek(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType());
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-01-31', 1);

        $service = app(InvoiceService::class);

        $this->assertSame('2026-02-28', $service->periodStart($occupancy, 1)->toDateString());
        $this->assertSame('2026-03-31', $service->periodStart($occupancy, 2)->toDateString());
    }

    public function test_penerbitan_ulang_periode_yang_sama_tidak_menggandakan_tagihan(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType());
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-01-10', 1);

        $service = app(InvoiceService::class);
        $first = $service->issueFirst($occupancy);
        $second = $service->issueFirst($occupancy);

        $this->assertSame($first->id, $second->id);
        $this->assertSame(1, $occupancy->invoices()->count());
    }

    public function test_periode_berikutnya_dihitung_dari_anchor(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType());
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-01-31', 1);

        $service = app(InvoiceService::class);
        $service->issueFirst($occupancy);
        $next = $service->issueNext($occupancy);

        $this->assertSame('2026-02-28', $next->period_start->toDateString());
    }

    public function test_harga_periode_yang_belum_diatur_menghasilkan_galat_jelas(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [1 => 900000]));
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-01-10', 6);

        $this->expectException(ApiException::class);

        app(InvoiceService::class)->issueFirst($occupancy);
    }
}
