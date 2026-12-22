<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reservations', function (Blueprint $table): void {
            // Nasib DP saat pemilik membatalkan reservasi berbayar: refunded | forfeited.
            $table->string('dp_outcome', 20)->nullable()->after('cancelled_by');
            $table->string('cancel_reason', 255)->nullable()->after('dp_outcome');
        });
    }

    public function down(): void
    {
        Schema::table('reservations', function (Blueprint $table): void {
            $table->dropColumn(['dp_outcome', 'cancel_reason']);
        });
    }
};
