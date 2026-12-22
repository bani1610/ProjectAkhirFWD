<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Complaint;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Room;
use App\Models\RoomMoveRequest;
use App\Services\InvoiceStatusService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;

/**
 * Ringkasan operasional dan keuangan pemilik (API Specification 4.8, PRD F-DASH).
 */
class DashboardController extends Controller
{
    private const OPEN_COMPLAINT = ['submitted', 'accepted', 'in_progress'];

    public function __invoke(InvoiceStatusService $statuses): JsonResponse
    {
        // Pastikan status terlambat benar walau scheduler belum berjalan.
        $statuses->markOverdue();

        $today = CarbonImmutable::today();

        $rooms = Room::query()
            ->with(['roomType:id,name', 'activeOccupancy:id,user_id,room_id,status', 'activeOccupancy.user:id,name'])
            ->orderBy('number')
            ->get();

        $attention = Invoice::query()
            ->whereIn('status', [Invoice::STATUS_PENDING, Invoice::STATUS_OVERDUE])
            ->with(['occupancy:id,user_id,room_id', 'occupancy.user:id,name,phone', 'occupancy.room:id,number'])
            ->orderBy('due_date')
            ->get();

        // Keluhan 6 bulan terakhir: dipakai untuk antrean darurat dan masalah berulang.
        $complaints = Complaint::query()
            ->where('created_at', '>=', $today->subMonths(6))
            ->with(['user:id,name', 'room:id,number', 'facility:id,name'])
            ->latest()
            ->get();

        $overdue = $attention->where('status', Invoice::STATUS_OVERDUE);

        $income = Payment::query()
            ->where('status', Payment::STATUS_APPROVED)
            ->whereBetween('paid_at', [$today->startOfMonth()->toDateString(), $today->endOfMonth()->toDateString()])
            ->get(['amount']);

        return ApiResponse::success([
            'summary' => [
                'rooms_total' => $rooms->count(),
                'rooms_occupied' => $rooms->where('status', Room::STATUS_OCCUPIED)->count(),
                'rooms_reserved' => $rooms->where('status', Room::STATUS_RESERVED)->count(),
                'rooms_vacant' => $rooms->where('status', Room::STATUS_VACANT)->count(),
                'rooms_maintenance' => $rooms->where('status', Room::STATUS_MAINTENANCE)->count(),
                'income_this_month' => (int) $income->sum('amount'),
                'income_period' => $today->startOfMonth()->format('d/m/Y').' – '.$today->endOfMonth()->format('d/m/Y'),
                'income_count' => $income->count(),
                'pending_verification_count' => $attention->where('status', Invoice::STATUS_PENDING)->count(),
                'overdue_count' => $overdue->count(),
                'overdue_amount' => (int) $overdue->sum('amount'),
                'open_complaints' => Complaint::whereIn('status', self::OPEN_COMPLAINT)->count(),
                'waiting_complaints' => Complaint::where('status', 'resolved')->count(),
                'completed_complaints' => Complaint::where('status', 'confirmed')->count(),
                'pending_move_requests' => RoomMoveRequest::where('status', RoomMoveRequest::STATUS_PENDING)->count(),
            ],
            'rooms' => $rooms,
            'invoices' => $attention->values(),
            'complaints' => $complaints,
        ], 'Dashboard pemilik berhasil diambil.');
    }
}
