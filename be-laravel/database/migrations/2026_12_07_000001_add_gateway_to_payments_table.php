<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambah dukungan pembayaran melalui payment gateway (di luar MVP).
 *
 * Perubahan:
 * - payments.method menerima nilai 'gateway'.
 * - payments.gateway_reference menyimpan order_id Midtrans, unik agar
 *   notifikasi tidak pernah ambigu bila ada dua transaksi serupa.
 * - payments.paid_at dilonggarkan menjadi nullable, karena transaksi gateway
 *   yang masih menunggu pembayaran memang belum memiliki tanggal bayar.
 *
 * Seluruh perubahan dapat dibalik dan tidak mengubah data yang sudah ada.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->enum('method', ['transfer', 'cash', 'gateway'])->change();
            $table->date('paid_at')->nullable()->change();
            $table->string('gateway_reference', 64)->nullable()->after('proof_path')->unique();
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropUnique(['gateway_reference']);
            $table->dropColumn('gateway_reference');
            $table->enum('method', ['transfer', 'cash'])->change();
            $table->date('paid_at')->nullable(false)->change();
        });
    }
};
