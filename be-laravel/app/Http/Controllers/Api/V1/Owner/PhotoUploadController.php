<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Room;
use App\Models\RoomFacility;
use App\Models\User;
use App\Services\ImageStorageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Unggah foto oleh pemilik (F-TEN-01 foto diri, F-ROOM-04 foto kondisi awal).
 *
 * Berkas dikompres di backend, disimpan pada penyimpanan privat dengan nama
 * acak, dan hanya dapat diakses lewat URL bertanda tangan.
 */
class PhotoUploadController extends Controller
{
    public function __construct(private readonly ImageStorageService $storage) {}

    /** POST /owner/tenants/{tenant}/photo */
    public function tenantPhoto(Request $request, User $tenant): JsonResponse
    {
        if (! $tenant->isTenant()) {
            return ApiResponse::error('Data tenant tidak ditemukan.', 404, 'TENANT_NOT_FOUND');
        }

        $request->validate([
            'photo' => [
                'required',
                'file',
                'max:'.(int) config('kostkuy.upload.max_kilobytes'),
                'mimes:'.implode(',', config('kostkuy.upload.image_mimes')),
            ],
        ]);

        // Berkas lama dihapus agar penyimpanan tidak menumpuk.
        $this->storage->delete($tenant->photo_path);

        $path = $this->storage->storeImage($request->file('photo'), 'tenants');
        $tenant->update(['photo_path' => $path]);

        return ApiResponse::success([
            'tenant_id' => $tenant->id,
            'photo_url' => $this->storage->signedUrl('tenant-photo', $tenant->id),
        ], 'Foto penyewa berhasil diunggah.');
    }

    /** POST /owner/rooms/{room}/facilities/{roomFacility}/photo */
    public function roomFacilityPhoto(
        Request $request,
        Room $room,
        RoomFacility $roomFacility,
    ): JsonResponse {
        if ($roomFacility->room_id !== $room->id) {
            return ApiResponse::error(
                'Pencatatan fasilitas tidak ditemukan pada kamar ini.',
                404,
                'ROOM_FACILITY_NOT_FOUND',
            );
        }

        $request->validate([
            'photo' => [
                'required',
                'file',
                'max:'.(int) config('kostkuy.upload.max_kilobytes'),
                'mimes:'.implode(',', config('kostkuy.upload.image_mimes')),
            ],
        ]);

        $this->storage->delete($roomFacility->photo_path);

        $path = $this->storage->storeImage($request->file('photo'), 'room-facilities');

        $roomFacility->update([
            'photo_path' => $path,
            // Tanggal pencatatan kondisi awal mengikuti waktu unggah bila belum diisi.
            'recorded_at' => $roomFacility->recorded_at ?? now(),
        ]);

        return ApiResponse::success([
            'room_facility_id' => $roomFacility->id,
            'condition_status' => $roomFacility->condition_status,
            'recorded_at' => $roomFacility->recorded_at?->toIso8601String(),
            'photo_url' => $this->storage->signedUrl('room-facility-photo', $roomFacility->id),
        ], 'Foto kondisi fasilitas berhasil diunggah.');
    }
}
