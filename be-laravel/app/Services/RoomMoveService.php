<?php

namespace App\Services;

use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomMoveRequest;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Memindahkan penyewa ke kamar lain. Dipakai oleh pindah langsung oleh pemilik
 * dan oleh persetujuan pengajuan pindah dari penyewa.
 *
 * Hunian lama ditutup sebagai "moved" dan hunian baru dibuat mulai tanggal
 * pindah, sehingga InvoiceService menganggap keduanya satu rantai: siklus
 * tagihan bersambung dan tarif kamar baru berlaku mulai periode berikutnya.
 */
class RoomMoveService
{
    /**
     * @return Occupancy|null hunian baru, atau null bila hunian tidak aktif,
     *                        tanggal sebelum tanggal masuk, atau kamar tujuan tidak kosong
     */
    public function move(
        Occupancy $occupancy,
        int $roomId,
        string $moveDate,
        ?int $nextPeriodMonths = null,
        ?string $note = null,
    ): ?Occupancy {
        return DB::transaction(function () use ($occupancy, $roomId, $moveDate, $nextPeriodMonths, $note) {
            $current = Occupancy::whereKey($occupancy->id)->lockForUpdate()->firstOrFail();

            if ($current->status !== Occupancy::STATUS_ACTIVE) {
                return null;
            }

            if (Carbon::parse($moveDate)->lt($current->start_date)) {
                return null;
            }

            $currentRoom = Room::whereKey($current->room_id)->lockForUpdate()->firstOrFail();
            $newRoom = Room::whereKey($roomId)->lockForUpdate()->firstOrFail();

            if ($newRoom->id === $currentRoom->id || $newRoom->status !== Room::STATUS_VACANT) {
                return null;
            }

            $creditBalance = (int) $current->rent_credit_balance;

            $current->update([
                'end_date' => $moveDate,
                'status' => Occupancy::STATUS_MOVED,
                'rent_credit_balance' => 0,
            ]);

            $currentRoom->update(['status' => Room::STATUS_VACANT]);
            RoomMoveRequest::cancelPendingFor($current->id);

            $newOccupancy = Occupancy::create([
                'user_id' => $current->user_id,
                'room_id' => $newRoom->id,
                'start_date' => $moveDate,
                'next_period_months' => $nextPeriodMonths ?? $current->next_period_months,
                'deposit_amount' => 0,
                'rent_credit_balance' => $creditBalance,
                'deposit_status' => 'pending',
                'note' => $note,
                'status' => Occupancy::STATUS_ACTIVE,
            ]);

            $newRoom->update(['status' => Room::STATUS_OCCUPIED]);

            return $newOccupancy;
        });
    }
}
