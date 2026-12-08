<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rooms', function (Blueprint $table) {
            $table->enum('status', ['vacant', 'reserved', 'occupied', 'maintenance'])->default('vacant')->change();
        });

        Schema::create('reservations', function (Blueprint $table) {
            $table->id();
            $table->uuid('booking_code')->unique();
            $table->foreignId('room_id')->constrained()->restrictOnDelete();
            $table->string('guest_name', 100);
            $table->string('guest_phone', 20);
            $table->unsignedTinyInteger('period_months');
            $table->date('start_date');
            $table->unsignedInteger('dp_amount');
            $table->string('gateway_reference', 64)->unique();
            $table->enum('status', ['pending_payment', 'paid', 'placed', 'cancelled', 'expired', 'payment_conflict'])
                ->default('pending_payment');
            $table->timestamp('expires_at');
            $table->timestamp('paid_at')->nullable();
            $table->foreignId('occupancy_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('cancelled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['room_id', 'status']);
            $table->index(['status', 'expires_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reservations');
        DB::table('rooms')->where('status', 'reserved')->update(['status' => 'vacant']);

        Schema::table('rooms', function (Blueprint $table) {
            $table->enum('status', ['vacant', 'occupied', 'maintenance'])->default('vacant')->change();
        });
    }
};
