<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Satu tagihan aktif per hunian per periode (audit BUG-2).
 *
 * Tagihan yang dibatalkan boleh berulang di periode yang sama karena penerbitan ulang
 * membuat tagihan baru; kolom virtual bernilai NULL untuk tagihan batal, dan NULL tidak
 * bentrok di unique index MySQL maupun SQLite.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->date('active_period_start')
                ->nullable()
                ->virtualAs("CASE WHEN status = 'cancelled' THEN NULL ELSE period_start END");
            $table->unique(['occupancy_id', 'active_period_start'], 'invoices_active_period_unique');
        });
    }

    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            // MySQL membuang index FK occupancy_id saat unique ini dibuat (unique bisa melayani FK),
            // jadi index FK dikembalikan dulu sebelum unique-nya di-drop.
            $table->index('occupancy_id', 'invoices_occupancy_id_foreign');
            $table->dropUnique('invoices_active_period_unique');
            $table->dropColumn('active_period_start');
        });
    }
};
