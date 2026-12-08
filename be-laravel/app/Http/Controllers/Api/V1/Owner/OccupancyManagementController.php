<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\DepositTransaction;
use App\Models\Occupancy;
use App\Models\Room;
use App\Models\User;
use App\Services\ImageStorageService;
use App\Services\InvoiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Carbon\Carbon;

class OccupancyManagementController extends Controller
{

    /**
    * Menampilkan riwayat hunian.
    */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'user_id' => ['sometimes', 'integer', 'exists:users,id'],
        ]);

        $query = Occupancy::with([
            'user:id,name,phone',
            'user.tenantProfile:id,user_id,occupation,emergency_name,emergency_relation,emergency_phone',
            'room:id,number,floor,status',
        ])->latest('start_date');

        if (isset($validated['user_id'])) {
            $query->where('user_id', $validated['user_id']);
        }

        $occupancies = $query->paginate(15);

        return ApiResponse::success(
            $occupancies,
            'Riwayat hunian berhasil diambil.'
        );
    }

    /**
    * Memindahkan tenant ke kamar lain.
    */
    public function move(Request $request, Occupancy $occupancy): JsonResponse
    {
        $validated = $request->validate([
            'room_id' => ['required', 'integer', 'exists:rooms,id'],
            'start_date' => ['required', 'date_format:Y-m-d'],
            'next_period_months' => [
                'sometimes',
                'integer',
                Rule::in([1, 6, 12]),
            ],
            'note' => ['nullable', 'string'],
        ]);

        $newOccupancy = DB::transaction(function () use ($occupancy, $validated) {
            $current = Occupancy::whereKey($occupancy->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($current->status !== Occupancy::STATUS_ACTIVE) {
                return null;
            }

            if (Carbon::parse($validated['start_date'])->lt($current->start_date)) {
                return null;
            }

            $currentRoom = Room::whereKey($current->room_id)
                ->lockForUpdate()
                ->firstOrFail();

            $newRoom = Room::whereKey($validated['room_id'])
                ->lockForUpdate()
                ->firstOrFail();

            if (
                $newRoom->id === $currentRoom->id ||
                $newRoom->status !== Room::STATUS_VACANT
            ) {
                return null;
            }

            $moveDate = $validated['start_date'];

            $current->update([
                'end_date' => $moveDate,
                'status' => Occupancy::STATUS_MOVED,
            ]);

            $currentRoom->update([
                'status' => Room::STATUS_VACANT,
            ]);

            $newOccupancy = Occupancy::create([
                'user_id' => $current->user_id,
                'room_id' => $newRoom->id,
                'start_date' => $moveDate,
                'next_period_months' => $validated['next_period_months']
                    ?? $current->next_period_months,
                'deposit_amount' => $current->deposit_amount,
                'deposit_status' => $current->deposit_status,
                'deposit_note' => $current->deposit_note,
                'note' => $validated['note'] ?? null,
                'status' => Occupancy::STATUS_ACTIVE,
            ]);

            $newRoom->update([
                'status' => Room::STATUS_OCCUPIED,
            ]);

            return $newOccupancy;
        });

        if (!$newOccupancy) {
            return ApiResponse::error(
                'Occupancy tidak aktif, atau kamar tujuan tidak tersedia.',
                409,
                'OCCUPANCY_MOVE_CONFLICT'
            );
        }

        $newOccupancy->load([
            'user:id,name,phone',
            'room:id,number,floor,status',
        ]);

        return ApiResponse::success(
            $newOccupancy,
            'Tenant berhasil dipindahkan ke kamar baru.',
            201
        );
    }

    /**
     * Menempatkan tenant ke kamar.
     */
    public function store(Request $request, InvoiceService $invoices, ImageStorageService $storage): JsonResponse
    {
        // Penyewa lama lewat user_id, atau akun baru dibuat sekaligus (onboarding).
        $newTenant = ! $request->filled('user_id');
        $tenantRules = $newTenant ? User::NEW_TENANT_RULES : [];

        $validated = $request->validate($tenantRules + [
            'user_id' => [$newTenant ? 'prohibited' : 'required', 'integer', 'exists:users,id'],
            'room_id' => ['required', 'integer', 'exists:rooms,id'],
            'start_date' => ['required', 'date'],
            'next_period_months' => [
                'required',
                'integer',
                Rule::in([1, 6, 12]),
            ],
            'deposit_amount' => ['sometimes', 'integer', 'min:0'],
            'deposit_status' => [
                'sometimes',
                Rule::in(['pending', 'received']),
            ],
            'deposit_note' => ['nullable', 'string'],
            'photo' => [
                'sometimes',
                'file',
                'max:'.(int) config('kostkuy.upload.max_kilobytes'),
                'mimes:'.implode(',', config('kostkuy.upload.image_mimes')),
            ],
        ]);

        $temporaryPassword = null;

        $occupancy = DB::transaction(function () use ($validated, $invoices, $newTenant, &$temporaryPassword) {
            // Kunci kamar lebih dulu agar konflik kamar tidak meninggalkan akun yatim.
            $room = Room::whereKey($validated['room_id'])
                ->lockForUpdate()
                ->firstOrFail();

            if ($room->status !== Room::STATUS_VACANT) {
                return null;
            }

            if ($newTenant) {
                [$tenant, $temporaryPassword] = User::createTenant($validated);
            } else {
                // Kunci data tenant agar tidak ditempatkan dua kali bersamaan.
                $tenant = User::tenants()
                    ->whereKey($validated['user_id'])
                    ->lockForUpdate()
                    ->firstOrFail();

                if (!$tenant->is_active || $tenant->activeOccupancy()->exists()) {
                    return null;
                }
            }

            $occupancy = Occupancy::create([
                'user_id' => $tenant->id,
                'room_id' => $room->id,
                'start_date' => $validated['start_date'],
                'next_period_months' => $validated['next_period_months'],
                'deposit_amount' => $validated['deposit_amount'] ?? 0,
                'deposit_status' => $validated['deposit_status'] ?? 'pending',
                'deposit_note' => $validated['deposit_note'] ?? null,
                'status' => Occupancy::STATUS_ACTIVE,
            ]);

            $room->update([
                'status' => Room::STATUS_OCCUPIED,
            ]);

            // Tagihan pertama terbit bersamaan dengan penempatan, di dalam
            // transaksi yang sama (API Specification 5.5).
            $invoices->issueFirst($occupancy);

            return $occupancy;
        });

        if (!$occupancy) {
            return ApiResponse::error(
                'Tenant tidak aktif, sudah memiliki hunian aktif, atau kamar tidak tersedia.',
                409,
                'OCCUPANCY_CONFLICT'
            );
        }

        // Foto disimpan setelah transaksi berhasil agar tidak ada berkas yatim.
        if ($request->hasFile('photo')) {
            $occupancy->user->update([
                'photo_path' => $storage->storeImage($request->file('photo'), 'tenants'),
            ]);
        }

        $occupancy->load([
            'user:id,name,phone',
            'room:id,number,floor,status',
            'invoices',
        ]);

        $data = $occupancy->toArray();

        // Password sementara hanya ditampilkan sekali, saat pemilik tidak mengisinya sendiri.
        if ($newTenant && ! isset($validated['password'])) {
            $data['temporary_password'] = $temporaryPassword;
        }

        return ApiResponse::success(
            $data,
            'Tenant berhasil ditempatkan ke kamar dan tagihan pertama diterbitkan.',
            201
        );
    }

    /**
    * Memproses tenant keluar dari kamar.
    */
    public function checkout(Request $request, Occupancy $occupancy): JsonResponse
    {
        $validated = $request->validate([
            'end_date' => ['required', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string'],
        ]);

        $result = DB::transaction(function () use ($occupancy, $validated) {
            $current = Occupancy::whereKey($occupancy->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($current->status !== Occupancy::STATUS_ACTIVE) {
                return null;
            }

            if (Carbon::parse($validated['end_date'])->lt($current->start_date)) {
                return null;
            }

            $room = Room::whereKey($current->room_id)
                ->lockForUpdate()
                ->firstOrFail();

            $current->update([
                'end_date' => $validated['end_date'],
                'status' => Occupancy::STATUS_ENDED,
                'note' => $validated['note'] ?? $current->note,
            ]);

            if ($room->status === Room::STATUS_OCCUPIED) {
                $room->update([
                    'status' => Room::STATUS_VACANT,
                ]);
            }

            return $current;
        });

        if (!$result) {
            return ApiResponse::error(
                'Occupancy tidak aktif atau tanggal keluar tidak valid.',
                409,
                'OCCUPANCY_CHECKOUT_CONFLICT'
            );
        }

        $result->load([
            'user:id,name,phone',
            'room:id,number,floor,status',
        ]);

        return ApiResponse::success(
            $result,
            'Tenant berhasil keluar dari kamar.'
        );
    }

    /**
     * Detail hunian beserta tagihan dan transaksi deposit.
     */
    public function show(Occupancy $occupancy): JsonResponse
    {
        $occupancy->load([
            'user:id,name,phone',
            'room:id,number,floor,room_type_id',
            'room.roomType:id,name',
            'invoices' => fn ($q) => $q->orderByDesc('period_start'),
            'depositTransactions' => fn ($q) => $q->latest('transaction_date'),
        ]);

        return ApiResponse::success($occupancy, 'Detail hunian berhasil diambil.');
    }

    /**
     * Daftar transaksi deposit satu hunian (API Specification 4.6).
     */
    public function deposits(Occupancy $occupancy): JsonResponse
    {
        return ApiResponse::success(
            $occupancy->depositTransactions()->latest('transaction_date')->latest('id')->get(),
            'Transaksi deposit berhasil diambil.'
        );
    }

    /**
     * Mencatat transaksi deposit. Hanya pencatatan: tidak ada pemotongan
     * tunggakan atau perhitungan sisa otomatis (keputusan stakeholder belum ada).
     */
    public function storeDeposit(Request $request, Occupancy $occupancy): JsonResponse
    {
        $validated = $request->validate([
            'type' => ['required', Rule::in(DepositTransaction::TYPES)],
            'amount' => ['required', 'integer', 'min:1'],
            'transaction_date' => ['required', 'date_format:Y-m-d'],
            'note' => [Rule::requiredIf(in_array($request->input('type'), ['deducted', 'forfeited'], true)), 'nullable', 'string'],
        ]);

        $transaction = DB::transaction(function () use ($occupancy, $validated, $request) {
            $transaction = $occupancy->depositTransactions()->create($validated + [
                'recorded_by' => $request->user()->id,
            ]);

            // Status deposit pada hunian mengikuti transaksi terakhir.
            $occupancy->update(['deposit_status' => $validated['type']]);

            return $transaction;
        });

        return ApiResponse::success($transaction, 'Transaksi deposit berhasil dicatat.', 201);
    }

    /**
    * Memperbarui catatan deposit tenant.
    */
    public function updateDeposit(Request $request, Occupancy $occupancy): JsonResponse
    {
        $validated = $request->validate([
            'deposit_amount' => ['sometimes', 'required', 'integer', 'min:0'],
            'deposit_status' => [
                'sometimes',
                'required',
                Rule::in([
                    'pending',
                    'received',
                    'refunded',
                    'deducted',
                    'forfeited',
                ]),
            ],
            'deposit_note' => ['sometimes', 'nullable', 'string'],
        ]);

        if (empty($validated)) {
            return ApiResponse::error(
                'Minimal satu data deposit harus dikirim.',
                422,
                'DEPOSIT_DATA_REQUIRED'
            );
        }

        $occupancy->update($validated);

        return ApiResponse::success(
            $occupancy->fresh(),
            'Data deposit berhasil diperbarui.'
        );
    }
}
