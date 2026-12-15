<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Setting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Informasi kost dan rekening pembayaran (API Specification 4.2).
 * Peraturan kost diatur terpisah lewat /owner/house-rules.
 */
class SettingController extends Controller
{
    private const KEYS = ['kost_name', 'kost_address', 'kost_whatsapp', 'bank_name', 'bank_account_number', 'bank_account_name'];

    public function show(): JsonResponse
    {
        return ApiResponse::success($this->values(), 'Pengaturan kost berhasil diambil.');
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'kost_name' => ['sometimes', 'required', 'string', 'max:100'],
            'kost_address' => ['sometimes', 'nullable', 'string', 'max:255'],
            // Nomor WhatsApp kost yang dipakai tombol "Chat WhatsApp" di halaman publik.
            'kost_whatsapp' => ['sometimes', 'nullable', 'string', 'regex:/^08[0-9]{8,13}$/'],
            'bank_name' => ['sometimes', 'nullable', 'string', 'max:50'],
            'bank_account_number' => ['sometimes', 'nullable', 'string', 'max:30', 'regex:/^[0-9 -]*$/'],
            'bank_account_name' => ['sometimes', 'nullable', 'string', 'max:100'],
        ]);

        foreach ($validated as $key => $value) {
            Setting::put($key, $value);
        }

        return ApiResponse::success($this->values(), 'Pengaturan kost berhasil diperbarui.');
    }

    private function values(): array
    {
        $stored = Setting::whereIn('setting_key', self::KEYS)->pluck('setting_value', 'setting_key');

        return collect(self::KEYS)->mapWithKeys(fn ($key) => [$key => $stored[$key] ?? null])->all();
    }
}
