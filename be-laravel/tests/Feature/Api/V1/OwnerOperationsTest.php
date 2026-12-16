<?php

namespace Tests\Feature\Api\V1;

use App\Models\Complaint;
use App\Models\Facility;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Payment;
use App\Models\Room;
use App\Models\RoomFacility;
use App\Models\RoomType;
use App\Models\Setting;
use App\Models\User;
use App\Services\InvoiceService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OwnerOperationsTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $tenant;

    private Room $room;

    private Occupancy $occupancy;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2027-03-10 08:00:00');

        $this->owner = User::create([
            'role' => User::ROLE_OWNER, 'name' => 'Pemilik', 'phone' => '081100000011',
            'password' => bin2hex(random_bytes(8)), 'is_active' => true, 'must_change_password' => false,
        ]);

        [$this->tenant] = User::createTenant([
            'name' => 'Budi', 'phone' => '082200000022', 'password' => bin2hex(random_bytes(8)), 'occupation' => 'Mahasiswa',
            'emergency_name' => 'Ibu', 'emergency_relation' => 'Ibu', 'emergency_phone' => '0833',
        ]);

        $type = RoomType::create(['name' => 'AC']);
        $type->prices()->create(['period_months' => 1, 'price' => 1_000_000]);
        $this->room = Room::create(['number' => '101', 'floor' => 1, 'room_type_id' => $type->id, 'status' => Room::STATUS_OCCUPIED]);
        Room::create(['number' => '102', 'floor' => 1, 'room_type_id' => $type->id, 'status' => Room::STATUS_VACANT]);

        $this->occupancy = Occupancy::create([
            'user_id' => $this->tenant->id, 'room_id' => $this->room->id, 'start_date' => '2027-02-01',
            'next_period_months' => 1, 'deposit_amount' => 500_000, 'status' => Occupancy::STATUS_ACTIVE,
        ]);

        Sanctum::actingAs($this->owner);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_crud_penyewa_riwayat_dan_aktivasi(): void
    {
        $created = $this->postJson('/api/v1/owner/tenants', [
            'name' => 'Siti', 'phone' => '084400000044', 'occupation' => 'Karyawan',
            'emergency_name' => 'Ayah', 'emergency_relation' => 'Ayah', 'emergency_phone' => '0855',
        ])->assertCreated()->assertJsonPath('data.must_change_password', true);

        // Password sementara dibuat backend dan bisa dipakai login.
        $siti = User::where('phone', '084400000044')->firstOrFail();
        $this->assertTrue(password_verify($created->json('data.temporary_password'), $siti->password));

        $this->postJson('/api/v1/owner/tenants', ['name' => 'X', 'phone' => '084400000044'])
            ->assertStatus(422)->assertJsonValidationErrors(['phone'])->assertJsonMissingValidationErrors(['occupation']);

        $this->getJson('/api/v1/owner/tenants?q=bud')->assertOk()
            ->assertJsonPath('data.total', 1)
            ->assertJsonPath('data.data.0.active_occupancy.room.number', '101');

        $this->putJson("/api/v1/owner/tenants/{$this->tenant->id}", ['name' => 'Budi S', 'occupation' => 'Dosen'])
            ->assertOk()->assertJsonPath('data.name', 'Budi S')->assertJsonPath('data.occupation', 'Dosen');

        $this->putJson("/api/v1/owner/tenants/{$this->tenant->id}", ['phone' => '084400000044'])->assertStatus(422);

        $this->getJson("/api/v1/owner/tenants/{$this->tenant->id}")->assertOk()
            ->assertJsonPath('data.active_occupancy.room.room_type.name', 'AC');

        $this->getJson("/api/v1/owner/tenants/{$this->tenant->id}/history")->assertOk()->assertJsonCount(1, 'data');

        $this->tenant->createToken('hp');
        $this->patchJson("/api/v1/owner/tenants/{$this->tenant->id}/activation", ['is_active' => false])
            ->assertOk()->assertJsonPath('data.is_active', false);
        $this->assertSame(0, $this->tenant->tokens()->count());

        $this->patchJson("/api/v1/owner/tenants/{$this->tenant->id}/activation", ['is_active' => true])
            ->assertOk()->assertJsonPath('data.is_active', true);

        $this->getJson("/api/v1/owner/tenants/{$this->owner->id}")->assertNotFound();
    }

    public function test_pengaturan_kost(): void
    {
        Setting::put('bank_name', 'BCA');

        $this->getJson('/api/v1/owner/settings')->assertOk()
            ->assertJsonPath('data.bank_name', 'BCA')
            ->assertJsonPath('data.kost_name', null);

        $this->putJson('/api/v1/owner/settings', ['kost_name' => 'Kost Melati', 'bank_account_number' => '123-456'])
            ->assertOk()->assertJsonPath('data.kost_name', 'Kost Melati');

        $this->putJson('/api/v1/owner/settings', ['bank_account_number' => 'abc'])->assertStatus(422);
        $this->assertSame('123-456', Setting::get('bank_account_number'));

        // Nomor WhatsApp kost diatur pemilik lalu dipakai halaman publik, tanpa rekening.
        $this->putJson('/api/v1/owner/settings', ['kost_whatsapp' => '+62 812'])->assertStatus(422);
        $this->putJson('/api/v1/owner/settings', ['kost_whatsapp' => '081234567890'])
            ->assertOk()->assertJsonPath('data.kost_whatsapp', '081234567890');

        $public = $this->getJson('/api/v1/kost-info')->assertOk()
            ->assertJsonPath('data.kost_whatsapp', '081234567890')
            ->assertJsonPath('data.kost_name', 'Kost Melati');
        $this->assertArrayNotHasKey('bank_account_number', $public->json('data'));
    }

    public function test_legacy_deposit_writes_are_disabled_and_history_remains_readable(): void
    {
        $url = "/api/v1/owner/occupancies/{$this->occupancy->id}/deposits";

        $this->postJson($url, ['type' => 'received', 'amount' => 500_000, 'transaction_date' => '2027-02-01'])
            ->assertStatus(405);

        $this->getJson($url)->assertOk()->assertJsonCount(0, 'data');

        $this->getJson("/api/v1/owner/occupancies/{$this->occupancy->id}")->assertOk()
            ->assertJsonPath('data.room.room_type.name', 'AC')
            ->assertJsonCount(0, 'data.deposit_transactions');
    }

    public function test_riwayat_kondisi_fasilitas_kamar_dan_bersama(): void
    {
        $ac = Facility::create(['name' => 'AC', 'scope' => Facility::SCOPE_ROOM]);
        $dapur = Facility::create(['name' => 'Dapur', 'scope' => Facility::SCOPE_SHARED]);
        $roomFacility = RoomFacility::create(['room_id' => $this->room->id, 'facility_id' => $ac->id, 'condition_status' => 'good']);

        $this->postJson("/api/v1/owner/rooms/{$this->room->id}/facilities/{$ac->id}/condition-histories", [
            'condition_status' => 'damaged', 'note' => 'Bocor',
        ])->assertCreated();
        $this->assertSame('damaged', $roomFacility->fresh()->condition_status);

        $this->getJson("/api/v1/owner/rooms/{$this->room->id}/facilities/{$ac->id}/condition-histories")
            ->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.recorder.name', $this->owner->name);

        // Fasilitas yang belum tercatat pada kamar ditolak.
        $this->postJson("/api/v1/owner/rooms/{$this->room->id}/facilities/{$dapur->id}/condition-histories", [
            'condition_status' => 'fair',
        ])->assertNotFound();

        $this->postJson("/api/v1/owner/shared-facilities/{$dapur->id}/condition-histories", ['condition_status' => 'fair'])
            ->assertCreated();
        $this->postJson("/api/v1/owner/shared-facilities/{$ac->id}/condition-histories", ['condition_status' => 'fair'])
            ->assertStatus(422);

        // Riwayat fasilitas bersama tidak tercampur riwayat kamar.
        $this->getJson("/api/v1/owner/shared-facilities/{$dapur->id}/condition-histories")
            ->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_dashboard_dan_laporan(): void
    {
        $service = app(InvoiceService::class);
        $first = $service->issueFirst($this->occupancy);              // 1 Feb
        $second = $service->issueNext($this->occupancy);              // 1 Mar
        $first->update(['status' => Invoice::STATUS_PAID]);
        $second->update(['status' => Invoice::STATUS_OVERDUE]);
        Payment::create([
            'invoice_id' => $first->id, 'method' => 'cash', 'amount' => 1_000_000,
            'paid_at' => '2027-03-02', 'status' => Payment::STATUS_APPROVED,
        ]);
        Complaint::create([
            'user_id' => $this->tenant->id, 'room_id' => $this->room->id, 'category' => 'damage',
            'title' => 'AC bocor', 'description' => '-', 'status' => 'resolved',
            'repair_cost' => 150_000, 'resolved_at' => '2027-03-05 10:00:00',
        ]);

        $this->getJson('/api/v1/owner/dashboard')->assertOk()
            ->assertJsonPath('data.summary.rooms_total', 2)
            ->assertJsonPath('data.summary.rooms_occupied', 1)
            ->assertJsonPath('data.summary.income_this_month', 1_000_000)
            ->assertJsonPath('data.summary.overdue_count', 1)
            ->assertJsonPath('data.summary.overdue_amount', 1_000_000)
            ->assertJsonPath('data.invoices.0.occupancy.user.name', 'Budi')
            ->assertJsonCount(1, 'data.complaints');

        $this->getJson('/api/v1/owner/reports/payments?from=2027-03-01&to=2027-03-31')->assertOk()
            ->assertJsonPath('data.total', 1_000_000)
            ->assertJsonPath('data.rows.0.method', 'Tunai');
        $this->getJson('/api/v1/owner/reports/payments?from=2027-04-01&to=2027-04-30')->assertOk()
            ->assertJsonPath('data.total', 0);
        $this->getJson('/api/v1/owner/reports/arrears')->assertOk()
            ->assertJsonPath('data.rows.0.days_late', 9);
        $this->getJson('/api/v1/owner/reports/repairs')->assertOk()
            ->assertJsonPath('data.total', 150_000);
        $this->getJson('/api/v1/owner/reports/payments?from=2027-03-31&to=2027-03-01')->assertStatus(422);

        $csv = $this->get('/api/v1/owner/reports/arrears/export')->assertOk()->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertStringContainsString('Budi', $csv);
    }

    public function test_penyewa_tidak_bisa_membuka_endpoint_pemilik(): void
    {
        $this->tenant->update(['must_change_password' => false]);
        Sanctum::actingAs($this->tenant);

        foreach (['/api/v1/owner/dashboard', '/api/v1/owner/tenants', '/api/v1/owner/settings', '/api/v1/owner/reports/payments'] as $url) {
            $this->getJson($url)->assertForbidden();
        }
    }

    public function test_nomor_hp_penyewa_baru_harus_berformat_08(): void
    {
        // AUDIT-009: nomor seperti "123" sebelumnya lolos.
        $this->postJson('/api/v1/owner/tenants', ['name' => 'X', 'phone' => '123'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('phone');
    }
}
