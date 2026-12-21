<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Reservation extends Model
{
    public const DP_AMOUNT = 500000;

    public const STATUS_PENDING_PAYMENT = 'pending_payment';
    public const STATUS_PAID = 'paid';
    public const STATUS_PLACED = 'placed';
    public const STATUS_CANCELLED = 'cancelled';
    public const STATUS_EXPIRED = 'expired';
    public const STATUS_PAYMENT_CONFLICT = 'payment_conflict';

    protected $fillable = [
        'booking_code',
        'room_id',
        'guest_name',
        'guest_phone',
        'guest_email',
        'period_months',
        'start_date',
        'dp_amount',
        'gateway_reference',
        'status',
        'expires_at',
        'paid_at',
        'occupancy_id',
        'cancelled_by',
        'dp_outcome',
        'cancel_reason',
    ];

    protected function casts(): array
    {
        return [
            'period_months' => 'integer',
            'dp_amount' => 'integer',
            'start_date' => 'date',
            'expires_at' => 'datetime',
            'paid_at' => 'datetime',
        ];
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    public function occupancy(): BelongsTo
    {
        return $this->belongsTo(Occupancy::class);
    }
}
