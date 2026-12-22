<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reservations', function (Blueprint $table): void {
            // Nullable karena reservasi lama tidak punya email; reservasi baru wajib mengisinya.
            $table->string('guest_email', 150)->nullable()->after('guest_phone');
        });
    }

    public function down(): void
    {
        Schema::table('reservations', function (Blueprint $table): void {
            $table->dropColumn('guest_email');
        });
    }
};
