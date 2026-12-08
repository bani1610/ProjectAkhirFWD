<?php

namespace Tests\Feature\Api\V1;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LoginLockoutTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_menolak_kredensial_yang_tidak_lengkap(): void
    {
        $this->postJson('/api/v1/auth/login', [])
            ->assertUnprocessable()
            ->assertJsonPath('success', false)
            ->assertJsonPath('code', 'VALIDATION_ERROR')
            ->assertJsonValidationErrors(['phone', 'password']);
    }

    public function test_akun_terkunci_setelah_lima_kali_login_gagal(): void
    {
        $user = User::create([
            'role' => User::ROLE_TENANT,
            'name' => 'Tenant Lockout',
            'phone' => '081200000099',
            'password' => 'password-benar',
            'is_active' => true,
            'must_change_password' => false,
        ]);

        for ($attempt = 1; $attempt <= 4; $attempt++) {
            $this->postJson('/api/v1/auth/login', [
                'phone' => $user->phone,
                'password' => 'password-salah',
            ])
                ->assertStatus(401)
                ->assertJsonPath('code', 'INVALID_CREDENTIALS');
        }

        $this->postJson('/api/v1/auth/login', [
            'phone' => $user->phone,
            'password' => 'password-salah',
        ])
            ->assertStatus(423)
            ->assertJsonPath('code', 'ACCOUNT_LOCKED');

        $user->refresh();

        $this->assertSame(5, $user->failed_login_attempts);
        $this->assertNotNull($user->locked_until);
        $this->assertTrue($user->locked_until->isFuture());
    }
}
