<?php

namespace App\Services;

use App\Models\Invoice;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * Penyelarasan status tagihan berdasarkan tanggal.
 *
 * Dipakai oleh scheduler dan juga sebelum endpoint membaca tagihan/dashboard,
 * sehingga status "Terlambat" tidak bergantung pada scheduler yang mungkin
 * belum berjalan di lingkungan lokal.
 */
class InvoiceStatusService
{
    /** @return int jumlah tagihan yang ditandai terlambat */
    public function markOverdue(?CarbonInterface $today = null): int
    {
        $date = $today !== null
            ? CarbonImmutable::instance($today)->startOfDay()
            : CarbonImmutable::today();

        return Invoice::query()
            ->where('status', Invoice::STATUS_UNPAID)
            ->whereDate('due_date', '<', $date->toDateString())
            ->update(['status' => Invoice::STATUS_OVERDUE]);
    }
}
