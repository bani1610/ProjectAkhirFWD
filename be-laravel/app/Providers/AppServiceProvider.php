<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureAuthorization();
        $this->configureRateLimiting();
    }

    /**
     * Reservasi publik mengunci kamar, jadi dibatasi per IP per menit dan per jam:
     * satu IP paling banyak menahan beberapa kamar dalam satu masa tahan.
     */
    private function configureRateLimiting(): void
    {
        RateLimiter::for('phone-check', fn (Request $request) => Limit::perMinute(20)->by($request->ip()));

        RateLimiter::for('reservations', fn (Request $request) => [
            Limit::perMinute(3)->by('minute:'.$request->ip()),
            Limit::perHour(10)->by('hour:'.$request->ip()),
        ]);
    }

    /**
     * Pemilik kost mengelola seluruh data (PRD bagian 3), sehingga selalu
     * lolos pemeriksaan otorisasi. Mengembalikan null untuk peran lain agar
     * pemeriksaan dilanjutkan ke Policy masing-masing model.
     */
    private function configureAuthorization(): void
    {
        Gate::before(function (User $user): ?bool {
            return $user->isOwner() ? true : null;
        });
    }
}
