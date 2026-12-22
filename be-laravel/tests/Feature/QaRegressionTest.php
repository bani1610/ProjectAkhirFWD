<?php

namespace Tests\Feature;

use App\Models\AppNotification;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Reservation;
use App\Models\Room;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

/**
 * Regresi temuan QA KostKuy putaran 13 Desember 2026.
 */
class QaRegressionTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('midtrans.enabled', true);
        config()->set('midtrans.is_production', false);
        config()->set('midtrans.server_key', 'SB-Mid-server-test');
        config()->set('midtrans.client_key', 'SB-Mid-client-test');
    }

    public function test_seeder_tidak_membuat_penyewa_dummy(): void
    {
        $this->seed();

        // Hanya data master (pemilik, kamar, fasilitas); penyewa dibuat lewat aplikasi.
        $this->assertSame(0, User::where('role', User::ROLE_TENANT)->count());
        $this->assertSame(0, Payment::count());
        $this->assertGreaterThan(0, Room::count());
    }

    public function test_reservation_rejects_invalid_phone_number(): void
    {
        $type = $this->makeRoomType();
        $room = $this->makeRoom('301', $type);

        $this->postJson('/api/v1/reservations', [
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => '12345',
            'period_months' => 1,
            'start_date' => now()->addDay()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('guest_phone');

        $this->assertDatabaseCount('reservations', 0);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    public function test_reservation_sync_marks_dp_paid_without_webhook(): void
    {
        $owner = $this->makeOwner();
        $type = $this->makeRoomType();
        $room = $this->makeRoom('302', $type);
        $room->update(['status' => Room::STATUS_RESERVED]);

        $reservation = $this->makePendingReservation($room, now()->addHour());

        Http::fake([
            'api.sandbox.midtrans.com/v2/*/status' => Http::response([
                'order_id' => $reservation->gateway_reference,
                'transaction_status' => 'settlement',
                'fraud_status' => 'accept',
                'gross_amount' => number_format(Reservation::DP_AMOUNT, 2, '.', ''),
                'settlement_time' => now()->toDateTimeString(),
            ]),
        ]);

        $this->postJson("/api/v1/reservations/{$reservation->booking_code}/sync")
            ->assertOk()
            ->assertJsonPath('data.paid', true)
            ->assertJsonPath('data.status', Reservation::STATUS_PAID);

        $this->assertDatabaseHas('reservations', [
            'id' => $reservation->id,
            'status' => Reservation::STATUS_PAID,
        ]);
        $this->assertDatabaseHas('notifications', [
            'user_id' => $owner->id,
            'type' => 'reservation_paid',
        ]);
    }

    public function test_pending_reservation_can_be_cancelled_and_releases_room(): void
    {
        $owner = $this->makeOwner();
        $type = $this->makeRoomType();
        $room = $this->makeRoom('303', $type);
        $room->update(['status' => Room::STATUS_RESERVED]);
        $reservation = $this->makePendingReservation($room, now()->addHour());

        Sanctum::actingAs($owner, ['owner']);

        $this->postJson("/api/v1/owner/reservations/{$reservation->id}/cancel")
            ->assertOk();

        $this->assertDatabaseHas('reservations', [
            'id' => $reservation->id,
            'status' => Reservation::STATUS_CANCELLED,
        ]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    public function test_pembatalan_reservasi_berbayar_wajib_memilih_nasib_dp(): void
    {
        $owner = $this->makeOwner();
        $room = $this->makeRoom('305', $this->makeRoomType());
        $room->update(['status' => Room::STATUS_RESERVED]);
        $reservation = $this->makePendingReservation($room, now()->addHour());
        $reservation->update(['status' => Reservation::STATUS_PAID, 'paid_at' => now()]);

        Sanctum::actingAs($owner, ['owner']);
        $url = "/api/v1/owner/reservations/{$reservation->id}/cancel";

        // Tanpa keputusan, atau hangus tanpa alasan: ditolak dan reservasi tidak berubah.
        $this->postJson($url)->assertStatus(422)->assertJsonPath('code', 'DP_ACTION_REQUIRED');
        $this->postJson($url, ['dp_action' => 'forfeit'])->assertStatus(422)->assertJsonPath('code', 'FORFEIT_REASON_REQUIRED');
        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => Reservation::STATUS_PAID]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_RESERVED]);

        $this->postJson($url, ['dp_action' => 'refund'])->assertOk();

        $this->assertDatabaseHas('reservations', [
            'id' => $reservation->id,
            'status' => Reservation::STATUS_CANCELLED,
            'dp_outcome' => 'refunded',
        ]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    public function test_dp_hangus_hanya_bila_pemilik_menulis_alasan(): void
    {
        $owner = $this->makeOwner();
        $room = $this->makeRoom('306', $this->makeRoomType());
        $reservation = $this->makePendingReservation($room, now()->addHour());
        $reservation->update(['status' => Reservation::STATUS_PAID, 'paid_at' => now()]);

        Sanctum::actingAs($owner, ['owner']);

        $this->postJson("/api/v1/owner/reservations/{$reservation->id}/cancel", [
            'dp_action' => 'forfeit',
            'reason' => 'Tamu tidak datang sampai tanggal mulai.',
        ])->assertOk();

        $this->assertDatabaseHas('reservations', [
            'id' => $reservation->id,
            'dp_outcome' => 'forfeited',
            'cancel_reason' => 'Tamu tidak datang sampai tanggal mulai.',
        ]);
    }

    public function test_owner_reservation_list_expires_stale_hold_on_read(): void
    {
        $owner = $this->makeOwner();
        $type = $this->makeRoomType();
        $room = $this->makeRoom('304', $type);
        $room->update(['status' => Room::STATUS_RESERVED]);
        $reservation = $this->makePendingReservation($room, now()->subMinute());

        Sanctum::actingAs($owner, ['owner']);

        $this->getJson('/api/v1/owner/reservations')->assertOk();

        $this->assertDatabaseHas('reservations', [
            'id' => $reservation->id,
            'status' => Reservation::STATUS_EXPIRED,
        ]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    public function test_tenant_dashboard_returns_prices_and_marks_overdue_on_read(): void
    {
        $tenant = $this->makeTenant();
        $type = $this->makeRoomType('AC', [1 => 1_500_000, 6 => 8_400_000, 12 => 16_200_000]);
        $room = $this->makeRoom('305', $type);
        $room->update(['status' => Room::STATUS_OCCUPIED]);
        $occupancy = $this->makeOccupancy($tenant, $room, now()->subMonth()->toDateString());

        $invoice = $this->makeInvoice($occupancy, now()->subDays(10), status: Invoice::STATUS_UNPAID);

        Sanctum::actingAs($tenant, ['tenant']);

        $response = $this->getJson('/api/v1/tenant/dashboard')
            ->assertOk()
            ->assertJsonPath('data.prices.0.period_months', 1)
            ->assertJsonPath('data.prices.0.price', 1_500_000)
            ->assertJsonPath('data.open_complaints_count', 0);

        $this->assertSame(Invoice::STATUS_OVERDUE, $invoice->fresh()->status);
        $response->assertJsonPath('data.active_invoice.status', Invoice::STATUS_OVERDUE);
        $this->assertNotNull($response->json('data.occupancy.current_period_end'));
    }

    public function test_payment_verification_creates_notification_with_context(): void
    {
        $owner = $this->makeOwner();
        $tenant = $this->makeTenant();
        $type = $this->makeRoomType();
        $room = $this->makeRoom('308', $type);
        $room->update(['status' => Room::STATUS_OCCUPIED]);
        $occupancy = $this->makeOccupancy($tenant, $room, now()->subMonth()->toDateString());
        $invoice = $this->makeInvoice($occupancy, now()->subDay(), status: Invoice::STATUS_UNPAID);

        // Bukti transfer lama yang masih menunggu verifikasi.
        $invoice->update(['status' => Invoice::STATUS_PENDING]);
        $payment = Payment::create([
            'invoice_id' => $invoice->id,
            'method' => 'transfer',
            'amount' => 900_000,
            'paid_at' => now()->toDateString(),
            'proof_path' => 'payments/bukti-lama.jpg',
            'status' => Payment::STATUS_PENDING,
        ]);

        Sanctum::actingAs($owner, ['owner']);

        $this->postJson("/api/v1/owner/payments/{$payment->id}/verify", [
            'decision' => 'accept',
        ])->assertOk();

        $verified = AppNotification::query()
            ->where('user_id', $tenant->id)
            ->where('type', 'payment_verified')
            ->first();

        $this->assertNotNull($verified);
        $this->assertSame($payment->id, $verified->data['payment_id']);
        $this->assertSame($invoice->id, $verified->data['invoice_id']);
    }

    public function test_gateway_payment_can_be_synced_after_snap_success(): void
    {
        $tenant = $this->makeTenant();
        $type = $this->makeRoomType();
        $room = $this->makeRoom('306', $type);
        $room->update(['status' => Room::STATUS_OCCUPIED]);
        $occupancy = $this->makeOccupancy($tenant, $room, now()->subMonth()->toDateString());
        $invoice = $this->makeInvoice($occupancy, now()->subDay(), status: Invoice::STATUS_PENDING);

        $payment = Payment::create([
            'invoice_id' => $invoice->id,
            'method' => Payment::METHOD_GATEWAY,
            'amount' => 900_000,
            'paid_at' => null,
            'status' => Payment::STATUS_PENDING,
            'gateway_reference' => 'INV'.$invoice->id.'-TEST',
        ]);

        Http::fake([
            'api.sandbox.midtrans.com/v2/*/status' => Http::response([
                'order_id' => $payment->gateway_reference,
                'gross_amount' => '900000.00',
                'transaction_status' => 'settlement',
                'fraud_status' => 'accept',
                'settlement_time' => now()->toDateTimeString(),
            ]),
        ]);

        Sanctum::actingAs($tenant, ['tenant']);

        $this->postJson("/api/v1/tenant/payments/{$payment->id}/sync")
            ->assertOk()
            ->assertJsonPath('data.payment.status', Payment::STATUS_APPROVED)
            ->assertJsonPath('data.invoice_status', Invoice::STATUS_PAID);

        $this->assertDatabaseHas('payments', [
            'id' => $payment->id,
            'status' => Payment::STATUS_APPROVED,
        ]);
    }

    private function makePendingReservation(Room $room, \DateTimeInterface $expiresAt): Reservation
    {
        return Reservation::create([
            'booking_code' => (string) Str::uuid(),
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => '081234567890',
            'period_months' => 1,
            'start_date' => now()->addDay()->toDateString(),
            'dp_amount' => Reservation::DP_AMOUNT,
            'gateway_reference' => 'RSV-'.Str::upper(Str::uuid()->toString()),
            'status' => Reservation::STATUS_PENDING_PAYMENT,
            'expires_at' => $expiresAt,
        ]);
    }

    private function makeInvoice(
        $occupancy,
        \DateTimeInterface $dueDate,
        string $status = Invoice::STATUS_UNPAID,
    ): Invoice {
        $due = Carbon::instance($dueDate)->startOfDay();
        $periodEnd = $due->copy()->addMonth()->subDay();

        return Invoice::create([
            'number' => 'INV-'.Str::upper(Str::random(8)),
            'occupancy_id' => $occupancy->id,
            'period_start' => $due->toDateString(),
            'period_end' => $periodEnd->toDateString(),
            'period_months' => 1,
            'amount' => 900_000,
            'due_date' => $due->toDateString(),
            'status' => $status,
        ]);
    }
}
