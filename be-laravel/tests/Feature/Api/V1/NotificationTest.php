<?php

namespace Tests\Feature\Api\V1;

use App\Models\AppNotification;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\InvoiceService;
use App\Services\Notifier;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class NotificationTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $tenant;

    private Invoice $invoice;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2027-01-01 08:00:00');

        $this->owner = $this->user(User::ROLE_OWNER, '0811', 'Pemilik');
        $this->tenant = $this->user(User::ROLE_TENANT, '0822', 'Budi');

        $type = RoomType::create(['name' => 'AC']);
        $type->prices()->create(['period_months' => 1, 'price' => 1_000_000]);
        $room = Room::create(['number' => '101', 'floor' => 1, 'room_type_id' => $type->id, 'status' => Room::STATUS_OCCUPIED]);

        $occupancy = Occupancy::create([
            'user_id' => $this->tenant->id, 'room_id' => $room->id,
            'start_date' => '2027-01-15', 'next_period_months' => 1, 'status' => Occupancy::STATUS_ACTIVE,
        ]);

        $this->invoice = app(InvoiceService::class)->issueFirst($occupancy);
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

    private function runDaily(string $date): void
    {
        Carbon::setTestNow("{$date} 08:00:00");
        foreach (['billing:mark-overdue', 'billing:issue-invoices', 'billing:send-reminders'] as $command) {
            $this->artisan($command)->assertSuccessful();
        }
    }

    private function keys(User $user, string $type): array
    {
        return AppNotification::where('user_id', $user->id)->where('type', $type)->orderBy('id')->pluck('event_key')->all();
    }

    public function test_tagihan_terbit_memberi_notifikasi_ke_penyewa(): void
    {
        $this->assertSame(["invoice-issued:{$this->invoice->id}"], $this->keys($this->tenant, 'invoice_issued'));
        $this->assertStringContainsString('Rp 1.000.000', AppNotification::sole()->body);

        // Tagihan periode kedua terbit H-14 (1 Feb untuk periode 15 Feb) lewat scheduler.
        $this->runDaily('2027-02-01');
        $this->assertCount(2, $this->keys($this->tenant, 'invoice_issued'));
    }

    public function test_pengingat_jatuh_tempo_h7_h3_h0_tidak_ganda_dan_berhenti_saat_menunggu_verifikasi(): void
    {
        $id = $this->invoice->id;

        $this->runDaily('2027-01-08');
        $this->runDaily('2027-01-08'); // dijalankan ulang
        $this->runDaily('2027-01-09');
        $this->assertSame(["due:{$id}:H-7"], $this->keys($this->tenant, 'invoice_due'));

        $this->runDaily('2027-01-12');
        $this->assertSame(["due:{$id}:H-7", "due:{$id}:H-3"], $this->keys($this->tenant, 'invoice_due'));

        $this->invoice->update(['status' => Invoice::STATUS_PENDING]);
        $this->runDaily('2027-01-15');
        $this->assertCount(2, $this->keys($this->tenant, 'invoice_due'));

        // Bukti ditolak, tagihan kembali unpaid: pengingat lanjut.
        $this->invoice->update(['status' => Invoice::STATUS_UNPAID]);
        $this->runDaily('2027-01-15');
        $this->assertSame("due:{$id}:H-0", $this->keys($this->tenant, 'invoice_due')[2]);
        $this->assertSame([], $this->keys($this->owner, 'invoice_due'));
    }

    public function test_terlambat_h1_lalu_tiap_tiga_hari_ke_penyewa_dan_pemilik(): void
    {
        $id = $this->invoice->id;

        $this->runDaily('2027-01-16');
        $this->assertSame(Invoice::STATUS_OVERDUE, $this->invoice->fresh()->status);

        $this->runDaily('2027-01-17');
        $this->runDaily('2027-01-18');
        $this->assertSame(["overdue:{$id}:0"], $this->keys($this->tenant, 'invoice_overdue'));

        $this->runDaily('2027-01-19');
        $this->assertSame(["overdue:{$id}:0", "overdue:{$id}:1"], $this->keys($this->tenant, 'invoice_overdue'));
        $this->assertSame(["overdue:{$id}:0", "overdue:{$id}:1"], $this->keys($this->owner, 'invoice_overdue'));
        $this->assertStringContainsString('Budi', AppNotification::where('user_id', $this->owner->id)->first()->title);

        // Lunas: pengingat berhenti.
        $this->invoice->update(['status' => Invoice::STATUS_PAID]);
        $this->runDaily('2027-01-22');
        $this->assertCount(2, $this->keys($this->tenant, 'invoice_overdue'));
    }

    public function test_pengingat_pilih_periode_h21_sampai_h15_sekali(): void
    {
        $this->invoice->update(['status' => Invoice::STATUS_PAID]);

        $this->runDaily('2027-01-24'); // H-22 untuk periode 15 Feb
        $this->assertSame([], $this->keys($this->tenant, 'period_choice'));

        $this->runDaily('2027-01-25'); // H-21
        $this->runDaily('2027-01-31'); // H-15
        $this->assertSame(['period-choice:2027-02-15'], $this->keys($this->tenant, 'period_choice'));
    }

    public function test_endpoint_notifikasi_hanya_milik_sendiri(): void
    {
        $notifier = app(Notifier::class);
        $mine = $notifier->send($this->owner->id, 'test', 'Satu', 'isi');
        $notifier->send($this->owner->id, 'test', 'Dua', 'isi');
        $tenantsOwn = AppNotification::where('user_id', $this->tenant->id)->sole();

        Sanctum::actingAs($this->owner);

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonCount(2, 'data.notifications')
            ->assertJsonPath('data.unread_count', 2);

        $this->patchJson("/api/v1/notifications/{$tenantsOwn->id}/read")->assertNotFound();
        $this->assertNull($tenantsOwn->fresh()->read_at);

        $this->patchJson("/api/v1/notifications/{$mine->id}/read")->assertOk();
        $this->getJson('/api/v1/notifications?read=0')
            ->assertJsonCount(1, 'data.notifications')
            ->assertJsonPath('data.notifications.0.title', 'Dua');

        $this->patchJson('/api/v1/notifications/read-all')->assertOk()->assertJsonPath('data.updated', 1);
        $this->getJson('/api/v1/notifications')->assertJsonPath('data.unread_count', 0);

        Sanctum::actingAs($this->tenant);
        $this->getJson('/api/v1/notifications')
            ->assertJsonCount(1, 'data.notifications')
            ->assertJsonPath('data.unread_count', 1);
    }
}
