<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory;

    public const ROLE_OWNER = 'owner';
    public const ROLE_TENANT = 'tenant';

    protected $fillable = [
        'role',
        'name',
        'phone',
        'password',
        'photo_path',
        'is_active',
        'must_change_password',
        'consented_at',
        'failed_login_attempts',
        'locked_until',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'is_active' => 'boolean',
            'must_change_password' => 'boolean',
            'consented_at' => 'datetime',
            'locked_until' => 'datetime',
        ];
    }

    /** Aturan validasi akun + profil penyewa baru (API Specification 5.2). */
    public const NEW_TENANT_RULES = [
        'name' => ['required', 'string', 'max:100'],
        'phone' => ['required', 'string', 'max:20', 'regex:/^08[0-9]{8,13}$/', 'unique:users,phone'],
        'password' => ['sometimes', 'string', 'min:8'],
        'occupation' => ['required', 'string', 'max:100'],
        'emergency_name' => ['required', 'string', 'max:100'],
        'emergency_relation' => ['required', 'string', 'max:50'],
        'emergency_phone' => ['required', 'string', 'max:20'],
    ];

    /**
     * Membuat akun penyewa beserta profilnya. Bila pemilik tidak mengisi
     * password, password sementara dibuat backend dan dikembalikan sekali.
     *
     * @return array{0: self, 1: string} [akun, password sementara]
     */
    public static function createTenant(array $data): array
    {
        $password = $data['password'] ?? \Illuminate\Support\Str::password(12, symbols: false);

        $tenant = static::create([
            'role' => self::ROLE_TENANT,
            'name' => $data['name'],
            'phone' => $data['phone'],
            'password' => $password,
            'is_active' => true,
            'must_change_password' => true,
        ]);

        $tenant->tenantProfile()->create([
            'occupation' => $data['occupation'],
            'emergency_name' => $data['emergency_name'],
            'emergency_relation' => $data['emergency_relation'],
            'emergency_phone' => $data['emergency_phone'],
        ]);

        return [$tenant, $password];
    }

    public function isOwner(): bool
    {
        return $this->role === self::ROLE_OWNER;
    }

    public function isTenant(): bool
    {
        return $this->role === self::ROLE_TENANT;
    }

    public function scopeTenants(Builder $query): Builder
    {
        return $query->where('role', self::ROLE_TENANT);
    }

    public function tenantProfile(): HasOne
    {
        return $this->hasOne(TenantProfile::class);
    }

    public function occupancies(): HasMany
    {
        return $this->hasMany(Occupancy::class);
    }

    public function activeOccupancy(): HasOne
    {
        return $this->hasOne(Occupancy::class)->where('status', Occupancy::STATUS_ACTIVE);
    }

    public function complaints(): HasMany
    {
        return $this->hasMany(Complaint::class);
    }

    public function appNotifications(): HasMany
    {
        return $this->hasMany(AppNotification::class);
    }
}
