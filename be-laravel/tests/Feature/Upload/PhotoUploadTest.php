<?php

namespace Tests\Feature\Upload;

use App\Models\Facility;
use App\Models\RoomFacility;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

/**
 * Unggah foto, penyimpanan privat, dan akses lewat URL bertanda tangan
 * (API Specification 9).
 */
class PhotoUploadTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    private $owner;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
        $this->owner = $this->makeOwner();
    }

    private function image(string $name = 'foto.jpg'): UploadedFile
    {
        return UploadedFile::fake()->image($name, 1200, 900);
    }

    // ----------------------------------------------------------- foto penyewa

    public function test_pemilik_mengunggah_foto_penyewa(): void
    {
        $tenant = $this->makeTenant();

        Sanctum::actingAs($this->owner, ['owner']);

        $response = $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', [
            'photo' => $this->image(),
        ]);

        $response->assertOk()->assertJsonStructure(['data' => ['tenant_id', 'photo_url']]);

        $tenant->refresh();
        $this->assertNotNull($tenant->photo_path);
        Storage::disk('local')->assertExists($tenant->photo_path);

        // Path filesystem tidak boleh dikirim ke klien.
        $this->assertArrayNotHasKey('photo_path', $response->json('data'));
    }

    public function test_foto_disimpan_dengan_nama_acak_bukan_nama_asli(): void
    {
        $tenant = $this->makeTenant();

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', [
            'photo' => $this->image('foto-asli-saya.jpg'),
        ])->assertOk();

        $path = $tenant->fresh()->photo_path;

        $this->assertStringNotContainsString('foto-asli-saya', $path);
        $this->assertMatchesRegularExpression(
            '/^tenants\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/',
            $path,
        );
    }

    public function test_gambar_dikompres_menjadi_jpeg_dengan_lebar_dibatasi(): void
    {
        $tenant = $this->makeTenant();

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', [
            'photo' => UploadedFile::fake()->image('besar.png', 4000, 3000),
        ])->assertOk();

        $path = $tenant->fresh()->photo_path;
        $contents = Storage::disk('local')->get($path);

        $size = getimagesizefromstring($contents);
        $this->assertNotFalse($size);
        $this->assertLessThanOrEqual((int) config('kostkuy.upload.image_max_width'), $size[0]);
        $this->assertSame('image/jpeg', $size['mime']);
    }

    public function test_berkas_bukan_gambar_ditolak(): void
    {
        $tenant = $this->makeTenant();

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', [
            'photo' => UploadedFile::fake()->create('dokumen.pdf', 100, 'application/pdf'),
        ])->assertStatus(422)->assertJsonValidationErrors('photo');
    }
    public function test_gambar_rusak_ditolak_422_bukan_500(): void
    {
        $tenant = $this->makeTenant();
        Sanctum::actingAs($this->owner, ['owner']);

        $rusak = UploadedFile::fake()->createWithContent('rusak.png', "\x89PNG\r\n\x1a\n".str_repeat('x', 64));

        $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', ['photo' => $rusak])
            ->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_IMAGE');
    }


    public function test_penyewa_tidak_bisa_mengunggah_foto_penyewa(): void
    {
        $tenant = $this->makeTenant();

        Sanctum::actingAs($tenant, ['tenant']);

        $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', [
            'photo' => $this->image(),
        ])->assertStatus(403);
    }

    // ------------------------------------------------- foto fasilitas kamar

    public function test_pemilik_mengunggah_foto_kondisi_awal_fasilitas(): void
    {
        $room = $this->makeRoom('101', $this->makeRoomType());
        $facility = Facility::create(['name' => 'AC', 'scope' => Facility::SCOPE_ROOM]);
        $roomFacility = RoomFacility::create([
            'room_id' => $room->id,
            'facility_id' => $facility->id,
            'condition_status' => 'good',
        ]);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson(
            '/api/v1/owner/rooms/'.$room->id.'/facilities/'.$roomFacility->id.'/photo',
            ['photo' => $this->image()],
        )->assertOk()->assertJsonStructure(['data' => ['photo_url', 'recorded_at']]);

        $roomFacility->refresh();
        $this->assertNotNull($roomFacility->photo_path);
        $this->assertNotNull($roomFacility->recorded_at, 'Tanggal pencatatan kondisi awal harus terisi.');
        Storage::disk('local')->assertExists($roomFacility->photo_path);
    }

    public function test_foto_fasilitas_kamar_lain_ditolak(): void
    {
        $type = $this->makeRoomType();
        $roomA = $this->makeRoom('101', $type);
        $roomB = $this->makeRoom('102', $type);

        $facility = Facility::create(['name' => 'AC', 'scope' => Facility::SCOPE_ROOM]);
        $roomFacility = RoomFacility::create([
            'room_id' => $roomA->id,
            'facility_id' => $facility->id,
            'condition_status' => 'good',
        ]);

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson(
            '/api/v1/owner/rooms/'.$roomB->id.'/facilities/'.$roomFacility->id.'/photo',
            ['photo' => $this->image()],
        )->assertStatus(404);
    }

    // ------------------------------------------------------- URL bertanda tangan

    public function test_url_bertanda_tangan_dapat_mengunduh_berkas(): void
    {
        $tenant = $this->makeTenant();

        Sanctum::actingAs($this->owner, ['owner']);

        $url = $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', [
            'photo' => $this->image(),
        ])->json('data.photo_url');

        $this->get($url)->assertOk();
    }

    public function test_url_tanpa_tanda_tangan_ditolak(): void
    {
        $tenant = $this->makeTenant();

        Sanctum::actingAs($this->owner, ['owner']);

        $this->postJson('/api/v1/owner/tenants/'.$tenant->id.'/photo', [
            'photo' => $this->image(),
        ])->assertOk();

        // Tanpa parameter signature, middleware "signed" harus menolak.
        $this->get('/api/v1/files/tenant-photo/'.$tenant->id)
            ->assertStatus(403);
    }

    public function test_penyewa_lain_tidak_bisa_membuka_foto_penyewa(): void
    {
        $budi = $this->makeTenant('081311110001', 'Budi');
        $siti = $this->makeTenant('081311110002', 'Siti');

        Sanctum::actingAs($this->owner, ['owner']);
        $url = $this->postJson('/api/v1/owner/tenants/'.$budi->id.'/photo', [
            'photo' => $this->image(),
        ])->json('data.photo_url');

        Sanctum::actingAs($siti, ['tenant']);
        $this->get($url)->assertStatus(404);
    }

    public function test_penyewa_bisa_membuka_foto_dirinya_sendiri(): void
    {
        $budi = $this->makeTenant('081311110001', 'Budi');

        Sanctum::actingAs($this->owner, ['owner']);
        $url = $this->postJson('/api/v1/owner/tenants/'.$budi->id.'/photo', [
            'photo' => $this->image(),
        ])->json('data.photo_url');

        Sanctum::actingAs($budi, ['tenant']);
        $this->get($url)->assertOk();
    }
}
