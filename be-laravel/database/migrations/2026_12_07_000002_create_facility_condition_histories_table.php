<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Riwayat kondisi fasilitas kamar (room_id terisi) dan fasilitas bersama (room_id null).
    public function up(): void
    {
        Schema::create('facility_condition_histories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('facility_id')->constrained()->restrictOnDelete();
            $table->foreignId('room_id')->nullable()->constrained()->cascadeOnDelete();
            $table->enum('condition_status', ['good', 'fair', 'damaged']);
            $table->text('note')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('recorded_at');
            $table->timestamps();

            $table->index(['facility_id', 'room_id', 'recorded_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('facility_condition_histories');
    }
};
