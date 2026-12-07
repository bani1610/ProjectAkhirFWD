<?php

namespace Tests\Feature\Api\V1;

use App\Models\AppNotification;
use App\Models\Complaint;
use App\Models\Facility;
use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomFacility;
use App\Models\RoomType;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ComplaintTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $budi;

    private User $siti;

    private Facility $ac;

    private Facility $kipas;

    private Facility $dapur;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Carbon::setTestNow('2027-03-10 08:00:00');

        $this->owner = $this->user(User::ROLE_OWNER, '0811', 'Pemilik');
        $this->budi = $this->user(User::ROLE_TENANT, '0822', 'Budi');
        $this->siti = $this->user(User::ROLE_TENANT, '0833', 'Siti');

        $type = RoomType::create(['name' => 'AC']);
        $r101 = Room::create(['number' => '101', 'floor' => 1, 'room_type_id' => $type->id, 'status' => Room::STATUS_OCCUPIED]);
        $r102 = Room::create(['number' => '102', 'floor' => 1, 'room_type_id' => $type->id, 'status' => Room::STATUS_OCCUPIED]);

        $this->ac = Facility::create(['name' => 'AC', 'scope' => Facility::SCOPE_ROOM]);
        $this->kipas = Facility::create(['name' => 'Kipas', 'scope' => Facility::SCOPE_ROOM]);
        $this->dapur = Facility::create(['name' => 'Dapur', 'scope' => Facility::SCOPE_SHARED]);
        RoomFacility::create(['room_id' => $r101->id, 'facility_id' => $this->ac->id]);
        RoomFacility::create(['room_id' => $r102->id, 'facility_id' => $this->kipas->id]);

        foreach ([[$this->budi, $r101], [$this->siti, $r102]] as [$tenant, $room]) {
            Occupancy::create([
                'user_id' => $tenant->id, 'room_id' => $room->id, 'start_date' => '2027-01-01',
                'next_period_months' => 1, 'status' => Occupancy::STATUS_ACTIVE,
            ]);
        }
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function user(string $role, string $phone, string $name): User
    {
        return User::create([
            'role' => $role, 'name' => $name, 'phone' => $phone, 'password' => bin2hex(random_bytes(8)),
            'is_active' => true, 'must_change_password' => false,
        ]);
    }

    private function create(User $tenant, array $override = [])
    {
        Sanctum::actingAs($tenant);

        return $this->post('/api/v1/tenant/complaints', array_merge([
            'category' => 'damage', 'facility_id' => $this->ac->id, 'urgency' => 'normal',
            'title' => 'AC bocor', 'description' => 'Menetes ke kasur',
            'photos' => [UploadedFile::fake()->image('a.jpg', 800, 600)],
        ], $override), ['Accept' => 'application/json']);
    }

    private function act(User $user, Complaint $c, string $action, array $data = [])
    {
        Sanctum::actingAs($user);

        return $this->postJson("/api/v1/complaints/{$c->id}/transition", ['action' => $action] + $data);
    }

    private function resolveData(): array
    {
        return [
            'root_cause_category' => 'normal_wear', 'root_cause_note' => 'Selang tersumbat',
            'action_taken' => 'Selang dibersihkan', 'repair_cost' => 0,
        ];
    }

    public function test_penyewa_membuat_keluhan_dengan_foto_dan_pemilik_diberi_tahu(): void
    {
        $this->create($this->budi, ['photos' => []])->assertStatus(422)->assertJsonValidationErrors('photos');
        // Fasilitas kamar orang lain ditolak; fasilitas bersama boleh.
        $this->create($this->budi, ['facility_id' => $this->kipas->id])->assertStatus(422)->assertJsonValidationErrors('facility_id');
        $this->create($this->budi, ['category' => 'damage', 'facility_id' => null])->assertStatus(422);
        $this->create($this->budi, ['category' => 'other', 'facility_id' => null])->assertCreated();

        $res = $this->create($this->budi, ['facility_id' => $this->dapur->id, 'urgency' => 'emergency'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.room_number', '101')
            ->assertJsonPath('data.facility_name', 'Dapur')
            ->assertJsonCount(1, 'data.photos');

        $complaint = Complaint::findOrFail($res->json('data.id'));
        $this->assertSame(1, $complaint->statusHistories()->count());
        $this->assertTrue(AppNotification::where('user_id', $this->owner->id)->where('title', 'like', '[DARURAT]%')->exists());

        // Daftar penyewa berisi keluhan sendiri dan fasilitas yang bisa dikeluhkan.
        $this->getJson('/api/v1/tenant/complaints')->assertOk()
            ->assertJsonCount(2, 'data.complaints')
            ->assertJsonCount(2, 'data.facilities');

        // Daftar pemilik: darurat yang belum selesai di urutan pertama.
        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/owner/complaints')->assertOk()
            ->assertJsonPath('data.0.urgency', 'emergency')
            ->assertJsonPath('data.0.tenant_name', 'Budi');
    }

    public function test_siklus_status_sesuai_aturan_transisi(): void
    {
        $complaint = Complaint::findOrFail($this->create($this->budi)->json('data.id'));

        // Penyewa tidak boleh menerima; pemilik tidak boleh melompati status.
        $this->act($this->budi, $complaint, 'accept')->assertStatus(409);
        $this->act($this->owner, $complaint, 'resolve', $this->resolveData())->assertStatus(409);

        $this->act($this->owner, $complaint, 'accept')->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->act($this->owner, $complaint, 'start_processing')->assertOk();
        // Penyelesaian wajib mengisi akar masalah, tindakan, dan biaya.
        $this->act($this->owner, $complaint, 'resolve')->assertStatus(422)
            ->assertJsonValidationErrors(['root_cause_category', 'root_cause_note', 'action_taken', 'repair_cost']);
        $this->act($this->owner, $complaint, 'resolve', $this->resolveData())->assertOk()
            ->assertJsonPath('data.status', 'resolved');

        // Belum beres: kembali Diproses.
        $this->act($this->owner, $complaint, 'confirm')->assertStatus(409);
        $this->act($this->budi, $complaint, 'reopen', ['note' => 'Masih menetes'])->assertOk()
            ->assertJsonPath('data.status', 'in_progress');

        $this->act($this->owner, $complaint, 'resolve', $this->resolveData())->assertOk();
        $this->act($this->budi, $complaint, 'confirm')->assertOk()->assertJsonPath('data.status', 'confirmed');
        $this->assertNotNull($complaint->fresh()->confirmed_at);

        $this->getJson("/api/v1/complaints/{$complaint->id}/status-histories")->assertOk()
            ->assertJsonCount(7, 'data')
            ->assertJsonPath('data.4.note', 'Masih menetes');

        $this->act($this->budi, $complaint, 'bogus')->assertStatus(422);
    }

    public function test_konfirmasi_otomatis_setelah_tiga_hari_dan_idempotent(): void
    {
        $complaint = Complaint::findOrFail($this->create($this->budi)->json('data.id'));
        foreach (['accept', 'start_processing'] as $action) {
            $this->act($this->owner, $complaint, $action)->assertOk();
        }
        $this->act($this->owner, $complaint, 'resolve', $this->resolveData())->assertOk();

        Carbon::setTestNow('2027-03-12 08:00:00');
        $this->artisan('complaints:auto-confirm')->assertSuccessful();
        $this->assertSame('resolved', $complaint->fresh()->status);

        Carbon::setTestNow('2027-03-13 08:00:01');
        $this->artisan('complaints:auto-confirm')->assertSuccessful();
        $this->artisan('complaints:auto-confirm')->assertSuccessful();

        $this->assertSame('confirmed', $complaint->fresh()->status);
        $this->assertSame(1, $complaint->statusHistories()->whereNull('changed_by')->count());
    }

    public function test_komentar_dan_isolasi_data_penyewa(): void
    {
        $complaint = Complaint::findOrFail($this->create($this->budi)->json('data.id'));

        // Spesifikasi memakai "comment"; frontend memakai "body". Keduanya diterima.
        Sanctum::actingAs($this->budi);
        $this->postJson("/api/v1/complaints/{$complaint->id}/comments", ['comment' => 'Mohon segera'])
            ->assertCreated()->assertJsonPath('data.role', 'tenant');
        Sanctum::actingAs($this->owner);
        $this->postJson("/api/v1/complaints/{$complaint->id}/comments", ['body' => 'Besok dicek'])->assertCreated();

        $this->assertTrue(AppNotification::where('user_id', $this->budi->id)->where('type', 'complaint_comment')->exists());

        Sanctum::actingAs($this->siti);
        $this->getJson("/api/v1/complaints/{$complaint->id}")->assertForbidden();
        $this->postJson("/api/v1/complaints/{$complaint->id}/comments", ['body' => 'iseng'])->assertForbidden();
        $this->postJson("/api/v1/complaints/{$complaint->id}/transition", ['action' => 'confirm'])->assertForbidden();

        Sanctum::actingAs($this->budi);
        $this->getJson("/api/v1/complaints/{$complaint->id}")->assertOk()->assertJsonCount(2, 'data.comments');

        // Foto tambahan, total maksimal 3.
        $this->post("/api/v1/complaints/{$complaint->id}/photos", [
            'photos' => [UploadedFile::fake()->image('b.jpg'), UploadedFile::fake()->image('c.jpg')],
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonCount(3, 'data.photos');
        $this->post("/api/v1/complaints/{$complaint->id}/photos", [
            'photos' => [UploadedFile::fake()->image('d.jpg')],
        ], ['Accept' => 'application/json'])->assertStatus(422);
    }

    public function test_penyewa_tanpa_hunian_aktif_tidak_bisa_membuat_keluhan(): void
    {
        Occupancy::where('user_id', $this->siti->id)->update(['status' => Occupancy::STATUS_ENDED]);

        $this->create($this->siti, ['facility_id' => $this->dapur->id])->assertStatus(409);
    }
}
