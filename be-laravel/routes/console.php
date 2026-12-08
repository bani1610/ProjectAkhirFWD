<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
use App\Models\Reservation;
use App\Models\Room;
use Illuminate\Support\Facades\DB;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
|--------------------------------------------------------------------------
| Penjadwalan (Laravel Scheduler)
|--------------------------------------------------------------------------
|
| Scheduler sudah aktif dan berjalan setiap hari pada jam yang diatur di
| config/kostkuy.php (bawaan 07.00 Asia/Jakarta, sesuai PRD bagian 6).
|
| Saat ini hanya berisi command heartbeat sebagai bukti bahwa penjadwalan
| benar-benar berjalan. Tugas berkala yang sesungguhnya didaftarkan di sini
| pada tugasnya masing-masing, dengan pola yang sama.
|
| Produksi memerlukan satu baris cron:
|
|   * * * * * cd /path/be-laravel && php artisan schedule:run >> /dev/null 2>&1
|
*/

Schedule::command('kostkuy:heartbeat')
    ->dailyAt(config('kostkuy.scheduler.daily_at'))
    ->timezone(config('kostkuy.scheduler.timezone'))
    ->withoutOverlapping()
    ->onOneServer()
    ->description('Bukti scheduler berjalan');

// H-14: tagihan periode berikutnya terbit (PRD bagian 6).
Schedule::command('billing:issue-invoices')
    ->dailyAt(config('kostkuy.scheduler.daily_at'))
    ->timezone(config('kostkuy.scheduler.timezone'))
    ->withoutOverlapping()
    ->onOneServer()
    ->description('Penerbitan tagihan periode berikutnya');

// Tagihan yang melewati jatuh tempo ditandai Terlambat (PRD bagian 6).
Schedule::command('billing:mark-overdue')
    ->dailyAt(config('kostkuy.scheduler.daily_at'))
    ->timezone(config('kostkuy.scheduler.timezone'))
    ->withoutOverlapping()
    ->onOneServer()
    ->description('Penandaan tagihan terlambat');

// Pengingat H-21, H-7/H-3/H-0, dan terlambat. Dijalankan setelah mark-overdue.
Schedule::command('billing:send-reminders')
    ->dailyAt(config('kostkuy.scheduler.daily_at'))
    ->timezone(config('kostkuy.scheduler.timezone'))
    ->withoutOverlapping()
    ->onOneServer()
    ->description('Pengingat tagihan');

// Keluhan Selesai tanpa respons 3 hari kalender menjadi Dikonfirmasi (SRS-FR-CMP-03).
Schedule::command('complaints:auto-confirm')
    ->dailyAt(config('kostkuy.scheduler.daily_at'))
    ->timezone(config('kostkuy.scheduler.timezone'))
    ->withoutOverlapping()
    ->onOneServer()
    ->description('Konfirmasi otomatis keluhan');

Artisan::command('reservations:expire-pending', function (): void {
    $ids = Reservation::query()
        ->where('status', Reservation::STATUS_PENDING_PAYMENT)
        ->where('expires_at', '<=', now())
        ->pluck('id');

    foreach ($ids as $id) {
        DB::transaction(function () use ($id): void {
            $reservation = Reservation::query()->whereKey($id)->lockForUpdate()->first();
            if (
                $reservation === null ||
                $reservation->status !== Reservation::STATUS_PENDING_PAYMENT ||
                $reservation->expires_at->isFuture()
            ) {
                return;
            }

            $reservation->update(['status' => Reservation::STATUS_EXPIRED]);
            Room::query()
                ->whereKey($reservation->room_id)
                ->where('status', Room::STATUS_RESERVED)
                ->update(['status' => Room::STATUS_VACANT]);
        });
    }

    $this->info("Expired {$ids->count()} pending reservations.");
})->purpose('Release rooms for unpaid reservations after their payment deadline');

Schedule::command('reservations:expire-pending')
    ->everyMinute()
    ->withoutOverlapping()
    ->description('Expire unpaid room reservations');
