<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomMoveRequest;
use App\Models\RoomType;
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

    /** GET /tenant/room-move-requests: riwayat pengajuan, kamar sekarang, dan kamar yang bisa dituju. */
    public function tenantIndex(Request $request): JsonResponse
    {
        $user = $request->user();
        $occupancy = $user->activeOccupancy()->with(self::ROOM_WITH_PRICES)->first();

        $requests = RoomMoveRequest::query()
            ->where('user_id', $user->id)
            ->with('targetRoom:id,number,floor')
            ->latest('id')
            ->get();

        if (! $occupancy) {
            return ApiResponse::success(['requests' => $requests, 'current' => null, 'vacant_rooms' => []], 'Pengajuan pindah kamar berhasil diambil.');
        }

        // Harga dibandingkan pada paket penyewa, karena paket itulah yang dipakai tagihan berikutnya.
        $months = (int) $occupancy->next_period_months;
        $currentPrice = self::priceFor($occupancy->room->roomType, $months);

        $vacantRooms = Room::query()
            ->where('status', Room::STATUS_VACANT)
            ->with([
                'roomType:id,name',
                'roomType.prices:id,room_type_id,period_months,price',
                'facilities' => fn ($q) => $q->select('facilities.id', 'facilities.name'),
            ])
            ->orderBy('floor')
            ->orderBy('number')
            ->get(['id', 'number', 'floor', 'room_type_id'])
            ->map(function (Room $room) use ($months, $currentPrice) {
                $price = self::priceFor($room->roomType, $months);

                return [
                    'id' => $room->id,
                    'number' => $room->number,
                    'floor' => $room->floor,
                    'type_name' => $room->roomType?->name,
                    'facilities' => $room->facilities->pluck('name')->values(),
                    'price' => $price,
                    'price_difference' => $price !== null && $currentPrice !== null ? $price - $currentPrice : null,
                ];
            });

        return ApiResponse::success([
            'requests' => $requests,
            'current' => [
                'room_number' => $occupancy->room->number,
                'type_name' => $occupancy->room->roomType?->name,
                'period_months' => $months,
                'price' => $currentPrice,
            ],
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

            $room = Room::with('roomType.prices')->find($validated['target_room_id']);
            if ($room->id === $occupancy->room_id || $room->status !== Room::STATUS_VACANT) {
                throw new ApiException('Kamar tujuan tidak tersedia. Pilih kamar kosong lain.', 409, 'ROOM_NOT_AVAILABLE');
            }

            // Tanpa harga untuk paket penyewa, tagihan berikutnya di kamar baru tidak bisa terbit.
            $months = (int) $occupancy->next_period_months;
            if (self::priceFor($room->roomType, $months) === null) {
                throw new ApiException(
                    "Kamar {$room->number} belum punya harga paket {$months} bulan. Pilih kamar lain atau hubungi pemilik.",
                    422,
                    'ROOM_TYPE_PRICE_MISSING',
                );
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
            'user_id' => ['sometimes', 'integer'],
        ]);

        $requests = RoomMoveRequest::query()
            ->when($validated['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->when($validated['user_id'] ?? null, fn ($q, $userId) => $q->where('user_id', $userId))
            ->with([
                'user:id,name,phone',
                // user_id wajib dimuat: InvoiceService::chain menelusuri hunian sebelumnya lewat kolom ini.
                'occupancy:id,user_id,room_id,start_date,next_period_months,rent_credit_balance',
                'occupancy.room:id,number,floor,room_type_id',
                ...self::prefixed('occupancy.room.', self::ROOM_TYPE_WITH_PRICES),
                'targetRoom:id,number,floor,status,room_type_id',
                ...self::prefixed('targetRoom.', self::ROOM_TYPE_WITH_PRICES),
                'decider:id,name',
            ])
            // Yang menunggu selalu di atas.
            ->orderByRaw('CASE WHEN status = ? THEN 0 ELSE 1 END', [RoomMoveRequest::STATUS_PENDING])
            ->latest('id')
            ->limit(100)
            ->get()
            ->each(function (RoomMoveRequest $moveRequest) {
                if ($moveRequest->status !== RoomMoveRequest::STATUS_PENDING) {
                    return;
                }

                // Bahan keputusan pemilik: perbandingan tarif pada paket penyewa dan sisa tagihan.
                $occupancy = $moveRequest->occupancy;
                $months = (int) $occupancy->next_period_months;
                $unpaid = $this->invoices->chainInvoices($occupancy)
                    ->whereIn('status', [Invoice::STATUS_UNPAID, Invoice::STATUS_OVERDUE, Invoice::STATUS_PENDING])
                    ->load('payments')
                    ->sum(fn (Invoice $invoice) => max(0, (int) $invoice->amount
                        - (int) $invoice->payments->where('status', 'approved')->sum('amount')));

                $moveRequest->setAttribute('period_months', $months);
                $moveRequest->setAttribute('current_price', self::priceFor($occupancy->room->roomType, $months));
                $moveRequest->setAttribute('target_price', self::priceFor($moveRequest->targetRoom->roomType, $months));
                $moveRequest->setAttribute('unpaid_amount', $unpaid);
                $moveRequest->setAttribute('has_unpaid_invoices', $unpaid > 0);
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

    private const ROOM_TYPE_WITH_PRICES = ['roomType:id,name', 'roomType.prices:id,room_type_id,period_months,price'];

    private const ROOM_WITH_PRICES = ['room:id,number,floor,room_type_id', 'room.roomType:id,name', 'room.roomType.prices:id,room_type_id,period_months,price'];

    /** @return array<int, string> */
    private static function prefixed(string $prefix, array $relations): array
    {
        return array_map(fn (string $relation) => $prefix.$relation, $relations);
    }

    /** Harga tipe kamar untuk paket tertentu, null bila pemilik belum mengaturnya. */
    private static function priceFor(?RoomType $type, int $months): ?int
    {
        $price = $type?->prices->firstWhere('period_months', $months);

        return $price ? (int) $price->price : null;
    }
}
