<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DepositTransaction extends Model
{
    public const TYPES = ['received', 'deducted', 'refunded', 'forfeited'];

    protected $fillable = ['occupancy_id', 'type', 'amount', 'note', 'recorded_by', 'transaction_date'];

    protected function casts(): array
    {
        return ['amount' => 'integer', 'transaction_date' => 'date'];
    }

    public function occupancy(): BelongsTo
    {
        return $this->belongsTo(Occupancy::class);
    }
}
