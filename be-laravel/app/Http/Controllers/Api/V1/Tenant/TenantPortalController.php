<?php

namespace App\Http\Controllers\Api\V1\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Complaint;
use App\Models\Facility;
use App\Models\Invoice;
use App\Models\Occupancy;
use App\Models\Payment;
use App\Models\Setting;
use App\Services\ImageStorageService;
use App\Services\InvoiceService;
use App\Services\InvoiceStatusService;
use App\Services\Notifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Endpoint milik penyewa yang sedang login. Semua data diambil dari
 * $request->user(), jadi penyewa tidak bisa membaca data penyewa lain.
 */
class TenantPortalController extends Controller
{
    public function __construct(
        private readonly InvoiceService $invoices,
        private readonly ImageStorageService $storage,
        private readonly InvoiceStatusService $statuses,
    ) {}

    public function dashboard(Request $request): JsonResponse
    {
        $this->statuses->markOverdue();

        $user = $request->user();
        $occupancy = $this->activeOccupancy($request);

        $activeInvoice = $occupancy
            ? Invoice::query()
                ->whereIn('occupancy_id', $this->invoices->chain($occupancy)->pluck('id'))
                ->whereIn('status', [
                    Invoice::STATUS_OVERDUE,
                    Invoice::STATUS_UNPAID,
                    Invoice::STATUS_PENDING,
                ])
                ->with('payments')
                ->orderBy('due_date')
                ->first()
            : null;

        if ($activeInvoice !== null) {
            $approvedAmount = $activeInvoice->payments
                ->where('status', Payment::STATUS_APPROVED)
                ->sum('amount');
            $activeInvoice->setAttribute(
                'outstanding_amount',
                max(0, (int) $activeInvoice->amount - (int) $approvedAmount),
            );
        }

        $prices = $occupancy?->room?->roomType
            ? $occupancy->room->roomType->prices()
                ->orderBy('period_months')
                ->get(['period_months', 'price'])
                ->map(fn ($price) => [
                    'period_months' => (int) $price->period_months,
                    'price' => (int) $price->price,
                ])
                ->all()
            : [];

        $openComplaints = Complaint::query()
            ->where('user_id', $user->id)
            ->where('status', '!=', 'confirmed')
            ->count();

        return ApiResponse::success([
            'user' => ['name' => $user->name],
            'occupancy' => $occupancy ? $this->occupancyPayload($occupancy) : null,
            'prices' => $prices,
            'open_complaints_count' => $openComplaints,
            'active_invoice' => $activeInvoice ? [
                'number' => $activeInvoice->number,
                'period_start' => $activeInvoice->period_start?->toDateString(),
                'period_end' => $activeInvoice->period_end?->toDateString(),
                'period_months' => $activeInvoice->period_months,
                'amount' => $activeInvoice->amount,
                'outstanding_amount' => $activeInvoice->outstanding_amount,
                'due_date' => $activeInvoice->due_date?->toDateString(),
                'status' => $activeInvoice->status,
            ] : null,
            'bank' => [
                'bank_name' => Setting::get('bank_name'),
                'bank_account_number' => Setting::get('bank_account_number'),
                'bank_account_name' => Setting::get('bank_account_name'),
            ],
        ], 'Dashboard penyewa berhasil diambil.');
    }

    public function room(Request $request): JsonResponse
    {
        $occupancy = $this->activeOccupancy($request);

        if (!$occupancy) {
            return ApiResponse::error('Anda belum memiliki hunian aktif.', 404, 'NO_ACTIVE_OCCUPANCY');
        }

        $roomFacilities = $occupancy->room->roomFacilities()
            ->with('facility:id,name')
            ->get()
            ->map(fn ($rf) => [
                'id' => $rf->id,
                'name' => $rf->facility?->name,
                'condition_status' => $rf->condition_status,
                'note' => $rf->note,
                'photo_url' => $rf->photo_path ? $this->storage->signedUrl('room-facility-photo', $rf->id) : null,
                'recorded_at' => $rf->recorded_at,
            ]);

        return ApiResponse::success([
            'occupancy' => $this->occupancyPayload($occupancy),
            'room_facilities' => $roomFacilities,
            'shared_facilities' => Facility::where('scope', Facility::SCOPE_SHARED)
                ->orderBy('name')
                ->get(['id', 'name']),
            'kost_rules' => Setting::get('kost_rules', ''),
        ], 'Detail kamar berhasil diambil.');
    }

    public function showProfile(Request $request): JsonResponse
    {
        $user = $request->user()->load('tenantProfile');

        return ApiResponse::success($this->profilePayload($user), 'Profil berhasil diambil.');
    }

    /**
     * Penyewa hanya boleh mengubah pekerjaan dan kontak darurat.
     * Nama dan nomor HP diubah oleh pemilik (PRD 4.3).
     */
    public function updateProfile(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'occupation' => ['required', 'string', 'max:100'],
            'emergency_name' => ['required', 'string', 'max:100'],
            'emergency_relation' => ['required', 'string', 'max:50'],
            'emergency_phone' => ['required', 'string', 'max:20'],
        ]);

        $user = $request->user();
        $user->tenantProfile()->updateOrCreate(['user_id' => $user->id], $validated);

        return ApiResponse::success(
            $this->profilePayload($user->load('tenantProfile')),
            'Profil berhasil diperbarui.'
        );
    }

    public function updateNextPeriod(Request $request, Notifier $notifier): JsonResponse
    {
        $validated = $request->validate([
            'next_period_months' => ['required', 'integer', Rule::in([1, 6, 12])],
        ]);

        $occupancy = $this->activeOccupancy($request);

        if (!$occupancy) {
            return ApiResponse::error('Anda belum memiliki hunian aktif.', 404, 'NO_ACTIVE_OCCUPANCY');
        }

        $months = (int) $validated['next_period_months'];

        // Tanpa harga untuk periode ini, tagihan berikutnya gagal diterbitkan.
        if ($occupancy->room?->roomType?->priceFor($months) === null) {
            return ApiResponse::error(
                'Harga sewa '.$months.' bulan belum diatur untuk tipe kamar Anda. Hubungi pemilik kost.',
                422,
                'ROOM_TYPE_PRICE_MISSING',
            );
        }

        $previous = (int) $occupancy->next_period_months;
        $occupancy->update($validated);

        if ($previous !== $months) {
            $notifier->toOwners(
                'occupancy_period',
                "{$request->user()->name} memilih sewa {$months} bulan",
                "Kamar {$occupancy->room->number}: tagihan berikutnya memakai paket {$months} bulan (sebelumnya {$previous} bulan).",
                null,
                ['occupancy_id' => $occupancy->id],
            );
        }

        return ApiResponse::success(
            ['next_period_months' => $occupancy->next_period_months],
            'Pilihan periode bayar berikutnya berhasil disimpan.'
        );
    }


    private function activeOccupancy(Request $request): ?Occupancy
    {
        return $request->user()->activeOccupancy()->with('room.roomType')->first();
    }

    private function occupancyPayload(Occupancy $occupancy): array
    {
        $paidUntil = $this->invoices->activeUntil($occupancy);

        return [
            'start_date' => $occupancy->start_date?->toDateString(),
            'active_until' => $paidUntil,
            'paid_until' => $paidUntil,
            'current_period_end' => $this->invoices->currentPeriodEnd($occupancy),
            'next_period_months' => $occupancy->next_period_months,
            'rent_credit_balance' => $occupancy->rent_credit_balance,
            'room' => [
                'number' => $occupancy->room->number,
                'floor' => $occupancy->room->floor,
                'type_name' => $occupancy->room->roomType?->name,
            ],
        ];
    }

    private function profilePayload($user): array
    {
        $profile = $user->tenantProfile;

        return [
            'name' => $user->name,
            'phone' => $user->phone,
            'occupation' => $profile?->occupation,
            'emergency_name' => $profile?->emergency_name,
            'emergency_relation' => $profile?->emergency_relation,
            'emergency_phone' => $profile?->emergency_phone,
        ];
    }
}
