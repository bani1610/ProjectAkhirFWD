<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Facility;
use App\Models\FacilityConditionHistory;
use App\Models\Room;
use App\Models\RoomFacility;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Riwayat kondisi fasilitas kamar dan fasilitas bersama (API Specification 4.3).
 */
class ConditionHistoryController extends Controller
{
    /** GET /owner/rooms/{room}/facilities/{facility}/condition-histories */
    public function roomIndex(Room $room, Facility $facility): JsonResponse
    {
        return ApiResponse::success(
            $this->histories($facility, $room->id),
            'Riwayat kondisi fasilitas kamar berhasil diambil.'
        );
    }

    /**
     * POST /owner/rooms/{room}/facilities/{facility}/condition-histories
     * Kondisi terkini pada room_facilities ikut diperbarui.
     */
    public function roomStore(Request $request, Room $room, Facility $facility): JsonResponse
    {
        $roomFacility = RoomFacility::where('room_id', $room->id)->where('facility_id', $facility->id)->first();

        if ($roomFacility === null) {
            return ApiResponse::error('Fasilitas ini belum tercatat pada kamar tersebut.', 404, 'ROOM_FACILITY_NOT_FOUND');
        }

        $validated = $this->validated($request);

        $history = DB::transaction(function () use ($request, $facility, $room, $roomFacility, $validated) {
            $roomFacility->update([
                'condition_status' => $validated['condition_status'],
                'note' => $validated['note'] ?? $roomFacility->note,
                'recorded_at' => now(),
            ]);

            return $this->record($request, $facility, $room->id, $validated);
        });

        return ApiResponse::success($history, 'Kondisi fasilitas kamar berhasil dicatat.', 201);
    }

    /** GET /owner/shared-facilities/{facility}/condition-histories */
    public function sharedIndex(Facility $facility): JsonResponse
    {
        if ($facility->scope !== Facility::SCOPE_SHARED) {
            return $this->notShared();
        }

        return ApiResponse::success($this->histories($facility, null), 'Riwayat kondisi fasilitas bersama berhasil diambil.');
    }

    /** POST /owner/shared-facilities/{facility}/condition-histories */
    public function sharedStore(Request $request, Facility $facility): JsonResponse
    {
        if ($facility->scope !== Facility::SCOPE_SHARED) {
            return $this->notShared();
        }

        $history = $this->record($request, $facility, null, $this->validated($request));

        return ApiResponse::success($history, 'Kondisi fasilitas bersama berhasil dicatat.', 201);
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'condition_status' => ['required', Rule::in(['good', 'fair', 'damaged'])],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
    }

    private function record(Request $request, Facility $facility, ?int $roomId, array $validated): FacilityConditionHistory
    {
        return FacilityConditionHistory::create($validated + [
            'facility_id' => $facility->id,
            'room_id' => $roomId,
            'recorded_by' => $request->user()->id,
            'recorded_at' => now(),
        ]);
    }

    private function histories(Facility $facility, ?int $roomId)
    {
        return FacilityConditionHistory::query()
            ->with('recorder:id,name')
            ->where('facility_id', $facility->id)
            ->where('room_id', $roomId)
            ->latest('recorded_at')
            ->latest('id')
            ->get();
    }

    private function notShared(): JsonResponse
    {
        return ApiResponse::error('Fasilitas ini bukan fasilitas bersama.', 422, 'FACILITY_NOT_SHARED');
    }
}
