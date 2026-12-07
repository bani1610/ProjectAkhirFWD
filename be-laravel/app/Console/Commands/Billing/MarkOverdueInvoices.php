<?php

namespace App\Console\Commands\Billing;

use App\Models\Invoice;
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

    public function handle(): int
    {
        $today = $this->option('date')
            ? CarbonImmutable::parse((string) $this->option('date'))->startOfDay()
            : CarbonImmutable::today();

        $updated = Invoice::query()
            ->where('status', Invoice::STATUS_UNPAID)
            ->whereDate('due_date', '<', $today->toDateString())
            ->update(['status' => Invoice::STATUS_OVERDUE]);

        $this->info(sprintf(
            'Tagihan terlambat per %s: %d tagihan ditandai.',
            $today->toDateString(),
            $updated,
        ));

        return self::SUCCESS;
    }
}
