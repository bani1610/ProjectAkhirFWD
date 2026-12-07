<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Complaint;
use App\Models\Invoice;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Laporan pembayaran, tunggakan, dan perbaikan beserta ekspornya
 * (API Specification 4.8, PRD F-DASH-04).
 */
class ReportController extends Controller
{
    private const TITLES = [
        'payments' => 'Laporan Pembayaran',
        'arrears' => 'Laporan Tunggakan',
        'repairs' => 'Laporan Biaya Perbaikan',
    ];

    public function payments(Request $request): JsonResponse
    {
        return $this->json('payments', $request);
    }

    public function arrears(Request $request): JsonResponse
    {
        return $this->json('arrears', $request);
    }

    public function repairs(Request $request): JsonResponse
    {
        return $this->json('repairs', $request);
    }

    /**
     * GET /owner/reports/{type}/export: CSV ber-BOM agar huruf terbaca benar di Excel.
     * shortcut: CSV, bukan .xlsx; ganti ke PhpSpreadsheet bila butuh format/rumus Excel.
     */
    public function export(Request $request, string $type): StreamedResponse|JsonResponse
    {
        if (! isset(self::TITLES[$type])) {
            return ApiResponse::error('Jenis laporan tidak dikenal.', 404, 'REPORT_NOT_FOUND');
        }

        $report = $this->build($type, ...$this->range($request));
        $filename = str_replace(' ', '_', self::TITLES[$type]).'_'.$report['from'].'_'.$report['to'].'.csv';

        return response()->streamDownload(function () use ($report) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, $report['columns']);
            foreach ($report['rows'] as $row) {
                fputcsv($out, array_values($row));
            }
            fputcsv($out, ['Total', ...array_fill(0, count($report['columns']) - 2, ''), $report['total']]);
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function json(string $type, Request $request): JsonResponse
    {
        return ApiResponse::success($this->build($type, ...$this->range($request)), self::TITLES[$type].' berhasil diambil.');
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} rentang tanggal, default bulan berjalan */
    private function range(Request $request): array
    {
        $validated = $request->validate([
            'from' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);

        $today = CarbonImmutable::today();

        return [
            isset($validated['from']) ? CarbonImmutable::parse($validated['from']) : $today->startOfMonth(),
            isset($validated['to']) ? CarbonImmutable::parse($validated['to']) : $today->endOfMonth()->startOfDay(),
        ];
    }

    private function build(string $type, CarbonImmutable $from, CarbonImmutable $to): array
    {
        [$columns, $rows] = match ($type) {
            'payments' => $this->paymentRows($from, $to),
            'arrears' => $this->arrearRows(),
            'repairs' => $this->repairRows($from, $to),
        };

        return [
            'type' => $type,
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'columns' => $columns,
            'rows' => $rows,
            'total' => array_sum(array_column($rows, 'amount')),
        ];
    }

    /** Pembayaran yang diterima dengan tanggal bayar di dalam rentang. */
    private function paymentRows(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = Payment::query()
            ->where('status', Payment::STATUS_APPROVED)
            ->whereBetween('paid_at', [$from->toDateString(), $to->toDateString()])
            ->with(['invoice.occupancy.user:id,name', 'invoice.occupancy.room:id,number'])
            ->orderBy('paid_at')
            ->get()
            ->map(fn (Payment $p) => [
                'paid_at' => $p->paid_at?->toDateString(),
                'invoice' => $p->invoice?->number,
                'tenant' => $p->invoice?->occupancy?->user?->name,
                'room' => $p->invoice?->occupancy?->room?->number,
                'period' => $p->invoice?->period_start?->toDateString().' s.d. '.$p->invoice?->period_end?->toDateString(),
                'method' => $p->method === 'cash' ? 'Tunai' : 'Transfer',
                'amount' => (int) $p->amount,
            ])
            ->all();

        return [['Tanggal Bayar', 'No. Tagihan', 'Penyewa', 'Kamar', 'Periode', 'Metode', 'Nominal'], $rows];
    }

    /** Tunggakan saat ini (tidak bergantung rentang tanggal). */
    private function arrearRows(): array
    {
        $today = CarbonImmutable::today();

        $rows = Invoice::query()
            ->where('status', Invoice::STATUS_OVERDUE)
            ->with(['occupancy.user:id,name,phone', 'occupancy.room:id,number'])
            ->orderBy('due_date')
            ->get()
            ->map(fn (Invoice $i) => [
                'invoice' => $i->number,
                'tenant' => $i->occupancy?->user?->name,
                'phone' => $i->occupancy?->user?->phone,
                'room' => $i->occupancy?->room?->number,
                'due_date' => $i->due_date->toDateString(),
                'days_late' => (int) $i->due_date->diffInDays($today),
                'amount' => (int) $i->amount,
            ])
            ->all();

        return [['No. Tagihan', 'Penyewa', 'No. HP', 'Kamar', 'Jatuh Tempo', 'Hari Terlambat', 'Nominal'], $rows];
    }

    /** Keluhan yang selesai diperbaiki di dalam rentang, beserta biayanya. */
    private function repairRows(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = Complaint::query()
            ->whereIn('status', ['resolved', 'confirmed'])
            ->whereBetween('resolved_at', [$from->startOfDay(), $to->endOfDay()])
            ->with(['room:id,number', 'facility:id,name'])
            ->orderBy('resolved_at')
            ->get()
            ->map(fn (Complaint $c) => [
                'resolved_at' => $c->resolved_at?->toDateString(),
                'room' => $c->room?->number,
                'facility' => $c->facility?->name ?? '-',
                'title' => $c->title,
                'root_cause' => $c->root_cause_category ?? '-',
                'action' => $c->action_taken ?? '-',
                'amount' => (int) $c->repair_cost,
            ])
            ->all();

        return [['Tanggal Selesai', 'Kamar', 'Fasilitas', 'Keluhan', 'Akar Masalah', 'Tindakan', 'Biaya'], $rows];
    }
}
