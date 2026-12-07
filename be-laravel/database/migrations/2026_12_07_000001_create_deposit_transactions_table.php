<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Pencatatan transaksi deposit per hunian (API Specification 4.6, 5.12).
    public function up(): void
    {
        Schema::create('deposit_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('occupancy_id')->constrained()->restrictOnDelete();
            $table->enum('type', ['received', 'deducted', 'refunded', 'forfeited']);
            $table->unsignedInteger('amount');
            $table->text('note')->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->date('transaction_date');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('deposit_transactions');
    }
};
