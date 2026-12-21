<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Invoice;
use App\Models\Occupancy;
use Carbon\CarbonImmutable;
use DateTimeInterface;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Collection;

/**
 * Penerbitan tagihan (PRD bagian 6, API Specification 5.5 dan 4.9).
 *
 * Aturan yang diterapkan:
 * - Siklus dihitung dari anchor date: tanggal masuk hunian pertama dalam
 *   rantai pindah kamar. Pindah kamar tidak memulai siklus baru.
 * - Periode berikutnya mulai pada anchor + total bulan yang sudah ditagih,
 *   sehingga pergantian periode 1/6/12 bulan tetap bersambung.
 * - Jatuh tempo = tanggal mulai periode.
 * - Nominal disalin dari harga tipe kamar saat tagihan diterbitkan.
 * - Tanggal 29-31 dipangkas ke akhir bulan bila bulan tujuan lebih pendek,
 *   tanpa bergeser permanen (selalu dihitung ulang dari anchor).
 * - Satu tagihan hanya terbit sekali untuk rantai hunian dan periode yang sama.
 */
class InvoiceService
{
    public function __construct(
        private readonly Notifier $notifier,
        private readonly RentCreditService $rentCredits,
    ) {}

    /**
     * Hunian dalam satu rantai: hunian ini + hunian "moved" sebelumnya yang
     * bersambung, urut dari yang paling awal.
     */
    public function chain(Occupancy $occupancy): Collection
    {
        // Pendahulu selalu ber-id lebih kecil: pindah dua kali di hari yang sama tidak boleh membuat siklus.
        $chain = collect([$occupancy]);
        $current = $occupancy;

        while ($previous = Occupancy::query()
            ->where('user_id', $current->user_id)
            ->where('status', Occupancy::STATUS_MOVED)
            ->whereDate('end_date', $current->start_date)
            ->where('id', '<', $current->id)
            ->orderByDesc('id')
            ->first()) {
            $chain->prepend($previous);
            $current = $previous;
        }

        return $chain;
    }

    /** Tagihan non-batal dalam rantai, urut periode. */
    public function chainInvoices(Occupancy $occupancy): Collection
    {
        return Invoice::query()
            ->whereIn('occupancy_id', $this->chain($occupancy)->pluck('id'))
            ->where('status', '!=', Invoice::STATUS_CANCELLED)
            ->orderBy('period_start')
            ->get();
    }

    /** Tanggal masuk pertama dalam rantai hunian. */
    public function anchor(Occupancy $occupancy): CarbonImmutable
    {
        return CarbonImmutable::instance($this->chain($occupancy)->first()->start_date)->startOfDay();
    }

    /**
     * Tanggal mulai periode ke-$index bila seluruh periode memakai
     * next_period_months saat ini.
     */
    public function periodStart(Occupancy $occupancy, int $index): CarbonImmutable
    {
        return $this->anchor($occupancy)->addMonthsNoOverflow((int) $occupancy->next_period_months * $index);
    }

    /** Tanggal mulai periode berikutnya yang belum ditagihkan. */
    public function nextPeriodStart(Occupancy $occupancy): CarbonImmutable
    {
        $billedMonths = (int) $this->chainInvoices($occupancy)->sum('period_months');

        return $this->anchor($occupancy)->addMonthsNoOverflow($billedMonths);
    }

    /**
     * Tagihan pertama saat penyewa ditempatkan (API Specification 5.5).
     * Dipanggil di dalam transaksi penempatan. Aman dipanggil berulang.
     */
    public function issueFirst(Occupancy $occupancy): Invoice
    {
        return $this->issueAt($occupancy, $this->anchor($occupancy));
    }

    /** Tagihan untuk periode berikutnya, dipakai scheduler H-14. */
    public function issueNext(Occupancy $occupancy): Invoice
    {
        return $this->issueAt($occupancy, $this->nextPeriodStart($occupancy));
    }

    /** Masa sewa aktif sampai: akhir periode terakhir yang sudah lunas. */
    public function activeUntil(Occupancy $occupancy): ?string
    {
        return $this->chainInvoices($occupancy)
            ->where('status', Invoice::STATUS_PAID)
            ->max(fn (Invoice $invoice) => $invoice->period_end->toDateString());
    }

    /** Akhir periode tagihan terakhir yang sudah diterbitkan (lunas atau belum). */
    public function currentPeriodEnd(Occupancy $occupancy): ?string
    {
        return $this->chainInvoices($occupancy)
            ->max(fn (Invoice $invoice) => $invoice->period_end->toDateString());
    }

    /**
     * Nomor tagihan dengan format INV-YYYYMM-XXXX, sama seperti yang dipakai
     * pada pembatalan dan penerbitan ulang tagihan.
     */
    public function generateNumber(DateTimeInterface $periodStart): string
    {
        $prefix = 'INV-'.$periodStart->format('Ym').'-';

        $lastSequence = Invoice::query()
            ->where('number', 'like', $prefix.'%')
            ->pluck('number')
            ->map(fn (string $number): int => (int) substr($number, strlen($prefix)))
            ->max() ?? 0;

        $sequence = $lastSequence + 1;

        do {
            $number = $prefix.str_pad((string) $sequence, 4, '0', STR_PAD_LEFT);
            $sequence++;
        } while (Invoice::where('number', $number)->exists());

        return $number;
    }

    /**
     * Menerbitkan tagihan yang mulai pada $start. Bila periode itu sudah
     * ditagih dalam rantai, tagihan lama dikembalikan (idempotent).
     */
    private function issueAt(Occupancy $occupancy, CarbonImmutable $start): Invoice
    {
        $existing = Invoice::query()
            ->whereIn('occupancy_id', $this->chain($occupancy)->pluck('id'))
            ->whereDate('period_start', $start->toDateString())
            ->where('status', '!=', Invoice::STATUS_CANCELLED)
            ->first();

        if ($existing !== null) {
            return $existing;
        }

        $occupancy->loadMissing('room.roomType');
        $months = (int) $occupancy->next_period_months;
        $amount = $occupancy->room?->roomType?->priceFor($months);

        if ($amount === null) {
            throw ApiException::unprocessable(
                'Harga sewa untuk periode '.$months.' bulan belum diatur pada tipe kamar.',
                'ROOM_TYPE_PRICE_MISSING',
            );
        }

        // Akhir periode juga dihitung dari anchor agar tanggal 31 tidak bergeser.
        $billedMonths = (int) $this->chainInvoices($occupancy)
            ->filter(fn (Invoice $invoice) => $invoice->period_start->lt($start))
            ->sum('period_months');
        $end = $this->anchor($occupancy)->addMonthsNoOverflow($billedMonths + $months)->subDay();

        try {
            $invoice = Invoice::create([
                'number' => $this->generateNumber($start),
                'occupancy_id' => $occupancy->id,
                'period_start' => $start,
                'period_end' => $end,
                'period_months' => $months,
                'amount' => $amount,
                'due_date' => $start,
                'status' => Invoice::STATUS_UNPAID,
            ]);
        } catch (UniqueConstraintViolationException $e) {
            // Proses lain menerbitkan periode ini lebih dulu; tetap idempotent, pakai tagihan itu.
            return Invoice::query()
                ->where('occupancy_id', $occupancy->id)
                ->whereDate('period_start', $start->toDateString())
                ->where('status', '!=', Invoice::STATUS_CANCELLED)
                ->first() ?? throw $e;
        }

        $this->rentCredits->applyToInvoice($occupancy, $invoice);
        $invoice->refresh();

        $this->notifier->send(
            $occupancy->user_id,
            'invoice_issued',
            'Tagihan baru terbit',
            "Tagihan {$invoice->number} periode {$start->format('d/m/Y')} - {$end->format('d/m/Y')} sebesar "
                .Notifier::rupiah($amount).', jatuh tempo '.$start->format('d/m/Y').'.',
            "invoice-issued:{$invoice->id}",
            ['invoice_id' => $invoice->id],
        );

        return $invoice;
    }
}
