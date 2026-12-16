<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Biodata kini dilengkapi penyewa sendiri; pemilik cukup membuat akun.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenant_profiles', function (Blueprint $table) {
            $table->string('occupation', 100)->nullable()->change();
            $table->string('emergency_name', 100)->nullable()->change();
            $table->string('emergency_relation', 50)->nullable()->change();
            $table->string('emergency_phone', 20)->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('tenant_profiles', function (Blueprint $table) {
            $table->string('occupation', 100)->nullable(false)->change();
            $table->string('emergency_name', 100)->nullable(false)->change();
            $table->string('emergency_relation', 50)->nullable(false)->change();
            $table->string('emergency_phone', 20)->nullable(false)->change();
        });
    }
};
