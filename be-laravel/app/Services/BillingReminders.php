<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\Occupancy;
use Carbon\Carbon;
use Carbon\CarbonInterface;

/**
 * Pengingat tagihan harian (SRS tabel jadwal notifikasi):
 * - H-21 s.d. H-15: pilih periode bayar berikutnya (penyewa).
 * - H-7, H-3, H-0: jatuh tempo, hanya tagihan unpaid (penyewa).
 * - H+1 lalu tiap 3 hari: terlambat (penyewa dan pemilik).
 *
 * Tagihan pending_verification tidak diingatkan (pengingat berhenti sementara).
 * Setiap pengingat memakai event_key, jadi menjalankan ulang atau melewatkan
 * satu hari tidak membuat notifikasi ganda; tonggak yang terlewat dikirim
 * pada run berikutnya.
 */
class BillingReminders
{
    public function __construct(
        private readonly InvoiceService $invoices,
        private readonly Notifier $notifier,
    ) {}

    /** @return int jumlah tonggak pengingat yang diproses */
    public function run(?CarbonInterface $today = null): int
    {
        $today = ($today ?? Carbon::today())->toDateString();

        return $this->periodChoice($today) + $this->dueSoon($today) + $this->overdue($today);
    }

    private function periodChoice(string $today): int
    {
        $count = 0;

        Occupancy::query()->where('status', Occupancy::STATUS_ACTIVE)->each(function (Occupancy $occupancy) use ($today, &$count) {
            $start = $this->invoices->nextPeriodStart($occupancy)->toDateString();
            $days = $this->daysBetween($today, $start);

            if ($days <= (int) config('kostkuy.billing.issue_invoice_days') || $days > 21) {
                return;
            }

            $this->notifier->send(
                $occupancy->user_id,
                'period_choice',
                'Pilih periode bayar berikutnya',
                'Periode baru mulai '.Carbon::parse($start)->format('d/m/Y').'. Pilih 1, 6, atau 12 bulan paling lambat '
                    .Carbon::parse($start)->subDays(15)->format('d/m/Y').'. Jika tidak memilih, periode sebelumnya dipakai.',
                "period-choice:{$start}",
                ['occupancy_id' => $occupancy->id],
            );
            $count++;
        });

        return $count;
    }

    private function dueSoon(string $today): int
    {
        $count = 0;

        foreach ($this->invoices(Invoice::STATUS_UNPAID) as $invoice) {
            $days = $this->daysBetween($today, $invoice->due_date->toDateString());

            if ($days < 0 || $days > 7) {
                continue;
            }

            $milestone = $days === 0 ? 0 : ($days <= 3 ? 3 : 7);
            $when = $days === 0 ? 'hari ini' : "dalam {$days} hari";

            $this->notifier->send(
                $invoice->occupancy->user_id,
                'invoice_due',
                "Tagihan jatuh tempo {$when}",
                "Tagihan {$invoice->number} sebesar ".Notifier::rupiah($invoice->amount)
                    .' jatuh tempo '.$invoice->due_date->format('d/m/Y').'.',
                "due:{$invoice->id}:H-{$milestone}",
                ['invoice_id' => $invoice->id],
            );
            $count++;
        }

        return $count;
    }

    private function overdue(string $today): int
    {
        $count = 0;

        foreach ($this->invoices(Invoice::STATUS_OVERDUE) as $invoice) {
            $late = $this->daysBetween($invoice->due_date->toDateString(), $today);

            if ($late < 1) {
                continue;
            }

            // H+1, H+4, H+7, ...: satu kunci per jendela 3 hari.
            $key = "overdue:{$invoice->id}:".intdiv($late - 1, 3);
            $tenant = $invoice->occupancy->user;
            $amount = Notifier::rupiah($invoice->amount);

            $this->notifier->send(
                $tenant->id,
                'invoice_overdue',
                'Tagihan terlambat',
                "Tagihan {$invoice->number} sebesar {$amount} sudah terlambat {$late} hari. Segera lakukan pembayaran.",
                $key,
                ['invoice_id' => $invoice->id],
            );
            $this->notifier->toOwners(
                'invoice_overdue',
                "Tagihan {$tenant->name} terlambat",
                "Kamar {$invoice->occupancy->room->number}: tagihan {$invoice->number} sebesar {$amount} terlambat {$late} hari.",
                $key,
                ['invoice_id' => $invoice->id],
            );
            $count++;
        }

        return $count;
    }

    private function invoices(string $status)
    {
        return Invoice::query()
            ->where('status', $status)
            ->whereHas('occupancy', fn ($q) => $q->where('status', Occupancy::STATUS_ACTIVE))
            ->with('occupancy.user', 'occupancy.room')
            ->get();
    }

    private function daysBetween(string $from, string $to): int
    {
        return (int) Carbon::parse($from)->diffInDays(Carbon::parse($to), false);
    }
}
