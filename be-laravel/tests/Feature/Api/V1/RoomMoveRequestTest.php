<?php

namespace Tests\Feature\Api\V1;

use App\Models\AppNotification;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomMoveRequest;
use App\Models\RoomType;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RoomMoveRequestTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $tenant;

    private Room $roomLama;

    private Room $roomTujuan;

    private Occupancy $occupancy;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-10 09:00:00');

        $this->owner = $this->user(User::ROLE_OWNER, '081200000101');
        $this->tenant = $this->user(User::ROLE_TENANT, '081200000102');

        $standar = RoomType::create(['name' => 'Non-AC']);
        $standar->prices()->createMany([
            ['period_months' => 1, 'price' => 1000000],
            ['period_months' => 6, 'price' => 5700000],
        ]);
        $type = RoomType::create(['name' => 'AC']);
        $type->prices()->create(['period_months' => 1, 'price' => 1500000]);

        $this->roomLama = Room::create(['number' => '101', 'floor' => 1, 'room_type_id' => $standar->id, 'status' => Room::STATUS_OCCUPIED]);
        $this->roomTujuan = Room::create(['number' => '202', 'floor' => 2, 'room_type_id' => $type->id, 'status' => Room::STATUS_VACANT]);

        $this->occupancy = Occupancy::create([
            'user_id' => $this->tenant->id,
            'room_id' => $this->roomLama->id,
            'start_date' => '2026-11-01',
            'next_period_months' => 1,
            'rent_credit_balance' => 200000,
            'status' => Occupancy::STATUS_ACTIVE,
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function user(string $role, string $phone): User
    {
        return User::create([
            'role' => $role,
            'name' => $role === User::ROLE_OWNER ? 'Pemilik' : 'Rina',
            'phone' => $phone,
            'password' => bin2hex(random_bytes(8)),
            'is_active' => true,
            'must_change_password' => false,
        ]);
    }

    private function ajukan(array $override = [])
    {
        Sanctum::actingAs($this->tenant, ['tenant']);

        return $this->postJson('/api/v1/tenant/room-move-requests', $override + [
            'target_room_id' => $this->roomTujuan->id,
            'move_date' => '2026-12-15',
            'reason' => 'Butuh kamar yang lebih tenang.',
        ]);
    }

    public function test_penyewa_mengajukan_pindah_dan_pemilik_mendapat_notifikasi(): void
    {
        $this->ajukan()->assertCreated()->assertJsonPath('data.status', 'pending');

        $this->assertTrue(AppNotification::where('user_id', $this->owner->id)->where('type', 'occupancy_move_request')->exists());
        // Pengajuan belum memindahkan apa pun.
        $this->assertSame(Occupancy::STATUS_ACTIVE, $this->occupancy->fresh()->status);
        $this->assertSame(Room::STATUS_VACANT, $this->roomTujuan->fresh()->status);
    }

    public function test_daftar_penyewa_membandingkan_tarif_pada_paket_penyewa(): void
    {
        Sanctum::actingAs($this->tenant, ['tenant']);

        $this->getJson('/api/v1/tenant/room-move-requests')
            ->assertOk()
            ->assertJsonPath('data.current.room_number', '101')
            ->assertJsonPath('data.current.price', 1000000)
            ->assertJsonCount(1, 'data.vacant_rooms')
            ->assertJsonPath('data.vacant_rooms.0.number', '202')
            ->assertJsonPath('data.vacant_rooms.0.type_name', 'AC')
            ->assertJsonPath('data.vacant_rooms.0.price', 1500000)
            ->assertJsonPath('data.vacant_rooms.0.price_difference', 500000);
    }

    public function test_kamar_tanpa_harga_paket_penyewa_tampil_tanpa_harga_dan_tidak_bisa_diajukan(): void
    {
        $this->occupancy->update(['next_period_months' => 6]);
        Sanctum::actingAs($this->tenant, ['tenant']);

        $this->getJson('/api/v1/tenant/room-move-requests')
            ->assertJsonPath('data.current.price', 5700000)
            ->assertJsonPath('data.vacant_rooms.0.price', null)
            ->assertJsonPath('data.vacant_rooms.0.price_difference', null);

        $this->ajukan()->assertStatus(422)->assertJsonPath('code', 'ROOM_TYPE_PRICE_MISSING');
        $this->assertDatabaseCount('room_move_requests', 0);
    }

    public function test_hanya_satu_pengajuan_menunggu_per_hunian(): void
    {
        $this->ajukan()->assertCreated();
        $this->ajukan()->assertStatus(409)->assertJsonPath('code', 'MOVE_REQUEST_PENDING');
    }

    public function test_kamar_tujuan_harus_kosong_dan_bukan_kamar_sendiri(): void
    {
        $this->roomTujuan->update(['status' => Room::STATUS_OCCUPIED]);
        $this->ajukan()->assertStatus(409)->assertJsonPath('code', 'ROOM_NOT_AVAILABLE');
        $this->ajukan(['target_room_id' => $this->roomLama->id])->assertStatus(409)->assertJsonPath('code', 'ROOM_NOT_AVAILABLE');
    }

    public function test_tanggal_pindah_tidak_boleh_lampau_dan_alasan_wajib(): void
    {
        $this->ajukan(['move_date' => '2026-12-09'])->assertStatus(422)->assertJsonValidationErrors('move_date');
        $this->ajukan(['reason' => ''])->assertStatus(422)->assertJsonValidationErrors('reason');
    }

    public function test_persetujuan_memindahkan_penyewa_beserta_saldo_dan_memberi_tahu_penyewa(): void
    {
        $id = $this->ajukan()->json('data.id');

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson("/api/v1/owner/room-move-requests/{$id}/approve")->assertOk();

        $this->assertSame(Occupancy::STATUS_MOVED, $this->occupancy->fresh()->status);
        $baru = Occupancy::where('user_id', $this->tenant->id)->where('status', Occupancy::STATUS_ACTIVE)->first();
        $this->assertSame($this->roomTujuan->id, $baru->room_id);
        $this->assertSame('2026-12-15', $baru->start_date->toDateString());
        $this->assertSame(200000, $baru->rent_credit_balance);
        $this->assertSame(Room::STATUS_VACANT, $this->roomLama->fresh()->status);
        $this->assertSame(Room::STATUS_OCCUPIED, $this->roomTujuan->fresh()->status);

        $request = RoomMoveRequest::find($id);
        $this->assertSame(RoomMoveRequest::STATUS_APPROVED, $request->status);
        $this->assertSame($this->owner->id, $request->decided_by);
        $this->assertTrue(AppNotification::where('user_id', $this->tenant->id)->where('type', 'occupancy_move_approved')->exists());
    }

    public function test_persetujuan_gagal_bila_kamar_tujuan_sudah_terisi_dan_pengajuan_tetap_menunggu(): void
    {
        $id = $this->ajukan()->json('data.id');
        $this->roomTujuan->update(['status' => Room::STATUS_OCCUPIED]);

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson("/api/v1/owner/room-move-requests/{$id}/approve")
            ->assertStatus(409)
            ->assertJsonPath('code', 'ROOM_NOT_AVAILABLE');

        $this->assertSame(RoomMoveRequest::STATUS_PENDING, RoomMoveRequest::find($id)->status);
        $this->assertSame(Occupancy::STATUS_ACTIVE, $this->occupancy->fresh()->status);
    }

    public function test_penolakan_wajib_beralasan_dan_tidak_bisa_diputuskan_dua_kali(): void
    {
        $id = $this->ajukan()->json('data.id');

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson("/api/v1/owner/room-move-requests/{$id}/reject")->assertStatus(422);
        $this->postJson("/api/v1/owner/room-move-requests/{$id}/reject", ['reason' => 'Kamar 202 sedang direnovasi.'])
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected');

        $this->assertTrue(AppNotification::where('user_id', $this->tenant->id)->where('type', 'occupancy_move_rejected')->exists());
        $this->postJson("/api/v1/owner/room-move-requests/{$id}/approve")->assertStatus(409)->assertJsonPath('code', 'MOVE_REQUEST_NOT_PENDING');
        $this->assertSame(Occupancy::STATUS_ACTIVE, $this->occupancy->fresh()->status);
    }

    public function test_penyewa_membatalkan_pengajuan_sendiri_tapi_bukan_milik_orang_lain(): void
    {
        $id = $this->ajukan()->json('data.id');

        Sanctum::actingAs($this->user(User::ROLE_TENANT, '081200000103'), ['tenant']);
        $this->postJson("/api/v1/tenant/room-move-requests/{$id}/cancel")->assertNotFound();

        Sanctum::actingAs($this->tenant, ['tenant']);
        $this->postJson("/api/v1/tenant/room-move-requests/{$id}/cancel")->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->assertTrue(AppNotification::where('user_id', $this->owner->id)->where('type', 'occupancy_move_cancelled')->exists());
        $this->postJson("/api/v1/tenant/room-move-requests/{$id}/cancel")->assertStatus(409);
    }

    public function test_pindah_langsung_oleh_pemilik_menggugurkan_pengajuan_yang_menunggu(): void
    {
        $id = $this->ajukan()->json('data.id');
        $lain = Room::create(['number' => '303', 'floor' => 3, 'room_type_id' => $this->roomLama->room_type_id, 'status' => Room::STATUS_VACANT]);

        Sanctum::actingAs($this->owner, ['owner']);
        $this->postJson("/api/v1/owner/occupancies/{$this->occupancy->id}/move", [
            'room_id' => $lain->id,
            'start_date' => '2026-12-10',
        ])->assertCreated();

        $this->assertSame(RoomMoveRequest::STATUS_CANCELLED, RoomMoveRequest::find($id)->status);

        // Penyewa bisa mengajukan lagi dari hunian barunya.
        $this->ajukan()->assertCreated();
    }

    public function test_daftar_pemilik_memuat_tarif_dan_sisa_tagihan_termasuk_dari_kamar_sebelumnya(): void
    {
        // Tagihan terlambat di kamar 101, sebagian sudah dibayar.
        $lama = Invoice::create([
            'number' => 'INV-202611-0001', 'occupancy_id' => $this->occupancy->id,
            'period_start' => '2026-11-01', 'period_end' => '2026-11-30', 'period_months' => 1,
            'amount' => 1000000, 'due_date' => '2026-11-01', 'status' => Invoice::STATUS_OVERDUE,
        ]);
        $lama->payments()->create(['method' => 'cash', 'amount' => 400000, 'status' => 'approved', 'paid_at' => '2026-11-05']);

        // Pemilik sempat memindahkan penyewa langsung ke kamar 100; tagihan kamar 101 tetap di hunian lama.
        $kamarSekarang = Room::create(['number' => '100', 'floor' => 1, 'room_type_id' => $this->roomLama->room_type_id, 'status' => Room::STATUS_VACANT]);
        Sanctum::actingAs($this->owner, ['owner']);
        $baru = $this->postJson("/api/v1/owner/occupancies/{$this->occupancy->id}/move", [
            'room_id' => $kamarSekarang->id,
            'start_date' => '2026-12-01',
        ])->assertCreated()->json('data.id');
        Invoice::create([
            'number' => 'INV-202612-0001', 'occupancy_id' => $baru,
            'period_start' => '2026-12-01', 'period_end' => '2026-12-31', 'period_months' => 1,
            'amount' => 1000000, 'due_date' => '2026-12-01', 'status' => Invoice::STATUS_UNPAID,
        ]);
        $this->ajukan()->assertCreated();

        Sanctum::actingAs($this->owner, ['owner']);
        $this->getJson('/api/v1/owner/room-move-requests?status=pending')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.user.name', 'Rina')
            ->assertJsonPath('data.0.target_room.number', '202')
            ->assertJsonPath('data.0.target_room.room_type.name', 'AC')
            ->assertJsonPath('data.0.period_months', 1)
            ->assertJsonPath('data.0.current_price', 1000000)
            ->assertJsonPath('data.0.target_price', 1500000)
            ->assertJsonPath('data.0.unpaid_amount', 1600000)
            ->assertJsonPath('data.0.has_unpaid_invoices', true)
            ->assertJsonPath('data.0.occupancy.rent_credit_balance', 200000);
    }

    public function test_dashboard_pemilik_menghitung_pengajuan_yang_menunggu(): void
    {
        $this->ajukan()->assertCreated();

        Sanctum::actingAs($this->owner, ['owner']);
        $this->getJson('/api/v1/owner/dashboard')->assertOk()->assertJsonPath('data.summary.pending_move_requests', 1);
    }

    public function test_daftar_pemilik_bisa_difilter_per_penyewa(): void
    {
        $this->ajukan()->assertCreated();

        Sanctum::actingAs($this->owner, ['owner']);
        $this->getJson('/api/v1/owner/room-move-requests?user_id='.$this->tenant->id)->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/owner/room-move-requests?user_id='.$this->owner->id)->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_penyewa_tidak_bisa_memakai_endpoint_pemilik(): void
    {
        $id = $this->ajukan()->json('data.id');

        $this->postJson("/api/v1/owner/room-move-requests/{$id}/approve")->assertForbidden();
    }
}
