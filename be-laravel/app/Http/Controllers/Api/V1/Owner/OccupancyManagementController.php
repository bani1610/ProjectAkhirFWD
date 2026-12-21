<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Occupancy;
use App\Models\Room;
use App\Models\Reservation;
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

            $creditBalance = (int) $current->rent_credit_balance;

            $current->update([
                'end_date' => $moveDate,
                'status' => Occupancy::STATUS_MOVED,
                'rent_credit_balance' => 0,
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
                'deposit_amount' => 0,
                'rent_credit_balance' => $creditBalance,
                'deposit_status' => 'pending',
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
        // Reservasi dari mantan penyewa memakai akun lamanya, bukan membuat akun baru.
        $returning = null;
        if ($request->filled('reservation_id') && ! $request->filled('user_id')) {
            $booked = Reservation::find($request->input('reservation_id'));
            if ($booked !== null && $request->input('phone', $booked->guest_phone) === $booked->guest_phone) {
                $returning = User::returningTenant($booked->guest_phone, $booked->guest_name);
                $returning && $request->merge(['user_id' => $returning->id]);
            }
        }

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
            'reservation_id' => ['sometimes', 'required', 'integer', 'exists:reservations,id'],
            'photo' => [
                'sometimes',
                'file',
                'max:'.(int) config('kostkuy.upload.max_kilobytes'),
                'mimes:'.implode(',', config('kostkuy.upload.image_mimes')),
            ],
        ]);

        $temporaryPassword = null;

        $occupancy = DB::transaction(function () use ($validated, $invoices, $newTenant, $returning, &$temporaryPassword) {
            $reservation = null;
            if (isset($validated['reservation_id'])) {
                $reservation = Reservation::query()
                    ->whereKey($validated['reservation_id'])
                    ->lockForUpdate()
                    ->firstOrFail();

                if (
                    (! $newTenant && $returning === null) ||
                    $reservation->status !== Reservation::STATUS_PAID ||
                    (int) $reservation->room_id !== (int) $validated['room_id']
                ) {
                    return null;
                }
            }

            // Kunci kamar lebih dulu agar konflik kamar tidak meninggalkan akun yatim.
            $room = Room::whereKey($validated['room_id'])
                ->lockForUpdate()
                ->firstOrFail();

            if (
                ($reservation === null && $room->status !== Room::STATUS_VACANT) ||
                ($reservation !== null && $room->status !== Room::STATUS_RESERVED)
            ) {
                return null;
            }

            if ($newTenant) {
                if ($reservation !== null) {
                    // Nama dikunci dari pemesan; nomor boleh dikoreksi pemilik (salah ketik / bentrok akun lama).
                    $validated['name'] = $reservation->guest_name;
                    $reservation->guest_phone = $validated['phone'];
                }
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
                'start_date' => $reservation?->start_date ?? $validated['start_date'],
                'next_period_months' => $reservation?->period_months ?? $validated['next_period_months'],
                'deposit_amount' => 0,
                'rent_credit_balance' => $reservation?->dp_amount ?? 0,
                'deposit_status' => 'pending',
                'status' => Occupancy::STATUS_ACTIVE,
            ]);

            $room->update([
                'status' => Room::STATUS_OCCUPIED,
            ]);

            // Tagihan pertama terbit bersamaan dengan penempatan, di dalam
            // transaksi yang sama (API Specification 5.5).
            $invoices->issueFirst($occupancy);
            if ($reservation !== null) {
                $reservation->update([
                    'status' => Reservation::STATUS_PLACED,
                    'occupancy_id' => $occupancy->id,
                ]);
            }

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
            'credit_action' => ['nullable', 'in:refund,forfeit'],
        ]);

        $result = DB::transaction(function () use ($occupancy, $validated, $request) {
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

            // Sisa saldo sewa harus diputuskan saat keluar, supaya uang penyewa tidak menggantung tanpa catatan.
            $credit = (int) $current->rent_credit_balance;
            if ($credit > 0) {
                if (! isset($validated['credit_action'])) {
                    throw new ApiException(
                        'Penyewa masih punya saldo sewa. Pilih dikembalikan atau hangus sebelum mengakhiri sewa.',
                        409,
                        'CREDIT_BALANCE_REMAINING',
                        [],
                        ['rent_credit_balance' => $credit],
                    );
                }

                $current->depositTransactions()->create([
                    'type' => $validated['credit_action'] === 'refund' ? 'refunded' : 'forfeited',
                    'amount' => $credit,
                    'note' => 'Sisa saldo sewa saat penyewa keluar.',
                    'recorded_by' => $request->user()->id,
                    'transaction_date' => $validated['end_date'],
                ]);
                $current->rent_credit_balance = 0;
            }

            $current->update([
                'end_date' => $validated['end_date'],
                'status' => Occupancy::STATUS_ENDED,
                'note' => $validated['note'] ?? $current->note,
                'rent_credit_balance' => $current->rent_credit_balance,
            ]);

            if ($room->status === Room::STATUS_OCCUPIED) {
                $room->update([
                    'status' => Room::STATUS_VACANT,
                ]);
            }

            // Penyewa yang keluar tidak boleh masuk lagi sampai pemilik mengaktifkan akunnya.
            $tenant = User::findOrFail($current->user_id);
            $tenant->update(['is_active' => false]);
            $tenant->tokens()->delete();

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

}
