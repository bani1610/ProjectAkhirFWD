<?php

namespace App\Console\Commands\Billing;

use App\Models\Occupancy;
use App\Services\InvoiceService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Throwable;

/**
 * H-14: menerbitkan tagihan periode berikutnya (PRD bagian 6).
 *
 * Idempotent: InvoiceService mengembalikan tagihan yang sudah ada, sehingga
 * menjalankan ulang command ini tidak membuat tagihan ganda.
 */
class IssueUpcomingInvoices extends Command
{
    protected $signature = 'billing:issue-invoices
                            {--days= : Jeda H-XX dalam hari (default dari config)}
                            {--dry-run : Tampilkan rencana tanpa menulis ke database}';

    protected $description = 'Terbitkan tagihan periode berikutnya (H-14).';

    public function handle(InvoiceService $invoices): int
    {
        $days = (int) ($this->option('days') ?? config('kostkuy.billing.issue_invoice_days'));
        $target = CarbonImmutable::today()->addDays($days);
        $dryRun = (bool) $this->option('dry-run');

        $issued = 0;
        $skipped = 0;

        Occupancy::query()
            ->where('status', Occupancy::STATUS_ACTIVE)
            ->with(['user:id,name', 'room.roomType'])
            ->chunkById(200, function ($occupancies) use ($invoices, $target, $dryRun, &$issued, &$skipped): void {
                foreach ($occupancies as $occupancy) {
                    $nextStart = $invoices->nextPeriodStart($occupancy);

                    // <= target: tonggak H-14 yang terlewat (scheduler mati sehari) tetap terbit.
                    if ($nextStart->gt($target)) {
                        continue;
                    }

                    if ($dryRun) {
                        $this->line(sprintf(
                            '[dry-run] %s (kamar %s) akan ditagih mulai %s.',
                            $occupancy->user?->name ?? '-',
                            $occupancy->room?->number ?? '-',
                            $target->toDateString(),
                        ));
                        $issued++;

                        continue;
                    }

                    try {
                        $invoices->issueNext($occupancy);
                        $issued++;
                    } catch (Throwable $e) {
                        // Harga periode belum diatur: lewati tanpa menghentikan proses lain.
                        $this->warn(sprintf(
                            'Kamar %s dilewati: %s',
                            $occupancy->room?->number ?? '-',
                            $e->getMessage(),
                        ));
                        $skipped++;
                    }
                }
            });

        $this->info(sprintf(
            'Penerbitan tagihan (H-%d untuk %s): %d terbit, %d dilewati.',
            $days,
            $target->toDateString(),
            $issued,
            $skipped,
        ));

        return self::SUCCESS;
    }
}
