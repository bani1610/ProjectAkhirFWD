<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Invoice;
use App\Models\Occupancy;
use Carbon\CarbonImmutable;

/**
 * Penerbitan tagihan (PRD bagian 6, API Specification 5.5 dan 4.9).
 *
 * Aturan yang diterapkan:
 * - Periode dimulai pada tanggal masuk dan berulang setiap N bulan (1/6/12).
 * - Jatuh tempo = tanggal mulai periode.
 * - Nominal disalin dari harga tipe kamar saat tagihan diterbitkan.
 * - Tanggal 29-31 dipangkas ke akhir bulan bila bulan tujuan lebih pendek.
 * - Satu tagihan hanya terbit sekali untuk hunian dan periode yang sama.
 */
class InvoiceService
{
    /**
     * Tanggal mulai periode ke-$index, dihitung ulang dari tanggal masuk agar
     * tanggal tidak bergeser setelah melewati bulan pendek.
     */
    public function periodStart(Occupancy $occupancy, int $index): CarbonImmutable
    {
        $months = (int) $occupancy->next_period_months;

        return CarbonImmutable::instance($occupancy->start_date)
            ->startOfDay()
            ->addMonthsNoOverflow($months * $index);
    }

    /** Hari terakhir periode ke-$index (inklusif). */
    public function periodEnd(Occupancy $occupancy, int $index): CarbonImmutable
    {
        return $this->periodStart($occupancy, $index + 1)->subDay();
    }

    /**
     * Indeks periode berikutnya yang belum ditagihkan.
     *
     * Tagihan yang dibatalkan tidak dihitung, karena penerbitan ulangnya
     * memakai periode yang sama.
     */
    public function nextPeriodIndex(Occupancy $occupancy): int
    {
        $last = $occupancy->invoices()
            ->where('status', '!=', Invoice::STATUS_CANCELLED)
            ->orderByDesc('period_start')
            ->first();

        if ($last === null) {
            return 0;
        }

        return $this->indexOf($occupancy, $last->period_start) + 1;
    }

    /**
     * Menerbitkan tagihan untuk satu periode tertentu.
     *
     * Aman dipanggil berulang: bila tagihan periode tersebut sudah ada,
     * tagihan lama yang dikembalikan sehingga scheduler tetap idempotent.
     */
    public function issue(Occupancy $occupancy, int $index): Invoice
    {
        $occupancy->loadMissing('room.roomType');

        $periodStart = $this->periodStart($occupancy, $index);

        $existing = $occupancy->invoices()
            ->whereDate('period_start', $periodStart->toDateString())
            ->where('status', '!=', Invoice::STATUS_CANCELLED)
            ->first();

        if ($existing !== null) {
            return $existing;
        }

        $months = (int) $occupancy->next_period_months;
        $amount = $occupancy->room?->roomType?->priceFor($months);

        if ($amount === null) {
            throw ApiException::unprocessable(
                'Harga sewa untuk periode '.$months.' bulan belum diatur pada tipe kamar.',
                'ROOM_TYPE_PRICE_MISSING',
            );
        }

        return Invoice::create([
            'number' => $this->generateNumber($periodStart),
            'occupancy_id' => $occupancy->id,
            'period_start' => $periodStart,
            'period_end' => $this->periodEnd($occupancy, $index),
            'period_months' => $months,
            'amount' => $amount,
            'due_date' => $periodStart,
            'status' => Invoice::STATUS_UNPAID,
        ]);
    }

    /**
     * Tagihan pertama saat penyewa ditempatkan (API Specification 5.5).
     * Dipanggil di dalam transaksi penempatan.
     */
    public function issueFirst(Occupancy $occupancy): Invoice
    {
        return $this->issue($occupancy, 0);
    }

    /** Tagihan untuk periode berikutnya, dipakai scheduler H-14. */
    public function issueNext(Occupancy $occupancy): Invoice
    {
        return $this->issue($occupancy, $this->nextPeriodIndex($occupancy));
    }

    /**
     * Nomor tagihan dengan format INV-YYYYMM-XXXX, sama seperti yang dipakai
     * pada pembatalan dan penerbitan ulang tagihan.
     */
    public function generateNumber(CarbonImmutable $periodStart): string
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

    /** Indeks periode dari tanggal mulai tertentu. */
    private function indexOf(Occupancy $occupancy, mixed $periodStart): int
    {
        $target = CarbonImmutable::instance($periodStart)->startOfDay();
        $months = (int) $occupancy->next_period_months;
        $anchor = CarbonImmutable::instance($occupancy->start_date)->startOfDay();

        // Perkiraan awal dari selisih bulan, lalu dikoreksi karena tanggal
        // hasil perhitungan bisa berbeda setelah bulan pendek.
        $index = max(0, (int) floor($anchor->diffInMonths($target) / $months));

        foreach ([$index - 1, $index, $index + 1, $index + 2] as $candidate) {
            if ($candidate >= 0 && $this->periodStart($occupancy, $candidate)->equalTo($target)) {
                return $candidate;
            }
        }

        return $index;
    }
}
