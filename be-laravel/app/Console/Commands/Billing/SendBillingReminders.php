<?php

namespace App\Console\Commands\Billing;

use App\Services\BillingReminders;
use Illuminate\Console\Command;

/**
 * Pengingat tagihan harian: H-21 pilih periode, H-7/H-3/H-0 jatuh tempo,
 * dan terlambat H+1 lalu tiap 3 hari (PRD bagian 6). Idempotent lewat event_key.
 */
class SendBillingReminders extends Command
{
    protected $signature = 'billing:send-reminders';

    protected $description = 'Kirim pengingat tagihan ke penyewa dan pemilik.';

    public function handle(BillingReminders $reminders): int
    {
        $this->info('Pengingat diproses: '.$reminders->run());

        return self::SUCCESS;
    }
}
