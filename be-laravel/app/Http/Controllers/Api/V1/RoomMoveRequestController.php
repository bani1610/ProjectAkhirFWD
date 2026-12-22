<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomMoveRequest;
use App\Services\InvoiceService;
use App\Services\Notifier;
use App\Services\RoomMoveService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Pengajuan pindah kamar: penyewa mengajukan, pemilik menyetujui atau menolak.
 * Persetujuan menjalankan RoomMoveService, jadi aturan tagihannya sama dengan
 * pindah langsung oleh pemilik (tarif kamar baru berlaku mulai periode berikutnya).
 */
class RoomMoveRequestController extends Controller
{
    public function __construct(
        private readonly Notifier $notifier,
        private readonly InvoiceService $invoices,
    ) {}

    /** GET /tenant/room-move-requests: riwayat pengajuan dan kamar yang bisa dituju. */
    public function tenantIndex(Request $request): JsonResponse
    {
        $user = $request->user();
        $occupancy = $user->activeOccupancy()->first();

        $requests = RoomMoveRequest::query()
            ->where('user_id', $user->id)
            ->with('targetRoom:id,number,floor')
            ->latest('id')
            ->get();

        $vacantRooms = $occupancy
            ? Room::query()
                ->where('status', Room::STATUS_VACANT)
                ->with(['roomType:id,name', 'roomType.prices:id,room_type_id,period_months,price'])
                ->orderBy('floor')
                ->orderBy('number')
                ->get(['id', 'number', 'floor', 'room_type_id'])
                ->map(fn (Room $room) => [
                    'id' => $room->id,
                    'number' => $room->number,
                    'floor' => $room->floor,
                    'type_name' => $room->roomType?->name,
                    'prices' => $room->roomType?->prices
                        ->sortBy('period_months')
                        ->map(fn ($price) => ['period_months' => (int) $price->period_months, 'price' => (int) $price->price])
                        ->values() ?? [],
                ])
            : [];

        return ApiResponse::success([
            'requests' => $requests,
            'vacant_rooms' => $vacantRooms,
        ], 'Pengajuan pindah kamar berhasil diambil.');
    }

    /** POST /tenant/room-move-requests */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'target_room_id' => ['required', 'integer', 'exists:rooms,id'],
            'move_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today'],
            'reason' => ['required', 'string', 'max:500'],
        ]);

        $user = $request->user();

        $moveRequest = DB::transaction(function () use ($user, $validated) {
            // Kunci hunian agar dua pengajuan bersamaan tidak sama-sama lolos cek "sudah ada yang menunggu".
            $occupancy = Occupancy::query()
                ->where('user_id', $user->id)
                ->where('status', Occupancy::STATUS_ACTIVE)
                ->lockForUpdate()
                ->first();

            if (! $occupancy) {
                throw new ApiException('Anda belum memiliki hunian aktif.', 404, 'NO_ACTIVE_OCCUPANCY');
            }

            if (RoomMoveRequest::where('occupancy_id', $occupancy->id)->where('status', RoomMoveRequest::STATUS_PENDING)->exists()) {
                throw new ApiException(
                    'Masih ada pengajuan pindah yang menunggu keputusan pemilik. Batalkan dulu bila ingin mengganti.',
                    409,
                    'MOVE_REQUEST_PENDING',
                );
            }

            $room = Room::find($validated['target_room_id']);
            if ($room->id === $occupancy->room_id || $room->status !== Room::STATUS_VACANT) {
                throw new ApiException('Kamar tujuan tidak tersedia. Pilih kamar kosong lain.', 409, 'ROOM_NOT_AVAILABLE');
            }

            return RoomMoveRequest::create([
                'user_id' => $user->id,
                'occupancy_id' => $occupancy->id,
                'target_room_id' => $room->id,
                'move_date' => $validated['move_date'],
                'reason' => $validated['reason'],
                'status' => RoomMoveRequest::STATUS_PENDING,
            ]);
        });

        $moveRequest->load(['targetRoom:id,number,floor', 'occupancy.room:id,number']);

        $this->notifier->toOwners(
            'occupancy_move_request',
            "{$user->name} mengajukan pindah kamar",
            "Dari kamar {$moveRequest->occupancy->room->number} ke kamar {$moveRequest->targetRoom->number}, mulai {$moveRequest->move_date->translatedFormat('j F Y')}.",
            null,
            ['move_request_id' => $moveRequest->id],
        );

        return ApiResponse::success($moveRequest, 'Pengajuan pindah kamar terkirim ke pemilik.', 201);
    }

    /** POST /tenant/room-move-requests/{moveRequest}/cancel */
    public function cancel(Request $request, RoomMoveRequest $moveRequest): JsonResponse
    {
        if ($moveRequest->user_id !== $request->user()->id) {
            abort(404, 'Pengajuan tidak ditemukan.');
        }

        $updated = RoomMoveRequest::whereKey($moveRequest->id)
            ->where('status', RoomMoveRequest::STATUS_PENDING)
            ->update(['status' => RoomMoveRequest::STATUS_CANCELLED, 'decided_at' => now()]);

        if ($updated === 0) {
            return ApiResponse::error('Pengajuan ini sudah diputuskan dan tidak bisa dibatalkan.', 409, 'MOVE_REQUEST_NOT_PENDING');
        }

        $moveRequest->load('targetRoom:id,number');
        $this->notifier->toOwners(
            'occupancy_move_cancelled',
            "{$request->user()->name} membatalkan pengajuan pindah kamar",
            "Pengajuan pindah ke kamar {$moveRequest->targetRoom->number} dibatalkan oleh penyewa.",
            null,
            ['move_request_id' => $moveRequest->id],
        );

        return ApiResponse::success($moveRequest->fresh(), 'Pengajuan pindah kamar dibatalkan.');
    }

    /** GET /owner/room-move-requests?status=pending */
    public function ownerIndex(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['sometimes', 'in:pending,approved,rejected,cancelled'],
        ]);

        $requests = RoomMoveRequest::query()
            ->when($validated['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->with([
                'user:id,name,phone',
                'occupancy:id,room_id,start_date',
                'occupancy.room:id,number,floor',
                'targetRoom:id,number,floor,status',
                'decider:id,name',
            ])
            // Yang menunggu selalu di atas.
            ->orderByRaw('CASE WHEN status = ? THEN 0 ELSE 1 END', [RoomMoveRequest::STATUS_PENDING])
            ->latest('id')
            ->limit(100)
            ->get()
            ->each(function (RoomMoveRequest $moveRequest) {
                $moveRequest->setAttribute('has_unpaid_invoices', $moveRequest->status === RoomMoveRequest::STATUS_PENDING
                    && $this->invoices->chainInvoices($moveRequest->occupancy)
                        ->whereIn('status', [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE, Invoice::STATUS_PENDING])
                        ->isNotEmpty());
            });

        return ApiResponse::success($requests, 'Pengajuan pindah kamar berhasil diambil.');
    }

    /** POST /owner/room-move-requests/{moveRequest}/approve */
    public function approve(Request $request, RoomMoveRequest $moveRequest, RoomMoveService $mover): JsonResponse
    {
        $newOccupancy = DB::transaction(function () use ($request, $moveRequest, $mover) {
            $current = RoomMoveRequest::whereKey($moveRequest->id)->lockForUpdate()->firstOrFail();

            if ($current->status !== RoomMoveRequest::STATUS_PENDING) {
                throw new ApiException('Pengajuan ini sudah diputuskan.', 409, 'MOVE_REQUEST_NOT_PENDING');
            }

            // Ditandai disetujui sebelum memindahkan, supaya RoomMoveService tidak ikut menggugurkannya.
            $current->update([
                'status' => RoomMoveRequest::STATUS_APPROVED,
                'decided_by' => $request->user()->id,
                'decided_at' => now(),
            ]);

            $newOccupancy = $mover->move(
                $current->occupancy,
                $current->target_room_id,
                $current->move_date->toDateString(),
                null,
                "Pindah atas pengajuan penyewa: {$current->reason}",
            );

            if (! $newOccupancy) {
                // Pengecualian membatalkan transaksi, jadi status kembali menunggu.
                throw new ApiException(
                    'Kamar tujuan sudah tidak kosong atau hunian penyewa sudah berubah. Tolak pengajuan ini dengan alasannya.',
                    409,
                    'ROOM_NOT_AVAILABLE',
                );
            }

            return $newOccupancy;
        });

        $moveRequest->refresh()->load('targetRoom:id,number');

        $this->notifier->send(
            $moveRequest->user_id,
            'occupancy_move_approved',
            'Pengajuan pindah kamar disetujui',
            "Anda pindah ke kamar {$moveRequest->targetRoom->number} mulai {$moveRequest->move_date->translatedFormat('j F Y')}. Tarif kamar baru berlaku mulai tagihan berikutnya.",
            null,
            ['move_request_id' => $moveRequest->id],
        );

        return ApiResponse::success(
            ['request' => $moveRequest, 'occupancy' => $newOccupancy->load('room:id,number,floor,status')],
            'Pengajuan disetujui. Penyewa sudah dipindahkan.',
        );
    }

    /** POST /owner/room-move-requests/{moveRequest}/reject */
    public function reject(Request $request, RoomMoveRequest $moveRequest): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
        ]);

        $updated = RoomMoveRequest::whereKey($moveRequest->id)
            ->where('status', RoomMoveRequest::STATUS_PENDING)
            ->update([
                'status' => RoomMoveRequest::STATUS_REJECTED,
                'reject_reason' => $validated['reason'],
                'decided_by' => $request->user()->id,
                'decided_at' => now(),
            ]);

        if ($updated === 0) {
            return ApiResponse::error('Pengajuan ini sudah diputuskan.', 409, 'MOVE_REQUEST_NOT_PENDING');
        }

        $this->notifier->send(
            $moveRequest->user_id,
            'occupancy_move_rejected',
            'Pengajuan pindah kamar ditolak',
            "Alasan pemilik: {$validated['reason']}",
            null,
            ['move_request_id' => $moveRequest->id],
        );

        return ApiResponse::success($moveRequest->fresh(), 'Pengajuan pindah kamar ditolak.');
    }
}
