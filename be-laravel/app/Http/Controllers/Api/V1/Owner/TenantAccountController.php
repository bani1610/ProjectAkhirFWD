<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\User;
use App\Services\ImageStorageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class TenantAccountController extends Controller
{
    /**
     * Daftar penyewa, bisa dicari nama/nomor HP dan difilter status akun.
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'q' => ['sometimes', 'string', 'max:100'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $query = User::tenants()
            ->with(['tenantProfile', 'activeOccupancy.room:id,number,floor'])
            ->orderBy('name');

        if (isset($validated['q'])) {
            $query->where(fn ($q) => $q->where('name', 'like', '%'.$validated['q'].'%')
                ->orWhere('phone', 'like', '%'.$validated['q'].'%'));
        }

        if (isset($validated['is_active'])) {
            $query->where('is_active', $request->boolean('is_active'));
        }

        return ApiResponse::success($query->paginate(15), 'Daftar penyewa berhasil diambil.');
    }

    /**
     * Membuat akun penyewa tanpa penempatan (API Specification 5.2).
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate(User::NEW_TENANT_RULES);

        [$tenant, $password] = User::createTenant($validated);

        $data = $this->payload($tenant->load('tenantProfile'));

        // Password sementara hanya ditampilkan sekali bila dibuat oleh backend.
        if (! isset($validated['password'])) {
            $data['temporary_password'] = $password;
        }

        return ApiResponse::success($data, 'Akun penyewa berhasil dibuat.', 201);
    }

    public function show(User $tenant, ImageStorageService $storage): JsonResponse
    {
        if (! $tenant->isTenant()) {
            return ApiResponse::error('Data tenant tidak ditemukan.', 404, 'TENANT_NOT_FOUND');
        }

        $tenant->load(['tenantProfile', 'activeOccupancy.room:id,number,floor,room_type_id', 'activeOccupancy.room.roomType:id,name']);

        return ApiResponse::success($this->payload($tenant) + [
            'photo_url' => $tenant->photo_path ? $storage->signedUrl('tenant-photo', $tenant->id) : null,
            'active_occupancy' => $tenant->activeOccupancy,
        ], 'Detail penyewa berhasil diambil.');
    }

    /**
     * Pemilik mengubah nama, nomor HP, dan profil penyewa (PRD 4.3).
     */
    public function update(Request $request, User $tenant): JsonResponse
    {
        if (! $tenant->isTenant()) {
            return ApiResponse::error('Data tenant tidak ditemukan.', 404, 'TENANT_NOT_FOUND');
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:100'],
            'phone' => ['sometimes', 'required', 'string', 'max:20', 'regex:/^08[0-9]{8,13}$/', Rule::unique('users', 'phone')->ignore($tenant->id)],
            'occupation' => ['sometimes', 'required', 'string', 'max:100'],
            'emergency_name' => ['sometimes', 'required', 'string', 'max:100'],
            'emergency_relation' => ['sometimes', 'required', 'string', 'max:50'],
            'emergency_phone' => ['sometimes', 'required', 'string', 'max:20'],
        ]);

        $account = array_intersect_key($validated, array_flip(['name', 'phone']));
        $profile = array_diff_key($validated, $account);

        $tenant->update($account);

        if ($profile !== []) {
            $tenant->tenantProfile()->updateOrCreate(['user_id' => $tenant->id], $profile);
        }

        return ApiResponse::success($this->payload($tenant->load('tenantProfile')), 'Data penyewa berhasil diperbarui.');
    }

    /**
     * Riwayat hunian penyewa, termasuk pindah kamar dan hunian yang sudah selesai.
     */
    public function history(User $tenant): JsonResponse
    {
        if (! $tenant->isTenant()) {
            return ApiResponse::error('Data tenant tidak ditemukan.', 404, 'TENANT_NOT_FOUND');
        }

        $occupancies = $tenant->occupancies()
            ->with('room:id,number,floor')
            ->orderByDesc('start_date')
            ->get();

        return ApiResponse::success($occupancies, 'Riwayat hunian penyewa berhasil diambil.');
    }

    /**
     * Mengaktifkan atau menonaktifkan akun penyewa.
     */
    public function activation(Request $request, User $tenant): JsonResponse
    {
        if (! $tenant->isTenant()) {
            return ApiResponse::error('Data tenant tidak ditemukan.', 404, 'TENANT_NOT_FOUND');
        }

        $validated = $request->validate(['is_active' => ['required', 'boolean']]);

        $tenant->update(['is_active' => $validated['is_active']]);

        if (! $tenant->is_active) {
            $tenant->tokens()->delete();
        }

        return ApiResponse::success($this->payload($tenant), $tenant->is_active
            ? 'Akun tenant berhasil diaktifkan.'
            : 'Akun tenant berhasil dinonaktifkan.');
    }

    private function payload(User $tenant): array
    {
        $profile = $tenant->tenantProfile;

        return [
            'id' => $tenant->id,
            'name' => $tenant->name,
            'phone' => $tenant->phone,
            'role' => $tenant->role,
            'is_active' => $tenant->is_active,
            'must_change_password' => $tenant->must_change_password,
            'occupation' => $profile?->occupation,
            'emergency_name' => $profile?->emergency_name,
            'emergency_relation' => $profile?->emergency_relation,
            'emergency_phone' => $profile?->emergency_phone,
        ];
    }
    /**
     * Mereset password tenant menggunakan password sementara.
     */
    public function resetPassword(User $tenant)
    {
        // Pastikan akun yang dipilih merupakan tenant.
        if (!$tenant->isTenant()) {
            return ApiResponse::error(
                'Data tenant tidak ditemukan.',
                404,
                'TENANT_NOT_FOUND'
            );
        }

        // Buat password sementara secara acak.
        $temporaryPassword = Str::random(16);

        // Simpan password sementara dan wajibkan penggantian.
        $tenant->password = $temporaryPassword;
        $tenant->must_change_password = true;
        $tenant->failed_login_attempts = 0;
        $tenant->locked_until = null;
        $tenant->save();

        // Cabut seluruh token lama milik tenant.
        $tenant->tokens()->delete();

        return ApiResponse::success([
            'tenant' => [
                'id' => $tenant->id,
                'name' => $tenant->name,
                'phone' => $tenant->phone,
            ],
            'temporary_password' => $temporaryPassword,
            'must_change_password' => true,
        ], 'Password tenant berhasil direset.');
    }

    /**
     * Menonaktifkan akun tenant.
     */
    public function deactivate(User $tenant)
    {
        // Pastikan akun yang dipilih merupakan tenant.
        if (!$tenant->isTenant()) {
            return ApiResponse::error(
                'Data tenant tidak ditemukan.',
                404,
                'TENANT_NOT_FOUND'
            );
        }

        // Nonaktifkan akun tenant.
        $tenant->is_active = false;
        $tenant->save();

        // Cabut seluruh token milik tenant.
        $tenant->tokens()->delete();

        return ApiResponse::success([
            'tenant' => [
                'id' => $tenant->id,
                'name' => $tenant->name,
                'phone' => $tenant->phone,
                'is_active' => false,
            ],
        ], 'Akun tenant berhasil dinonaktifkan.');
    }
}
