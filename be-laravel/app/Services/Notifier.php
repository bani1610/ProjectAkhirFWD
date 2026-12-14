<?php

namespace App\Services;

use App\Models\AppNotification;
use App\Models\User;

/**
 * Pembuat notifikasi dalam aplikasi (SRS-FR-NOTIF-01).
 *
 * Isi $eventKey untuk event yang bisa terpicu berulang (scheduler, retry):
 * notifikasi dengan kunci yang sama untuk pengguna yang sama hanya dibuat sekali.
 * Contoh pemakaian dari fitur lain:
 *   $notifier->send($ownerId, 'payment_uploaded', 'Bukti transfer masuk', '...', "payment-uploaded:{$payment->id}");
 */
class Notifier
{
    /**
     * @param  array<string, mixed>  $data  konteks entitas untuk deep link
     */
    public function send(
        int $userId,
        string $type,
        string $title,
        string $body,
        ?string $eventKey = null,
        array $data = [],
    ): AppNotification {
        $values = [
            'type' => $type,
            'title' => $title,
            'body' => $body,
            'data' => $data === [] ? null : $data,
        ];

        if ($eventKey === null) {
            return AppNotification::create(['user_id' => $userId] + $values);
        }

        return AppNotification::createOrFirst(['user_id' => $userId, 'event_key' => $eventKey], $values);
    }

    /**
     * Kirim ke semua pemilik aktif.
     *
     * @param  array<string, mixed>  $data
     */
    public function toOwners(
        string $type,
        string $title,
        string $body,
        ?string $eventKey = null,
        array $data = [],
    ): void {
        User::query()
            ->where('role', User::ROLE_OWNER)
            ->where('is_active', true)
            ->pluck('id')
            ->each(fn (int $id) => $this->send($id, $type, $title, $body, $eventKey, $data));
    }

    public static function rupiah(int|float|string $amount): string
    {
        return 'Rp '.number_format((float) $amount, 0, ',', '.');
    }
}
