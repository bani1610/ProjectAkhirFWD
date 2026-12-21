<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\ApiException;
use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Reservation;
use App\Models\Room;
use App\Models\User;
use App\Services\Gateway\MidtransReconciler;
use App\Services\Gateway\MidtransService;
use App\Services\ReservationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ReservationController extends Controller
{
    public function __construct(
        private readonly MidtransService $midtrans,
        private readonly MidtransReconciler $reconciler,
        private readonly ReservationService $reservations,
    ) {}

    private const PHONE_TAKEN_MESSAGE = 'Nomor HP ini sudah terdaftar sebagai pengguna. Periksa kembali nomor yang Anda masukkan, atau hubungi pengelola kost.';

    /** Nomor sudah jadi akun dan bukan mantan penyewa yang sama (nama cocok). */
    private function phoneTaken(string $phone, string $name): bool
    {
        return User::where('phone', $phone)->exists() && User::returningTenant($phone, $name) === null;
    }

    /** Cek langsung saat tamu mengisi nomor, agar tahu bentrok sebelum DP dibayar. */
    public function checkPhone(Request $request): JsonResponse
    {
        $v = $request->validate([
            'phone' => ['required', 'string', 'regex:/^08[0-9]{8,13}$/'],
            'name' => ['nullable', 'string', 'max:100'],
        ]);

        $taken = $this->phoneTaken($v['phone'], $v['name'] ?? '');

        return ApiResponse::success(['available' => ! $taken], $taken ? self::PHONE_TAKEN_MESSAGE : 'Nomor HP dapat dipakai.');
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'room_id' => ['required', 'integer', 'exists:rooms,id'],
            'guest_name' => ['required', 'string', 'max:100'],
            'guest_phone' => ['required', 'string', 'max:20', 'regex:/^08[0-9]{8,13}$/'],
            'guest_email' => ['required', 'email:rfc', 'max:150'],
            'period_months' => ['required', 'integer', Rule::in([1, 6, 12])],
            'start_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today'],
        ], [
            'guest_phone.regex' => 'Nomor HP harus diawali 08 dan terdiri dari 10 sampai 15 digit.',
        ]);

        // Nomor yang sudah jadi akun akan membuat pembuatan akun penyewa gagal setelah DP dibayar (DP hangus), jadi tolak sebelum bayar.
        // Mantan penyewa dengan nama yang sama boleh memesan lagi; akunnya dipakai ulang saat penempatan.
        if ($this->phoneTaken($validated['guest_phone'], $validated['guest_name'])) {
            return ApiResponse::error(self::PHONE_TAKEN_MESSAGE, 409, 'PHONE_ALREADY_REGISTERED');
        }

        // Satu nomor HP satu reservasi menunggu bayar, agar satu orang tidak menahan banyak kamar.
        // shortcut: cek di luar lock, dua request bersamaan dari nomor yang sama bisa lolos; limiter per IP membatasinya.
        $hasPending = Reservation::query()
            ->where('guest_phone', $validated['guest_phone'])
            ->where('status', Reservation::STATUS_PENDING_PAYMENT)
            ->where('expires_at', '>', now())
            ->exists();

        if ($hasPending) {
            return ApiResponse::error(
                'Nomor HP ini masih punya reservasi yang menunggu pembayaran. Selesaikan atau tunggu sampai batas waktunya habis.',
                409,
                'RESERVATION_ALREADY_PENDING',
            );
        }

        $reservation = DB::transaction(function () use ($validated) {
            $room = Room::query()->whereKey($validated['room_id'])->lockForUpdate()->firstOrFail();

            if ($room->status !== Room::STATUS_VACANT) {
                return null;
            }

            $reservation = Reservation::create([
                'booking_code' => (string) Str::uuid(),
                'room_id' => $room->id,
                'guest_name' => $validated['guest_name'],
                'guest_phone' => $validated['guest_phone'],
                'guest_email' => $validated['guest_email'],
                'period_months' => $validated['period_months'],
                'start_date' => $validated['start_date'],
                'dp_amount' => Reservation::DP_AMOUNT,
                'gateway_reference' => 'RSV-'.Str::upper(Str::uuid()->toString()),
                'status' => Reservation::STATUS_PENDING_PAYMENT,
                'expires_at' => now()->addMinutes((int) config('midtrans.reservation_hold_minutes')),
            ]);

            $room->update(['status' => Room::STATUS_RESERVED]);

            return $reservation;
        });

        if ($reservation === null) {
            return ApiResponse::error(
                'Kamar ini baru saja dipesan atau tidak tersedia.',
                409,
                'ROOM_NOT_AVAILABLE',
            );
        }

        try {
            $snap = $this->midtrans->createReservationTransaction($reservation);
        } catch (ApiException $exception) {
            DB::transaction(function () use ($reservation): void {
                $locked = Reservation::query()->whereKey($reservation->id)->lockForUpdate()->first();
                if ($locked === null || $locked->status !== Reservation::STATUS_PENDING_PAYMENT) {
                    return;
                }

                $locked->update(['status' => Reservation::STATUS_EXPIRED]);
                Room::query()
                    ->whereKey($locked->room_id)
                    ->where('status', Room::STATUS_RESERVED)
                    ->update(['status' => Room::STATUS_VACANT]);
            });

            throw $exception;
        }

        return ApiResponse::success([
            'booking_code' => $reservation->booking_code,
            'dp_amount' => $reservation->dp_amount,
            'expires_at' => $reservation->expires_at,
            'token' => $snap['token'],
            'redirect_url' => $snap['redirect_url'],
            'client_key' => config('midtrans.client_key'),
            'snap_js_url' => config('midtrans.snap_url'),
        ], 'Reservasi dibuat. Selesaikan pembayaran DP untuk mengunci kamar.');
    }

    /**
     * Menyinkronkan status reservasi dengan Midtrans.
     *
     * Dipakai setelah Snap sukses di lingkungan yang tidak menerima webhook
     * (misalnya localhost). booking_code bersifat acak dan hanya diketahui
     * pemesan, sehingga aman dipakai sebagai kunci.
     */
    public function sync(string $bookingCode): JsonResponse
    {
        $reservation = Reservation::query()
            ->where('booking_code', $bookingCode)
            ->first();

        if ($reservation === null) {
            return ApiResponse::error('Reservasi tidak ditemukan.', 404, 'NOT_FOUND');
        }

        $result = $this->reconciler->syncReservation($reservation);
        $reservation->refresh();

        return ApiResponse::success([
            'booking_code' => $reservation->booking_code,
            'status' => $reservation->status,
            'paid' => $reservation->status === Reservation::STATUS_PAID,
            'expires_at' => $reservation->expires_at,
            'found' => $result['found'],
        ], $result['found']
            ? 'Status reservasi diperbarui.'
            : 'Transaksi belum ditemukan di Midtrans.');
    }

    /**
     * Tamu membatalkan reservasinya sendiri sebelum bayar (untuk mengubah data), kamar kembali kosong.
     * Ditolak bila Midtrans sudah punya transaksi (mis. VA dibuat) agar pembayaran susulan tidak hangus.
     */
    public function release(string $bookingCode): JsonResponse
    {
        $reservation = Reservation::query()->where('booking_code', $bookingCode)->first();

        if ($reservation === null) {
            return ApiResponse::error('Reservasi tidak ditemukan.', 404, 'NOT_FOUND');
        }

        $result = $this->reconciler->syncReservation($reservation);
        $reservation->refresh();

        // Sinkronisasi bisa sudah mengakhiri reservasi (mis. kartu ditolak bank); kamar sudah lepas, tidak ada yang perlu ditahan.
        if (in_array($reservation->status, [Reservation::STATUS_EXPIRED, Reservation::STATUS_CANCELLED], true)) {
            return ApiResponse::success(null, 'Reservasi sudah berakhir dan kamar dilepas. Silakan isi data lagi.');
        }

        if ($reservation->status !== Reservation::STATUS_PENDING_PAYMENT || $result['found']) {
            return ApiResponse::error(
                'Reservasi ini tidak bisa diubah karena pembayaran sudah dimulai atau selesai. Hubungi pemilik lewat WhatsApp.',
                409,
                'RESERVATION_NOT_RELEASABLE',
            );
        }

        DB::transaction(function () use ($reservation): void {
            $locked = Reservation::query()->whereKey($reservation->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== Reservation::STATUS_PENDING_PAYMENT) {
                return;
            }

            $locked->update(['status' => Reservation::STATUS_CANCELLED]);
            Room::query()->whereKey($locked->room_id)->where('status', Room::STATUS_RESERVED)->update(['status' => Room::STATUS_VACANT]);
        });

        return ApiResponse::success(null, 'Reservasi dibatalkan. Silakan isi data lagi.');
    }

    public function ownerIndex(): JsonResponse
    {
        // Lepaskan kamar yang hold-nya sudah lewat walau scheduler belum jalan.
        $this->reservations->expirePending();

        $reservations = Reservation::query()
            ->with(['room:id,number,floor,room_type_id', 'room.roomType:id,name'])
            ->whereIn('status', [
                Reservation::STATUS_PENDING_PAYMENT,
                Reservation::STATUS_PAID,
                Reservation::STATUS_PAYMENT_CONFLICT,
            ])
            ->orderByRaw("CASE WHEN status = 'paid' THEN 0 ELSE 1 END")
            ->orderByDesc('created_at')
            ->get();

        return ApiResponse::success($reservations, 'Daftar reservasi berhasil diambil.');
    }

    public function cancel(Request $request, Reservation $reservation): JsonResponse
    {
        $validated = $request->validate([
            'dp_action' => ['nullable', 'in:refund,forfeit'],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        // Reservasi berbayar tidak boleh batal tanpa keputusan eksplisit soal DP-nya,
        // agar penghuni tidak kehilangan DP karena pemilik salah menekan tombol.
        $error = null;

        $outcome = DB::transaction(function () use ($request, $reservation, $validated, &$error): ?string {
            $locked = Reservation::query()->whereKey($reservation->id)->lockForUpdate()->firstOrFail();

            if (! in_array($locked->status, [Reservation::STATUS_PENDING_PAYMENT, Reservation::STATUS_PAID], true)) {
                $error = ['Reservasi ini tidak dapat dibatalkan pada status saat ini.', 409, 'RESERVATION_NOT_CANCELLABLE'];

                return null;
            }

            $paid = $locked->status === Reservation::STATUS_PAID;
            $action = $validated['dp_action'] ?? null;
            $reason = trim($validated['reason'] ?? '');

            if ($paid && $action === null) {
                $error = ['Pilih nasib DP: kembalikan (refund) atau hanguskan (forfeit).', 422, 'DP_ACTION_REQUIRED'];

                return null;
            }

            if ($paid && $action === 'forfeit' && $reason === '') {
                $error = ['Alasan wajib diisi bila DP dihanguskan.', 422, 'FORFEIT_REASON_REQUIRED'];

                return null;
            }

            $room = Room::query()->whereKey($locked->room_id)->lockForUpdate()->firstOrFail();

            $locked->update([
                'status' => Reservation::STATUS_CANCELLED,
                'cancelled_by' => $request->user()->id,
                'dp_outcome' => $paid ? ($action === 'refund' ? 'refunded' : 'forfeited') : null,
                'cancel_reason' => $reason !== '' ? $reason : null,
            ]);

            if ($room->status === Room::STATUS_RESERVED) {
                $room->update(['status' => Room::STATUS_VACANT]);
            }

            return $paid ? $locked->dp_outcome : '';
        });

        if ($error !== null) {
            return ApiResponse::error(...$error);
        }

        return ApiResponse::success(
            $reservation->fresh(),
            match ($outcome) {
                'refunded' => 'Reservasi dibatalkan. Kembalikan DP ke calon penyewa.',
                'forfeited' => 'Reservasi dibatalkan. DP dihanguskan dengan alasan yang tercatat.',
                default => 'Reservasi dibatalkan dan kamar kembali tersedia.',
            },
        );
    }

    /**
     * Menutup reservasi payment_conflict setelah pemilik mengembalikan DP secara manual.
     * Kamar tidak disentuh: pada status ini kamar bisa sudah dipakai orang lain.
     */
    public function resolveConflict(Request $request, Reservation $reservation): JsonResponse
    {
        $resolved = DB::transaction(function () use ($request, $reservation): bool {
            $locked = Reservation::query()->whereKey($reservation->id)->lockForUpdate()->firstOrFail();

            if ($locked->status !== Reservation::STATUS_PAYMENT_CONFLICT) {
                return false;
            }

            $locked->update([
                'status' => Reservation::STATUS_CANCELLED,
                'cancelled_by' => $request->user()->id,
            ]);

            return true;
        });

        if (! $resolved) {
            return ApiResponse::error(
                'Hanya reservasi dengan status payment_conflict yang dapat diselesaikan.',
                409,
                'RESERVATION_NOT_IN_CONFLICT',
            );
        }

        return ApiResponse::success($reservation->fresh(), 'Konflik pembayaran ditutup. Pastikan DP sudah dikembalikan ke calon penyewa.');
    }
}
