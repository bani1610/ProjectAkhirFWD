<?php

namespace App\Models;

use App\Services\ImageStorageService;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payment extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const METHOD_GATEWAY = 'gateway';
    public const METHOD_RENT_CREDIT = 'rent_credit';

    protected $fillable = [
        'invoice_id',
        'method',
        'amount',
        'paid_at',
        'proof_path',
        'gateway_reference',
        'status',
        'reject_reason',
        'verified_by',
        'verified_at',
    ];

    protected $appends = ['proof_url'];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'paid_at' => 'date',
            'verified_at' => 'datetime',
        ];
    }

    /** URL bertanda tangan sementara untuk bukti transfer, ikut di setiap respons JSON. */
    protected function proofUrl(): Attribute
    {
        return Attribute::get(fn () => $this->proof_path
            ? app(ImageStorageService::class)->signedUrl('payment-proof', $this->id)
            : null);
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
