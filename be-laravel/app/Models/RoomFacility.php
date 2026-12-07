<?php

namespace App\Models;

use App\Services\ImageStorageService;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RoomFacility extends Model
{
    public const CONDITIONS = ['good', 'fair', 'damaged'];

    protected $fillable = [
        'room_id',
        'facility_id',
        'condition_status',
        'photo_path',
        'note',
        'recorded_at',
    ];

    protected $appends = ['photo_url'];

    protected function casts(): array
    {
        return ['recorded_at' => 'datetime'];
    }

    /** URL bertanda tangan sementara untuk foto kondisi fasilitas, ikut di setiap respons JSON. */
    protected function photoUrl(): Attribute
    {
        return Attribute::get(fn () => $this->photo_path
            ? app(ImageStorageService::class)->signedUrl('room-facility-photo', $this->id)
            : null);
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    public function facility(): BelongsTo
    {
        return $this->belongsTo(Facility::class);
    }
}
