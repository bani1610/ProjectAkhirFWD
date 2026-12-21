<?php

namespace Tests\Feature\Api\V1\Owner;

use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RoomOccupancyStatusTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $tenant;

    private User $tenantKedua;

    private Room $room;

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
            'name' => 'Tenant Pertama',
            'phone' => '081200000002',
            'password' => 'password',
            'is_active' => true,
            'must_change_password' => false,
        ]);

        $this->tenantKedua = User::create([
            'role' => User::ROLE_TENANT,
            'name' => 'Tenant Kedua',
            'phone' => '081200000003',
            'password' => 'password',
            'is_active' => true,
            'must_change_password' => false,
        ]);

        $roomType = RoomType::create([
            'name' => 'AC',
        ]);

        $this->room = Room::create([
            'number' => '101',
            'floor' => 1,
            'room_type_id' => $roomType->id,
            'status' => Room::STATUS_OCCUPIED,
        ]);

        $this->occupancy = Occupancy::create([
            'user_id' => $this->tenant->id,
            'room_id' => $this->room->id,
            'start_date' => '2026-11-01',
            'next_period_months' => 1,
            'status' => Occupancy::STATUS_ACTIVE,
        ]);

        Sanctum::actingAs($this->owner, ['owner']);
    }

    public function test_owner_tidak_dapat_mengubah_status_kamar_yang_masih_dihuni(): void
    {
        $this->putJson('/api/v1/owner/rooms/'.$this->room->id, [
            'status' => Room::STATUS_MAINTENANCE,
        ])
            ->assertStatus(409)
            ->assertJsonPath('success', false)
            ->assertJsonPath('code', 'ROOM_HAS_ACTIVE_OCCUPANCY');

        $this->assertDatabaseHas('rooms', [
            'id' => $this->room->id,
            'status' => Room::STATUS_OCCUPIED,
        ]);
    }

    public function test_tenant_kedua_tidak_dapat_ditempatkan_di_kamar_yang_sudah_dihuni(): void
    {
        $this->postJson('/api/v1/owner/occupancies', [
            'user_id' => $this->tenantKedua->id,
            'room_id' => $this->room->id,
            'start_date' => '2026-11-28',
            'next_period_months' => 1,
        ])
            ->assertStatus(409)
            ->assertJsonPath('success', false)
            ->assertJsonPath('code', 'OCCUPANCY_CONFLICT');

        $this->assertDatabaseCount('occupancies', 1);
        $this->assertDatabaseHas('occupancies', [
            'id' => $this->occupancy->id,
            'user_id' => $this->tenant->id,
            'room_id' => $this->room->id,
            'status' => Occupancy::STATUS_ACTIVE,
        ]);
    }

    public function test_pindah_kamar_memindahkan_saldo_kredit_sewa(): void
    {
        $this->occupancy->update([
            'deposit_amount' => 500000,
            'deposit_status' => 'received',
            'deposit_note' => 'Deposit sudah diterima',
            'rent_credit_balance' => 500000,
        ]);

        $newRoom = Room::create([
            'number' => '102',
            'floor' => 1,
            'room_type_id' => $this->room->room_type_id,
            'status' => Room::STATUS_VACANT,
        ]);

        $this->postJson(
            '/api/v1/owner/occupancies/'.$this->occupancy->id.'/move',
            [
                'room_id' => $newRoom->id,
                'start_date' => '2026-11-28',
                'next_period_months' => 1,
            ]
        )
            ->assertSuccessful();

        $this->assertDatabaseHas('occupancies', [
            'id' => $this->occupancy->id,
            'deposit_amount' => 500000,
            'deposit_status' => 'received',
            'deposit_note' => 'Deposit sudah diterima',
            'rent_credit_balance' => 0,
        ]);

        $this->assertDatabaseHas('occupancies', [
            'user_id' => $this->tenant->id,
            'room_id' => $newRoom->id,
            'deposit_amount' => 0,
            'deposit_status' => 'pending',
            'rent_credit_balance' => 500000,
            'status' => Occupancy::STATUS_ACTIVE,
        ]);
    }

    public function test_move_menolak_tanggal_sebelum_mulai_hunian_lama(): void
    {
        $roomType = RoomType::firstOrCreate(['name' => 'Non-AC']);

        $newRoom = Room::create([
            'number' => '102',
            'floor' => 1,
            'room_type_id' => $roomType->id,
            'status' => Room::STATUS_VACANT,
        ]);

        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/move', [
            'room_id' => $newRoom->id,
            'start_date' => '2026-10-31',
        ])
            ->assertStatus(409)
            ->assertJsonPath('success', false)
            ->assertJsonPath('code', 'OCCUPANCY_MOVE_CONFLICT');

        $this->assertDatabaseHas('occupancies', [
            'id' => $this->occupancy->id,
            'status' => Occupancy::STATUS_ACTIVE,
            'end_date' => null,
        ]);
    }

    public function test_move_menolak_format_tanggal_yang_tidak_sesuai(): void
    {
        $roomType = RoomType::firstOrCreate(['name' => 'Non-AC']);

        $newRoom = Room::create([
            'number' => '102',
            'floor' => 1,
            'room_type_id' => $roomType->id,
            'status' => Room::STATUS_VACANT,
        ]);

        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/move', [
            'room_id' => $newRoom->id,
            'start_date' => '1 Nov 2026',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('start_date');
    }

    public function test_checkout_menolak_tanggal_sebelum_mulai_hunian(): void
    {
        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '2026-10-31',
        ])
            ->assertStatus(409)
            ->assertJsonPath('success', false)
            ->assertJsonPath('code', 'OCCUPANCY_CHECKOUT_CONFLICT');

        $this->assertDatabaseHas('occupancies', [
            'id' => $this->occupancy->id,
            'status' => Occupancy::STATUS_ACTIVE,
            'end_date' => null,
        ]);
    }

    public function test_checkout_menolak_format_tanggal_yang_tidak_sesuai(): void
    {
        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '1 Nov 2026',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('end_date');
    }

    public function test_checkout_menonaktifkan_akun_dan_mencabut_token_penyewa(): void
    {
        $this->tenant->createToken('tenant', ['tenant']);

        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '2026-12-01',
        ])->assertOk();

        $this->assertFalse($this->tenant->fresh()->is_active);
        $this->assertSame(0, $this->tenant->tokens()->count());
        $this->assertSame(Room::STATUS_VACANT, $this->room->fresh()->status);
    }

    public function test_checkout_dengan_sisa_saldo_sewa_wajib_memilih_tindakan(): void
    {
        $this->occupancy->update(['rent_credit_balance' => 400000]);

        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '2026-12-01',
        ])
            ->assertStatus(409)
            ->assertJsonPath('code', 'CREDIT_BALANCE_REMAINING')
            ->assertJsonPath('meta.rent_credit_balance', 400000);

        $this->assertDatabaseHas('occupancies', [
            'id' => $this->occupancy->id,
            'status' => Occupancy::STATUS_ACTIVE,
            'rent_credit_balance' => 400000,
        ]);
        $this->assertDatabaseCount('deposit_transactions', 0);
        $this->assertTrue($this->tenant->fresh()->is_active);
    }

    public function test_checkout_mencatat_sisa_saldo_yang_dikembalikan(): void
    {
        $this->occupancy->update(['rent_credit_balance' => 400000]);

        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '2026-12-01',
            'credit_action' => 'refund',
        ])->assertOk();

        $this->assertDatabaseHas('occupancies', [
            'id' => $this->occupancy->id,
            'status' => Occupancy::STATUS_ENDED,
            'rent_credit_balance' => 0,
        ]);
        $this->assertDatabaseHas('deposit_transactions', [
            'occupancy_id' => $this->occupancy->id,
            'type' => 'refunded',
            'amount' => 400000,
            'recorded_by' => $this->owner->id,
        ]);
    }

    public function test_checkout_mencatat_sisa_saldo_yang_hangus(): void
    {
        $this->occupancy->update(['rent_credit_balance' => 250000]);

        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '2026-12-01',
            'credit_action' => 'forfeit',
        ])->assertOk();

        $this->assertDatabaseHas('deposit_transactions', [
            'occupancy_id' => $this->occupancy->id,
            'type' => 'forfeited',
            'amount' => 250000,
        ]);
    }

    public function test_checkout_tanpa_sisa_saldo_tidak_butuh_tindakan_dan_tidak_mencatat_transaksi(): void
    {
        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '2026-12-01',
        ])->assertOk();

        $this->assertDatabaseCount('deposit_transactions', 0);
    }

    public function test_checkout_menolak_tindakan_saldo_yang_tidak_dikenal(): void
    {
        $this->postJson('/api/v1/owner/occupancies/'.$this->occupancy->id.'/checkout', [
            'end_date' => '2026-12-01',
            'credit_action' => 'sumbang',
        ])->assertStatus(422)->assertJsonValidationErrors('credit_action');
    }
}
