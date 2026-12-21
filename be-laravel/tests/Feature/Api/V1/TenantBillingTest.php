<?php

namespace Tests\Feature\Api\V1;

use App\Models\AppNotification;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Payment;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\Setting;
use App\Models\User;
use App\Services\InvoiceService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TenantBillingTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Room $room;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2027-01-10 08:00:00');

        $this->owner = User::create([
            'role' => User::ROLE_OWNER, 'name' => 'Pemilik', 'phone' => '0811',
            'password' => bin2hex(random_bytes(8)), 'is_active' => true, 'must_change_password' => false,
        ]);

        $type = RoomType::create(['name' => 'AC']);
        $type->prices()->createMany([
            ['period_months' => 1, 'price' => 1_000_000],
            ['period_months' => 6, 'price' => 5_700_000],
            ['period_months' => 12, 'price' => 11_000_000],
        ]);

        $this->room = Room::create([
            'number' => '101', 'floor' => 1, 'room_type_id' => $type->id, 'status' => Room::STATUS_VACANT,
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function daily(): void
    {
        $this->artisan('billing:mark-overdue')->assertSuccessful();
        $this->artisan('billing:issue-invoices')->assertSuccessful();
    }

    private function onboard(array $override = [])
    {
        Sanctum::actingAs($this->owner);

        return $this->postJson('/api/v1/owner/occupancies', array_merge([
            'name' => 'Budi', 'phone' => '082200000022', 'password' => bin2hex(random_bytes(8)),
            'occupation' => 'Mahasiswa', 'emergency_name' => 'Ibu Budi',
            'emergency_relation' => 'Ibu', 'emergency_phone' => '0833',
            'room_id' => $this->room->id, 'start_date' => '2027-01-15',
            'next_period_months' => 1, 'deposit_amount' => 500000, 'deposit_status' => 'received',
        ], $override));
    }

    public function test_onboarding_membuat_akun_hunian_dan_tagihan_pertama(): void
    {
        $this->onboard()->assertCreated();

        $tenant = User::where('phone', '082200000022')->firstOrFail();
        $this->assertTrue($tenant->must_change_password);
        $this->assertSame('Mahasiswa', $tenant->tenantProfile->occupation);

        $invoice = Invoice::sole();
        $this->assertSame('2027-01-15', $invoice->period_start->toDateString());
        $this->assertSame('2027-02-14', $invoice->period_end->toDateString());
        $this->assertSame('2027-01-15', $invoice->due_date->toDateString());
        $this->assertSame(1_000_000, $invoice->amount);
        $this->assertSame(Invoice::STATUS_UNPAID, $invoice->status);
        $this->assertSame(Room::STATUS_OCCUPIED, $this->room->fresh()->status);
    }

    public function test_pemilik_cukup_isi_nama_dan_hp_lalu_penyewa_melengkapi_biodata(): void
    {
        $this->onboard([
            'occupation' => '', 'emergency_name' => '', 'emergency_relation' => '', 'emergency_phone' => '',
        ])->assertCreated();

        $tenant = User::where('phone', '082200000022')->firstOrFail();
        $tenant->update(['must_change_password' => false]);
        Sanctum::actingAs($tenant);

        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.profile_complete', false);

        $this->putJson('/api/v1/tenant/profile', [
            'occupation' => 'Mahasiswa', 'emergency_name' => 'Ibu Budi',
            'emergency_relation' => 'Ibu', 'emergency_phone' => '0833',
        ])->assertOk();

        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.profile_complete', true);
    }

    public function test_harga_belum_diatur_membatalkan_seluruh_onboarding(): void
    {
        $this->room->roomType->prices()->where('period_months', 6)->delete();

        $this->onboard(['next_period_months' => 6])->assertStatus(422);

        $this->assertDatabaseMissing('users', ['phone' => '082200000022']);
        $this->assertSame(0, Occupancy::count());
        $this->assertSame(Room::STATUS_VACANT, $this->room->fresh()->status);
    }

    public function test_kamar_terisi_tidak_meninggalkan_akun_yatim(): void
    {
        $this->room->update(['status' => Room::STATUS_OCCUPIED]);

        $this->onboard()->assertStatus(409);

        $this->assertDatabaseMissing('users', ['phone' => '082200000022']);
    }

    public function test_siklus_tanggal_31_tidak_bergeser_permanen(): void
    {
        $this->onboard(['start_date' => '2027-01-31'])->assertCreated();
        $occupancy = Occupancy::sole();
        $service = app(InvoiceService::class);

        $service->issueNext($occupancy);
        $service->issueNext($occupancy);

        $starts = Invoice::orderBy('period_start')->get()
            ->map(fn ($i) => $i->period_start->toDateString().'..'.$i->period_end->toDateString())
            ->all();

        $this->assertSame([
            '2027-01-31..2027-02-27',
            '2027-02-28..2027-03-30',
            '2027-03-31..2027-04-29',
        ], $starts);
    }

    public function test_scheduler_terbit_h14_idempotent_dan_tandai_terlambat(): void
    {
        $this->onboard()->assertCreated();

        // H-15 periode kedua (15 Feb): belum terbit. Tagihan pertama lewat jatuh tempo.
        Carbon::setTestNow('2027-01-31 07:00:00');
        $this->daily();
        $this->assertSame(1, Invoice::count());
        $this->assertSame(Invoice::STATUS_OVERDUE, Invoice::sole()->status);

        // H-14: terbit, dan dijalankan ulang tidak membuat ganda.
        Carbon::setTestNow('2027-02-01 07:00:00');
        $this->daily();
        $this->daily();

        $this->assertSame(2, Invoice::count());
        $second = Invoice::orderByDesc('period_start')->first();
        $this->assertSame('2027-02-15', $second->due_date->toDateString());
        $this->assertSame(Invoice::STATUS_UNPAID, $second->status);
    }

    public function test_pindah_kamar_melanjutkan_siklus_tanpa_tagihan_ganda(): void
    {
        $this->onboard()->assertCreated();
        $room2 = Room::create([
            'number' => '102', 'floor' => 1, 'room_type_id' => $this->room->room_type_id, 'status' => Room::STATUS_VACANT,
        ]);

        $this->postJson('/api/v1/owner/occupancies/'.Occupancy::sole()->id.'/move', [
            'room_id' => $room2->id, 'start_date' => '2027-01-20',
        ])->assertCreated();

        $invoice = app(InvoiceService::class)->issueNext(
            Occupancy::where('status', Occupancy::STATUS_ACTIVE)->sole()
        );

        // Periode lanjut dari anchor 15 Jan, bukan mulai ulang dari 20 Jan.
        $this->assertSame('2027-02-15', $invoice->period_start->toDateString());
        $this->assertSame(2, Invoice::count());
    }

    public function test_pindah_dua_kali_di_hari_yang_sama_tidak_membuat_rantai_hunian_berputar(): void
    {
        $this->onboard()->assertCreated();
        $room2 = Room::create([
            'number' => '102', 'floor' => 1, 'room_type_id' => $this->room->room_type_id, 'status' => Room::STATUS_VACANT,
        ]);

        $this->postJson('/api/v1/owner/occupancies/'.Occupancy::sole()->id.'/move', [
            'room_id' => $room2->id, 'start_date' => '2027-01-20',
        ])->assertCreated();
        $this->postJson('/api/v1/owner/occupancies/'.Occupancy::where('status', Occupancy::STATUS_ACTIVE)->sole()->id.'/move', [
            'room_id' => $this->room->id, 'start_date' => '2027-01-20',
        ])->assertCreated();

        $service = app(InvoiceService::class);
        $active = Occupancy::where('status', Occupancy::STATUS_ACTIVE)->sole();

        $this->assertSame(
            Occupancy::orderBy('id')->pluck('id')->all(),
            $service->chain($active)->pluck('id')->all(),
        );
        $this->assertSame('2027-02-15', $service->issueNext($active)->period_start->toDateString());
        $this->assertSame(2, Invoice::count());
    }

    public function test_tagihan_batal_tidak_dihitung_dan_periode_diterbitkan_lagi(): void
    {
        $this->onboard()->assertCreated();
        Invoice::sole()->update(['status' => Invoice::STATUS_CANCELLED]);

        $invoice = app(InvoiceService::class)->issueNext(Occupancy::sole());

        $this->assertSame('2027-01-15', $invoice->period_start->toDateString());
    }

    public function test_endpoint_penyewa_mengembalikan_data_miliknya(): void
    {
        $this->onboard()->assertCreated();
        Setting::put('kost_rules', 'Jam malam 22.00');

        $tenant = User::where('phone', '082200000022')->firstOrFail();
        $tenant->update(['must_change_password' => false]);
        Sanctum::actingAs($tenant);

        $this->getJson('/api/v1/tenant/dashboard')->assertOk()
            ->assertJsonPath('data.occupancy.room.number', '101')
            ->assertJsonPath('data.occupancy.room.type_name', 'AC')
            ->assertJsonPath('data.active_invoice.amount', 1_000_000)
            ->assertJsonMissingPath('data.user.id')
            ->assertJsonMissingPath('data.user.phone')
            ->assertJsonMissingPath('data.occupancy.id')
            ->assertJsonMissingPath('data.occupancy.room.id')
            ->assertJsonMissingPath('data.occupancy.deposit_amount')
            ->assertJsonMissingPath('data.occupancy.deposit_status')
            ->assertJsonMissingPath('data.bank');

        $this->getJson('/api/v1/tenant/room')->assertOk()
            ->assertJsonPath('data.kost_rules', 'Jam malam 22.00');

        $invoice = Invoice::sole();
        $payment = Payment::create([
            'invoice_id' => $invoice->id,
            'method' => 'transfer',
            'amount' => 1_000_000,
            'paid_at' => '2027-01-10',
            'proof_path' => 'payments/private-proof.pdf',
            'gateway_reference' => 'private-gateway-reference',
            'status' => Payment::STATUS_PENDING,
            'verified_by' => null,
        ]);
        $invoiceResponse = $this->getJson('/api/v1/tenant/invoices')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.payments.0.id', $payment->id)
            ->assertJsonPath('data.0.payments.0.amount', 1_000_000);
        $this->assertArrayNotHasKey('proof_path', $invoiceResponse->json('data.0.payments.0'));
        $this->assertArrayNotHasKey('proof_url', $invoiceResponse->json('data.0.payments.0'));
        $this->assertArrayNotHasKey('gateway_reference', $invoiceResponse->json('data.0.payments.0'));
        $this->assertArrayNotHasKey('verified_by', $invoiceResponse->json('data.0.payments.0'));

        $this->putJson('/api/v1/tenant/profile', [
            'occupation' => 'Karyawan', 'emergency_name' => 'Ayah',
            'emergency_relation' => 'Ayah', 'emergency_phone' => '0844',
        ])->assertOk()->assertJsonPath('data.occupation', 'Karyawan');

        $this->getJson('/api/v1/tenant/profile')->assertOk()
            ->assertJsonPath('data.emergency_name', 'Ayah');

        $this->patchJson('/api/v1/tenant/occupancy/next-period', ['next_period_months' => 6])->assertOk();
        $this->assertSame(6, Occupancy::sole()->next_period_months);

        $this->patchJson('/api/v1/tenant/occupancy/next-period', ['next_period_months' => 3])->assertStatus(422);

        // Pemilik diberi tahu sekali saat pilihan berubah, tidak saat disimpan ulang.
        $this->assertSame(1, AppNotification::where('user_id', $this->owner->id)->where('type', 'occupancy_period')->count());
        $this->patchJson('/api/v1/tenant/occupancy/next-period', ['next_period_months' => 6])->assertOk();
        $this->assertSame(1, AppNotification::where('user_id', $this->owner->id)->where('type', 'occupancy_period')->count());

        // Periode tanpa harga di tipe kamar ditolak agar tagihan berikutnya tidak gagal dibuat.
        Occupancy::sole()->room->roomType->prices()->where('period_months', 12)->delete();
        $this->patchJson('/api/v1/tenant/occupancy/next-period', ['next_period_months' => 12])
            ->assertStatus(422)->assertJsonPath('code', 'ROOM_TYPE_PRICE_MISSING');
        $this->assertSame(6, Occupancy::sole()->next_period_months);

        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.role', 'tenant');
    }

    public function test_pemilik_tidak_bisa_membuka_endpoint_penyewa_dan_sebaliknya(): void
    {
        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/tenant/dashboard')->assertForbidden();
        $this->getJson('/api/v1/owner/invoices')->assertOk();

        $this->onboard()->assertCreated();
        $tenant = User::where('phone', '082200000022')->firstOrFail();
        $tenant->update(['must_change_password' => false]);
        Sanctum::actingAs($tenant);
        $this->getJson('/api/v1/owner/invoices')->assertForbidden();
    }

    public function test_daftar_tagihan_pemilik_bisa_difilter_status(): void
    {
        $this->onboard()->assertCreated();
        Sanctum::actingAs($this->owner);

        $this->getJson('/api/v1/owner/invoices?status=unpaid')->assertOk()
            ->assertJsonPath('data.total', 1)
            ->assertJsonPath('data.data.0.occupancy.user.name', 'Budi');

        $this->getJson('/api/v1/owner/invoices?status=paid')->assertOk()
            ->assertJsonPath('data.total', 0);
    }
}
