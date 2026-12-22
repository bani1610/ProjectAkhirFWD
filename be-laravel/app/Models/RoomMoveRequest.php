<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RoomMoveRequest extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'user_id',
        'occupancy_id',
        'target_room_id',
        'move_date',
        'reason',
        'status',
        'reject_reason',
        'decided_by',
        'decided_at',
    ];

    protected function casts(): array
    {
        return [
            'move_date' => 'date:Y-m-d',
            'decided_at' => 'datetime',
        ];
    }

    /** Pengajuan yang menunggu gugur saat hunian berubah lewat jalur lain (pindah langsung, checkout). */
    public static function cancelPendingFor(int $occupancyId): void
    {
        static::query()
            ->where('occupancy_id', $occupancyId)
            ->where('status', self::STATUS_PENDING)
            ->update([
                'status' => self::STATUS_CANCELLED,
                'reject_reason' => 'Hunian berubah sebelum pengajuan diputuskan.',
                'decided_at' => now(),
            ]);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function occupancy(): BelongsTo
    {
        return $this->belongsTo(Occupancy::class);
    }

    public function targetRoom(): BelongsTo
    {
        return $this->belongsTo(Room::class, 'target_room_id');
    }

    public function decider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'decided_by');
    }
}
