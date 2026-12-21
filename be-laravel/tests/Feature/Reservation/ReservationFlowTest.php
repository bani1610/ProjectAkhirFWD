<?php

namespace Tests\Feature\Reservation;

use App\Models\Reservation;
use App\Models\Room;
use App\Services\InvoiceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBillingData;
use Tests\TestCase;

class ReservationFlowTest extends TestCase
{
    use BuildsBillingData;
    use RefreshDatabase;

    private const SECRET = 'reservation-signature-secret';

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('midtrans.enabled', true);
        config()->set('midtrans.is_production', false);
        config()->set('midtrans.server_key', 'SB-Mid-server-test');
        config()->set('midtrans.client_key', 'SB-Mid-client-test');
        config()->set('midtrans.signature_key', self::SECRET);
    }

    public function test_public_can_reserve_vacant_room_with_fixed_dp_and_lock_room(): void
    {
        $type = $this->makeRoomType();
        $room = $this->makeRoom('201', $type);
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response([
                'token' => 'reservation-snap-token',
                'redirect_url' => 'https://app.sandbox.midtrans.com/snap/redirect',
            ], 201),
        ]);

        $this->postJson('/api/v1/reservations', [
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => '081234567890',
            'guest_email' => 'ayu@example.test',
            'period_months' => 6,
            'start_date' => now()->addDays(3)->toDateString(),
        ])
            ->assertOk()
            ->assertJsonPath('data.dp_amount', Reservation::DP_AMOUNT)
            ->assertJsonPath('data.token', 'reservation-snap-token');

        Http::assertSent(fn ($request) => ($request['customer_details']['email'] ?? null) === 'ayu@example.test');

        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_RESERVED]);
        $this->assertDatabaseHas('reservations', [
            'room_id' => $room->id,
            'guest_phone' => '081234567890',
            'guest_email' => 'ayu@example.test',
            'status' => Reservation::STATUS_PENDING_PAYMENT,
            'dp_amount' => Reservation::DP_AMOUNT,
        ]);
    }

    public function test_kamar_hanya_ditahan_selama_masa_tahan_reservasi(): void
    {
        $this->fakeSnap();
        $room = $this->makeRoom('203', $this->makeRoomType());

        $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567892'))->assertOk();

        $reservation = Reservation::where('room_id', $room->id)->firstOrFail();
        $this->assertEqualsWithDelta(
            now()->addMinutes(config('midtrans.reservation_hold_minutes'))->timestamp,
            $reservation->expires_at->timestamp,
            5,
        );
        $this->assertSame(30, config('midtrans.reservation_hold_minutes'));
        Http::assertSent(fn ($request) => $request['expiry']['duration'] === 30);
    }

    public function test_satu_nomor_hp_tidak_bisa_menahan_dua_kamar_sekaligus(): void
    {
        $this->fakeSnap();
        $type = $this->makeRoomType();
        $first = $this->makeRoom('204', $type);
        $second = $this->makeRoom('205', $type);

        $this->postJson('/api/v1/reservations', $this->reservationPayload($first, '081234567893'))->assertOk();

        $this->postJson('/api/v1/reservations', $this->reservationPayload($second, '081234567893'))
            ->assertStatus(409)
            ->assertJsonPath('code', 'RESERVATION_ALREADY_PENDING');
        $this->assertDatabaseHas('rooms', ['id' => $second->id, 'status' => Room::STATUS_VACANT]);
    }

    public function test_nomor_hp_yang_sudah_terdaftar_ditolak_sebelum_bayar_dp(): void
    {
        $this->fakeSnap();
        $room = $this->makeRoom('206', $this->makeRoomType());
        \App\Models\User::factory()->create(['phone' => '081234567800']);

        $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567800'))
            ->assertStatus(409)
            ->assertJsonPath('code', 'PHONE_ALREADY_REGISTERED');
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    private function paidReservation(Room $room, string $name, string $phone): Reservation
    {
        $room->update(['status' => Room::STATUS_RESERVED]);

        return Reservation::create([
            'booking_code' => (string) \Illuminate\Support\Str::uuid(),
            'room_id' => $room->id,
            'guest_name' => $name,
            'guest_phone' => $phone,
            'period_months' => 1,
            'start_date' => now()->toDateString(),
            'dp_amount' => Reservation::DP_AMOUNT,
            'gateway_reference' => 'RSV-'.\Illuminate\Support\Str::upper(\Illuminate\Support\Str::uuid()),
            'status' => Reservation::STATUS_PAID,
            'expires_at' => now()->addDay(),
            'paid_at' => now(),
        ]);
    }

    public function test_mantan_penyewa_dengan_nama_sama_boleh_reservasi_dan_akunnya_dipakai_ulang(): void
    {
        $this->fakeSnap();
        $former = \App\Models\User::factory()->create(['role' => 'tenant', 'name' => 'Budi', 'phone' => '081234567810', 'is_active' => true]);
        $room = $this->makeRoom('207', $this->makeRoomType());

        $this->postJson('/api/v1/reservations', array_merge($this->reservationPayload($room, '081234567810'), ['guest_name' => ' budi ']))->assertOk();
        $reservation = Reservation::firstOrFail();
        $reservation->update(['status' => Reservation::STATUS_PAID]);

        Sanctum::actingAs($this->makeOwner(), ['owner']);
        $this->postJson('/api/v1/owner/occupancies', [
            'reservation_id' => $reservation->id,
            'room_id' => $room->id,
            'start_date' => now()->toDateString(),
            'next_period_months' => 1,
        ])->assertCreated()->assertJsonPath('data.user_id', $former->id);
        $this->assertSame(1, \App\Models\User::where('phone', '081234567810')->count());
    }

    public function test_cek_nomor_langsung_memberi_tahu_nomor_yang_sudah_terdaftar(): void
    {
        \App\Models\User::factory()->create(['role' => 'tenant', 'name' => 'Budi', 'phone' => '081234567830']);

        $this->getJson('/api/v1/reservations/check-phone?phone=081234567830&name=Orang')->assertOk()->assertJsonPath('data.available', false);
        $this->getJson('/api/v1/reservations/check-phone?phone=081234567831&name=Orang')->assertOk()->assertJsonPath('data.available', true);
    }

    public function test_tamu_bisa_melepas_reservasi_belum_bayar_untuk_mengubah_data(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response(['token' => 't', 'redirect_url' => 'https://x.test'], 201),
            '*/status' => Http::response(['status_code' => '404'], 404),
        ]);
        $room = $this->makeRoom('210', $this->makeRoomType());
        $code = $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567840'))->json('data.booking_code');

        $this->postJson("/api/v1/reservations/{$code}/release")->assertOk();

        $this->assertDatabaseHas('reservations', ['booking_code' => $code, 'status' => Reservation::STATUS_CANCELLED]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
        $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567841'))->assertOk();
    }

    public function test_release_berhasil_saat_midtrans_membalas_http_200_dengan_status_code_404_di_badan(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response(['token' => 't', 'redirect_url' => 'https://x.test'], 201),
            '*/status' => Http::response(['status_code' => '404', 'status_message' => "Transaction doesn't exist."], 200),
        ]);
        $room = $this->makeRoom('211', $this->makeRoomType());
        $code = $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567842'))->json('data.booking_code');

        $this->postJson("/api/v1/reservations/{$code}/release")->assertOk();

        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    public function test_release_berhasil_bila_kartu_ditolak_bank_dan_reservasi_sudah_berakhir(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response(['token' => 't', 'redirect_url' => 'https://x.test'], 201),
            '*/status' => Http::response(['status_code' => '202', 'transaction_status' => 'deny', 'gross_amount' => '500000.00'], 200),
        ]);
        $room = $this->makeRoom('213', $this->makeRoomType());
        $code = $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567844'))->json('data.booking_code');

        $this->postJson("/api/v1/reservations/{$code}/release")->assertOk();

        $this->assertDatabaseHas('reservations', ['booking_code' => $code, 'status' => Reservation::STATUS_EXPIRED]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    public function test_release_ditolak_bila_midtrans_sudah_punya_transaksi(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response(['token' => 't', 'redirect_url' => 'https://x.test'], 201),
            '*/status' => Http::response(['status_code' => '201', 'transaction_status' => 'pending', 'gross_amount' => '500000.00'], 200),
        ]);
        $room = $this->makeRoom('212', $this->makeRoomType());
        $code = $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567843'))->json('data.booking_code');

        $this->postJson("/api/v1/reservations/{$code}/release")->assertStatus(409)->assertJsonPath('code', 'RESERVATION_NOT_RELEASABLE');

        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_RESERVED]);
    }

    public function test_nomor_terdaftar_dengan_nama_berbeda_tetap_ditolak(): void
    {
        $this->fakeSnap();
        \App\Models\User::factory()->create(['role' => 'tenant', 'name' => 'Budi', 'phone' => '081234567811', 'is_active' => true]);
        $room = $this->makeRoom('208', $this->makeRoomType());

        $this->postJson('/api/v1/reservations', array_merge($this->reservationPayload($room, '081234567811'), ['guest_name' => 'Orang Lain']))
            ->assertStatus(409)
            ->assertJsonPath('code', 'PHONE_ALREADY_REGISTERED');
    }

    public function test_owner_bisa_mengoreksi_nomor_reservasi_yang_bentrok(): void
    {
        $room = $this->makeRoom('209', $this->makeRoomType());
        \App\Models\User::factory()->create(['role' => 'tenant', 'name' => 'Orang Lain', 'phone' => '081234567820']);
        $reservation = $this->paidReservation($room, 'Citra', '081234567820');

        Sanctum::actingAs($this->makeOwner(), ['owner']);
        $this->postJson('/api/v1/owner/occupancies', [
            'reservation_id' => $reservation->id,
            'name' => 'Citra',
            'phone' => '081234567821',
            'room_id' => $room->id,
            'start_date' => now()->toDateString(),
            'next_period_months' => 1,
        ])->assertCreated();

        $this->assertDatabaseHas('users', ['name' => 'Citra', 'phone' => '081234567821']);
        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'guest_phone' => '081234567821', 'status' => Reservation::STATUS_PLACED]);
    }

    public function test_reservasi_dari_satu_ip_dibatasi(): void
    {
        $this->fakeSnap();
        $type = $this->makeRoomType();

        foreach (range(1, 3) as $i) {
            $room = $this->makeRoom('30'.$i, $type);
            $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '08123456780'.$i))->assertOk();
        }

        $room = $this->makeRoom('304', $type);
        $this->postJson('/api/v1/reservations', $this->reservationPayload($room, '081234567809'))->assertStatus(429);
    }

    private function fakeSnap(): void
    {
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response([
                'token' => 'reservation-snap-token',
                'redirect_url' => 'https://app.sandbox.midtrans.com/snap/redirect',
            ], 201),
        ]);
    }

    private function reservationPayload(Room $room, string $phone): array
    {
        return [
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => $phone,
            'guest_email' => 'ayu@example.test',
            'period_months' => 1,
            'start_date' => now()->addDays(3)->toDateString(),
        ];
    }

    public function test_email_wajib_dan_harus_valid_saat_reservasi(): void
    {
        $room = $this->makeRoom('202', $this->makeRoomType());
        Http::fake();

        $payload = $this->reservationPayload($room, '081234567850');
        unset($payload['guest_email']);
        $this->postJson('/api/v1/reservations', $payload)->assertStatus(422)->assertJsonValidationErrors('guest_email');
        $this->postJson('/api/v1/reservations', array_merge($payload, ['guest_email' => 'bukan-email']))->assertStatus(422)->assertJsonValidationErrors('guest_email');

        $this->assertDatabaseCount('reservations', 0);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
        Http::assertNothingSent();
    }

    public function test_gateway_failure_releases_room_and_expires_reservation(): void
    {
        $type = $this->makeRoomType();
        $room = $this->makeRoom('202', $type);
        Http::fake([
            'app.sandbox.midtrans.com/snap/v1/transactions' => Http::response(['message' => 'unavailable'], 500),
        ]);

        $this->postJson('/api/v1/reservations', [
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => '081234567891',
            'guest_email' => 'ayu@example.test',
            'period_months' => 1,
            'start_date' => now()->addDays(3)->toDateString(),
        ])->assertStatus(409);

        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
        $this->assertDatabaseHas('reservations', [
            'room_id' => $room->id,
            'status' => Reservation::STATUS_EXPIRED,
        ]);
    }

    public function test_owner_placement_applies_dp_as_rent_credit_to_first_invoice(): void
    {
        $owner = $this->makeOwner();
        $type = $this->makeRoomType();
        $room = $this->makeRoom('203', $type);
        $room->update(['status' => Room::STATUS_RESERVED]);
        $reservation = Reservation::create([
            'booking_code' => (string) \Illuminate\Support\Str::uuid(),
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => '081234567892',
            'period_months' => 1,
            'start_date' => now()->toDateString(),
            'dp_amount' => Reservation::DP_AMOUNT,
            'gateway_reference' => 'RSV-'.\Illuminate\Support\Str::upper(\Illuminate\Support\Str::uuid()),
            'status' => Reservation::STATUS_PAID,
            'expires_at' => now()->addDay(),
            'paid_at' => now(),
        ]);

        Sanctum::actingAs($owner, ['owner']);
        $response = $this->postJson('/api/v1/owner/occupancies', [
            'reservation_id' => $reservation->id,
            'name' => 'Ayu',
            'phone' => '081234567892',
            'occupation' => 'Mahasiswa',
            'emergency_name' => 'Ibu Ayu',
            'emergency_relation' => 'Ibu',
            'emergency_phone' => '081234567893',
            'room_id' => $room->id,
            'start_date' => now()->toDateString(),
            'next_period_months' => 1,
        ])->assertCreated();

        $occupancyId = $response->json('data.id');
        $this->assertDatabaseHas('reservations', [
            'id' => $reservation->id,
            'status' => Reservation::STATUS_PLACED,
            'occupancy_id' => $occupancyId,
        ]);
        $this->assertDatabaseHas('payments', [
            'method' => 'rent_credit',
            'amount' => Reservation::DP_AMOUNT,
            'status' => 'approved',
        ]);
        $this->assertDatabaseHas('invoices', [
            'occupancy_id' => $occupancyId,
            'amount' => 900000,
            'status' => 'unpaid',
        ]);
        $this->assertDatabaseHas('occupancies', [
            'id' => $occupancyId,
            'rent_credit_balance' => 0,
            'deposit_amount' => 0,
        ]);
    }

    public function test_failed_dp_webhook_releases_room(): void
    {
        $type = $this->makeRoomType();
        $room = $this->makeRoom('204', $type);
        $room->update(['status' => Room::STATUS_RESERVED]);
        $reservation = Reservation::create([
            'booking_code' => (string) \Illuminate\Support\Str::uuid(),
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => '081234567894',
            'period_months' => 1,
            'start_date' => now()->toDateString(),
            'dp_amount' => Reservation::DP_AMOUNT,
            'gateway_reference' => 'RSV-'.\Illuminate\Support\Str::upper(\Illuminate\Support\Str::uuid()),
            'status' => Reservation::STATUS_PENDING_PAYMENT,
            'expires_at' => now()->addDay(),
        ]);
        $grossAmount = number_format(Reservation::DP_AMOUNT, 2, '.', '');

        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $reservation->gateway_reference,
            'status_code' => '202',
            'gross_amount' => $grossAmount,
            'signature_key' => hash('sha512', $reservation->gateway_reference.'202'.$grossAmount.self::SECRET),
            'transaction_status' => 'expire',
        ])->assertOk();

        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => Reservation::STATUS_EXPIRED]);
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'status' => Room::STATUS_VACANT]);
    }

    /** @return array{0: Reservation, 1: string} */
    private function reservasiDenganStatus(string $status, string $phone): array
    {
        $room = $this->makeRoom('3'.substr($phone, -2), $this->makeRoomType('Replay'.$phone));
        $reservation = Reservation::create([
            'booking_code' => (string) \Illuminate\Support\Str::uuid(),
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => $phone,
            'period_months' => 1,
            'start_date' => now()->toDateString(),
            'dp_amount' => Reservation::DP_AMOUNT,
            'gateway_reference' => 'RSV-'.\Illuminate\Support\Str::upper(\Illuminate\Support\Str::uuid()),
            'status' => $status,
            'expires_at' => now()->addDay(),
            'paid_at' => now()->subHour(),
        ]);

        return [$reservation, number_format(Reservation::DP_AMOUNT, 2, '.', '')];
    }

    private function sendSettlement(Reservation $reservation, string $grossAmount): void
    {
        $this->postJson('/api/v1/webhooks/midtrans', [
            'order_id' => $reservation->gateway_reference,
            'status_code' => '200',
            'gross_amount' => $grossAmount,
            'signature_key' => hash('sha512', $reservation->gateway_reference.'200'.$grossAmount.self::SECRET),
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
        ])->assertOk();
    }

    public function test_settlement_diulang_tidak_menghidupkan_reservasi_yang_dibatalkan_setelah_dibayar(): void
    {
        [$reservation, $gross] = $this->reservasiDenganStatus(Reservation::STATUS_CANCELLED, '081234567801');

        $this->sendSettlement($reservation, $gross);

        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => Reservation::STATUS_CANCELLED]);
    }

    public function test_settlement_diulang_tidak_mengubah_reservasi_yang_sudah_ditempatkan(): void
    {
        [$reservation, $gross] = $this->reservasiDenganStatus(Reservation::STATUS_PLACED, '081234567802');

        $this->sendSettlement($reservation, $gross);

        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => Reservation::STATUS_PLACED]);
    }

    public function test_pemilik_menutup_konflik_pembayaran_tanpa_menyentuh_kamar(): void
    {
        $owner = $this->makeOwner();
        [$reservation, $gross] = $this->reservasiDenganStatus(Reservation::STATUS_PAYMENT_CONFLICT, '081234567803');
        $reservation->room->update(['status' => Room::STATUS_OCCUPIED]);

        Sanctum::actingAs($owner, ['owner']);
        $this->postJson("/api/v1/owner/reservations/{$reservation->id}/resolve-conflict")->assertOk();

        $this->assertDatabaseHas('reservations', [
            'id' => $reservation->id,
            'status' => Reservation::STATUS_CANCELLED,
            'cancelled_by' => $owner->id,
        ]);
        $this->assertDatabaseHas('rooms', ['id' => $reservation->room_id, 'status' => Room::STATUS_OCCUPIED]);

        $this->sendSettlement($reservation, $gross);
        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => Reservation::STATUS_CANCELLED]);
    }

    public function test_hanya_reservasi_payment_conflict_yang_bisa_ditutup(): void
    {
        Sanctum::actingAs($this->makeOwner(), ['owner']);
        [$reservation] = $this->reservasiDenganStatus(Reservation::STATUS_PAID, '081234567804');

        $this->postJson("/api/v1/owner/reservations/{$reservation->id}/resolve-conflict")
            ->assertStatus(409)
            ->assertJsonPath('code', 'RESERVATION_NOT_IN_CONFLICT');

        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => Reservation::STATUS_PAID]);
    }

    public function test_penyewa_tidak_bisa_menutup_konflik_pembayaran(): void
    {
        Sanctum::actingAs($this->makeTenant('081311110009'), ['tenant']);
        [$reservation] = $this->reservasiDenganStatus(Reservation::STATUS_PAYMENT_CONFLICT, '081234567805');

        $this->postJson("/api/v1/owner/reservations/{$reservation->id}/resolve-conflict")->assertForbidden();

        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => Reservation::STATUS_PAYMENT_CONFLICT]);
    }

    public function test_dp_left_after_first_invoice_is_applied_to_the_next_invoice(): void
    {
        $owner = $this->makeOwner();
        $type = $this->makeRoomType('Basic', [1 => 300000, 6 => 1600000, 12 => 3000000]);
        $room = $this->makeRoom('205', $type);
        $room->update(['status' => Room::STATUS_RESERVED]);
        $reservation = Reservation::create([
            'booking_code' => (string) \Illuminate\Support\Str::uuid(),
            'room_id' => $room->id,
            'guest_name' => 'Ayu',
            'guest_phone' => '081234567895',
            'period_months' => 1,
            'start_date' => now()->toDateString(),
            'dp_amount' => Reservation::DP_AMOUNT,
            'gateway_reference' => 'RSV-'.\Illuminate\Support\Str::upper(\Illuminate\Support\Str::uuid()),
            'status' => Reservation::STATUS_PAID,
            'expires_at' => now()->addDay(),
            'paid_at' => now(),
        ]);

        Sanctum::actingAs($owner, ['owner']);
        $response = $this->postJson('/api/v1/owner/occupancies', [
            'reservation_id' => $reservation->id,
            'name' => 'Ayu',
            'phone' => '081234567895',
            'occupation' => 'Mahasiswa',
            'emergency_name' => 'Ibu Ayu',
            'emergency_relation' => 'Ibu',
            'emergency_phone' => '081234567896',
            'room_id' => $room->id,
            'start_date' => now()->toDateString(),
            'next_period_months' => 1,
        ])->assertCreated();
        $occupancy = \App\Models\Occupancy::findOrFail($response->json('data.id'));

        $firstInvoice = $occupancy->invoices()->firstOrFail();
        $this->assertSame('paid', $firstInvoice->fresh()->status);
        $this->assertSame(200000, $occupancy->fresh()->rent_credit_balance);

        $nextInvoice = app(InvoiceService::class)->issueNext($occupancy);

        $this->assertSame('unpaid', $nextInvoice->fresh()->status);
        $this->assertSame(0, $occupancy->fresh()->rent_credit_balance);
        $this->assertDatabaseHas('payments', [
            'invoice_id' => $nextInvoice->id,
            'method' => 'rent_credit',
            'amount' => 200000,
            'status' => 'approved',
        ]);
    }
}
