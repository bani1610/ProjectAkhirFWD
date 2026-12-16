<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;

class AuthController extends Controller
{
    /**
     * Login menggunakan nomor telepon dan password.
     */
    public function login(Request $request)
    {
        $validated = $request->validate([
            'phone' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('phone', $validated['phone'])->first();

        // Periksa apakah akun ditemukan.
        if (!$user) {
            return ApiResponse::error(
                'Nomor telepon atau password salah.',
                401,
                'INVALID_CREDENTIALS'
            );
        }


        // Periksa apakah akun sedang terkunci.
        if ($user->locked_until && $user->locked_until->isFuture()) {
            $until = $user->locked_until->format('d/m/Y H:i');

            return ApiResponse::error(
                "Akun terkunci sementara sampai {$until}. Silakan coba lagi setelah waktu tersebut.",
                423,
                'ACCOUNT_LOCKED',
                meta: [
                    'locked_until' => $user->locked_until->toDateTimeString(),
                ]
            );
        }

        // Jika masa penguncian sudah berakhir, reset hitungan.
        if ($user->locked_until && $user->locked_until->isPast()) {
            $user->failed_login_attempts = 0;
            $user->locked_until = null;
            $user->save();
        }

        // Periksa password.
        if (!Hash::check($validated['password'], $user->password)) {
            $user->failed_login_attempts++;

            // Kunci akun setelah 5 kali gagal.
            if ($user->failed_login_attempts >= 5) {
                $user->locked_until = now()->addMinutes(15);
            }

            $user->save();

            if ($user->locked_until) {
                $until = $user->locked_until->format('d/m/Y H:i');

                return ApiResponse::error(
                    "Akun terkunci sementara sampai {$until} karena terlalu banyak percobaan login.",
                    423,
                    'ACCOUNT_LOCKED',
                    meta: [
                        'locked_until' => $user->locked_until->toDateTimeString(),
                    ]
                );
            }

            return ApiResponse::error(
                'Nomor telepon atau password salah.',
                401,
                'INVALID_CREDENTIALS',
            );
        }

        // Periksa status akun.
        if (!$user->is_active) {
            return ApiResponse::error(
                'Akun Anda sudah dinonaktifkan.',
                403,
                'ACCOUNT_INACTIVE'
            );
        }

        // Reset percobaan gagal setelah login berhasil.
        $user->failed_login_attempts = 0;
        $user->locked_until = null;
        $user->save();

        // Buat token Sanctum.
        $token = $user->createToken('auth-token')->plainTextToken;

        return ApiResponse::success([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'phone' => $user->phone,
                'role' => $user->role,
                'must_change_password' => $user->must_change_password,
                'profile_complete' => $user->profileComplete(),
            ],
            'token' => $token,
            'token_type' => 'Bearer',
        ], 'Login berhasil.');
    }

    /**
     * Data pengguna yang sedang login.
     */
    public function me(Request $request)
    {
        $user = $request->user();

        return ApiResponse::success([
            'id' => $user->id,
            'name' => $user->name,
            'phone' => $user->phone,
            'role' => $user->role,
            'is_active' => $user->is_active,
            'must_change_password' => $user->must_change_password,
            'profile_complete' => $user->profileComplete(),
            'consented_at' => $user->consented_at,
        ], 'Data pengguna berhasil diambil.');
    }

    /**
     * Logout dan mencabut token yang sedang digunakan.
     */
    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return ApiResponse::success(
            null,
            'Logout berhasil.'
        );
    }

    /**
     * Mengganti password pengguna.
     */
    public function changePassword(Request $request)
    {
        $user = $request->user();

        $rules = [
            'current_password' => ['required', 'string'],
            'new_password' => [
                'required',
                'string',
                'confirmed',
                Password::min(8),
            ],
        ];

        // Persetujuan wajib hanya jika pengguna belum pernah menyetujuinya.
        if ($user->consented_at === null) {
            $rules['consent'] = ['accepted'];
        }

        $validated = $request->validate($rules);

        // Periksa password lama.
        if (!Hash::check($validated['current_password'], $user->password)) {
            return ApiResponse::error(
                'Password lama yang Anda masukkan salah.',
                422,
                'INVALID_CURRENT_PASSWORD'
            );
        }

        // Simpan password baru dan catat persetujuan pertama kali.
        $user->password = Hash::make($validated['new_password']);
        $user->must_change_password = false;
        $user->consented_at ??= now();
        $user->save();

        $user->tokens()
            ->where('id', '!=', $user->currentAccessToken()->id)
            ->delete();

        return ApiResponse::success(
            [
                'must_change_password' => $user->must_change_password,
            ],
            'Password berhasil diperbarui.'
        );
    }
}
