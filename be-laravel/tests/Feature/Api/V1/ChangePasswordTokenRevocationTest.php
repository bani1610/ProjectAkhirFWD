<?php

namespace Tests\Feature\Api\V1;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class ChangePasswordTokenRevocationTest extends TestCase
{
    use RefreshDatabase;

    public function test_ganti_password_mencabut_token_perangkat_lain(): void
    {
        $user = User::create([
            'role' => User::ROLE_TENANT,
            'name' => 'Tenant Test',
            'phone' => '081200000099',
            'password' => Hash::make('password-lama'),
            'is_active' => true,
            'must_change_password' => true,
            'consented_at' => null,
        ]);

        $currentToken = $user->createToken('current-device', ['tenant']);
        $otherToken = $user->createToken('other-device', ['tenant']);

        $this->withToken($currentToken->plainTextToken)
            ->postJson('/api/v1/auth/change-password', [
                'current_password' => 'password-lama',
                'new_password' => 'password-baru',
                'new_password_confirmation' => 'password-baru',
                'consent' => true,
            ])
            ->assertOk();

        $this->assertDatabaseHas('personal_access_tokens', [
            'id' => $currentToken->accessToken->id,
        ]);

        $this->assertDatabaseMissing('personal_access_tokens', [
            'id' => $otherToken->accessToken->id,
        ]);
    }
}
