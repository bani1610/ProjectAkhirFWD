<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambah dukungan pembayaran melalui payment gateway.
 *
 * Fitur gateway berada di luar MVP, sehingga migration ini dibuat terpisah
 * dan dapat dibalik tanpa memengaruhi alur pembayaran manual.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            // Metode 'gateway' untuk pembayaran melalui Midtrans.
            $table->enum('method', ['transfer', 'cash', 'gateway'])->change();

            // Referensi transaksi gateway (order_id Midtrans).
            $table->string('gateway_reference', 64)->nullable()->after('proof_path');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn('gateway_reference');
            $table->enum('method', ['transfer', 'cash'])->change();
        });
    }
};
