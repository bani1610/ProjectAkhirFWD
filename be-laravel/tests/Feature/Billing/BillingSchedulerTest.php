<?php

namespace Tests\Feature\Billing;

use App\Models\Invoice;
use App\Services\InvoiceService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

/**
 * Command scheduler tagihan (PRD bagian 6, API Specification 4.9).
 */
class BillingSchedulerTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(CarbonImmutable::parse('2026-11-26 07:00:00'));
    }

    public function test_tagihan_periode_berikutnya_terbit_pada_h14(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [1 => 900000]));

        // Periode: 10 Nov (sudah ditagihkan) dan 10 Des (belum).
        // H-14 dari 10 Des = 26 Nov, yaitu tanggal acuan pada pengujian ini.
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-11-10', 1);
        app(InvoiceService::class)->issueFirst($occupancy);

        $this->artisan('billing:issue-invoices')->assertSuccessful();

        $next = $occupancy->invoices()->whereDate('period_start', '2026-12-10')->first();

        $this->assertNotNull($next, 'Tagihan periode 10 Desember harus terbit pada H-14.');
        $this->assertSame(900000, $next->amount);
        $this->assertSame(Invoice::STATUS_UNPAID, $next->status);
    }

    public function test_tagihan_tidak_terbit_sebelum_h14(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [1 => 900000]));

        // Periode berikutnya mulai 10 Jan; H-14-nya 27 Des, belum tiba.
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-12-10', 1);
        app(InvoiceService::class)->issueFirst($occupancy);

        $this->artisan('billing:issue-invoices')->assertSuccessful();

        $this->assertSame(1, $occupancy->invoices()->count());
    }

    public function test_command_idempotent_saat_dijalankan_dua_kali(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [1 => 900000]));
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-12-10', 1);

        app(InvoiceService::class)->issueFirst($occupancy);

        $this->artisan('billing:issue-invoices', ['--days' => 14])->assertSuccessful();
        $this->artisan('billing:issue-invoices', ['--days' => 14])->assertSuccessful();

        $this->assertSame(1, $occupancy->invoices()->count());
    }

    public function test_tagihan_lewat_jatuh_tempo_ditandai_terlambat(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [1 => 900000]));
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-11-01', 1);

        $invoice = app(InvoiceService::class)->issueFirst($occupancy);
        $this->assertSame(Invoice::STATUS_UNPAID, $invoice->status);

        $this->artisan('billing:mark-overdue')->assertSuccessful();

        $this->assertSame(Invoice::STATUS_OVERDUE, $invoice->fresh()->status);
    }

    public function test_tagihan_lunas_tidak_ikut_ditandai_terlambat(): void
    {
        $tenant = $this->makeTenant();
        $room = $this->makeRoom('101', $this->makeRoomType('AC', [1 => 900000]));
        $occupancy = $this->makeOccupancy($tenant, $room, '2026-11-01', 1);

        $invoice = app(InvoiceService::class)->issueFirst($occupancy);
        $invoice->update(['status' => Invoice::STATUS_PAID]);

        $this->artisan('billing:mark-overdue')->assertSuccessful();

        $this->assertSame(Invoice::STATUS_PAID, $invoice->fresh()->status);
    }

    public function test_jadwal_terdaftar_di_scheduler(): void
    {
        $this->artisan('schedule:list')
            ->expectsOutputToContain('billing:issue-invoices')
            ->assertSuccessful();
    }
}
