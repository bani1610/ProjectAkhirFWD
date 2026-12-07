<?php

namespace App\Console\Commands;

use App\Services\ComplaintService;
use Illuminate\Console\Command;

/**
 * Keluhan Selesai tanpa respons penyewa selama 3 hari kalender menjadi
 * Dikonfirmasi (SRS-FR-CMP-03). Idempotent.
 */
class AutoConfirmComplaints extends Command
{
    protected $signature = 'complaints:auto-confirm';

    protected $description = 'Konfirmasi otomatis keluhan Selesai yang tidak direspons 3 hari.';

    public function handle(ComplaintService $complaints): int
    {
        $this->info('Keluhan dikonfirmasi otomatis: '.$complaints->autoConfirm());

        return self::SUCCESS;
    }
}
