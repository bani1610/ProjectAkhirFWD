<?php

namespace App\Services;

use App\Models\Reservation;
use App\Models\Room;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Aturan reservasi kamar: pelepasan kamar untuk reservasi yang tidak dibayar
 * sampai batas waktu. Dipakai scheduler dan juga saat pemilik membuka daftar
 * reservasi agar data tidak tertinggal bila scheduler belum berjalan.
 */
class ReservationService
{
    /** @return int jumlah reservasi yang kedaluwarsa */
    public function expirePending(?CarbonInterface $now = null): int
    {
        $now ??= Carbon::now();

        $ids = Reservation::query()
            ->where('status', Reservation::STATUS_PENDING_PAYMENT)
            ->where('expires_at', '<=', $now)
            ->pluck('id');

        foreach ($ids as $id) {
            DB::transaction(function () use ($id, $now): void {
                $reservation = Reservation::query()->whereKey($id)->lockForUpdate()->first();

                if (
                    $reservation === null ||
                    $reservation->status !== Reservation::STATUS_PENDING_PAYMENT ||
                    $reservation->expires_at?->isFuture()
                ) {
                    return;
                }

                $reservation->update(['status' => Reservation::STATUS_EXPIRED]);
                Room::query()
                    ->whereKey($reservation->room_id)
                    ->where('status', Room::STATUS_RESERVED)
                    ->update(['status' => Room::STATUS_VACANT]);
            });
        }

        return $ids->count();
    }
}
