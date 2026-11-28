<?php

namespace Tests\Feature\Api\V1;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ChangePasswordConsentTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::create([
            'role' => User::ROLE_TENANT,
            'name' => 'Tenant Test',
            'phone' => '081200000099',
            'password' => Hash::make('password-lama'),
            'is_active' => true,
            'must_change_password' => true,
            'consented_at' => null,
        ]);

        Sanctum::actingAs($this->user, ['tenant']);
    }

    public function test_persetujuan_wajib_jika_consent_belum_pernah_diberikan(): void
    {
        $this->postJson('/api/v1/auth/change-password', [
            'current_password' => 'password-lama',
            'new_password' => 'password-baru',
            'new_password_confirmation' => 'password-baru',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('consent');

        $this->assertNull($this->user->fresh()->consented_at);
        $this->assertTrue(Hash::check('password-lama', $this->user->fresh()->password));
    }

    public function test_persetujuan_disimpan_saat_password_berhasil_diubah(): void
    {
        $this->postJson('/api/v1/auth/change-password', [
            'current_password' => 'password-lama',
            'new_password' => 'password-baru',
            'new_password_confirmation' => 'password-baru',
            'consent' => true,
        ])
            ->assertOk()
            ->assertJsonPath('data.must_change_password', false);

        $this->assertNotNull($this->user->fresh()->consented_at);
        $this->assertTrue(Hash::check('password-baru', $this->user->fresh()->password));
    }

    public function test_timestamp_persetujuan_yang_sudah_ada_tidak_berubah(): void
    {
        $consentedAt = now()->subDays(2)->startOfSecond();
        $this->user->consented_at = $consentedAt;
        $this->user->save();

        $this->postJson('/api/v1/auth/change-password', [
            'current_password' => 'password-lama',
            'new_password' => 'password-baru',
            'new_password_confirmation' => 'password-baru',
        ])
            ->assertOk();

        $this->assertTrue(
            $this->user->fresh()->consented_at->equalTo($consentedAt)
        );
    }
}
