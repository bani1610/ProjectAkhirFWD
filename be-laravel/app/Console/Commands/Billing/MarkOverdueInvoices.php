<?php

namespace App\Console\Commands\Billing;

use App\Services\InvoiceStatusService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

/**
 * Menandai tagihan yang melewati jatuh tempo sebagai Terlambat (PRD bagian 6).
 *
 * Tagihan yang sudah Lunas, Menunggu verifikasi, atau Batal tidak diubah.
 */
class MarkOverdueInvoices extends Command
{
    protected $signature = 'billing:mark-overdue
                            {--date= : Tanggal acuan (Y-m-d), default hari ini}';

    protected $description = 'Tandai tagihan yang melewati jatuh tempo sebagai Terlambat.';

    public function handle(InvoiceStatusService $statuses): int
    {
        $today = $this->option('date')
            ? CarbonImmutable::parse((string) $this->option('date'))->startOfDay()
            : CarbonImmutable::today();

        $updated = $statuses->markOverdue($today);

        $this->info(sprintf(
            'Tagihan terlambat per %s: %d tagihan ditandai.',
            $today->toDateString(),
            $updated,
        ));

        return self::SUCCESS;
    }
}
