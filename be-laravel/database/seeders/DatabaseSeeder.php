<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Hanya data master. Penyewa dan keluhan dibuat lewat aplikasi, tanpa data dummy.
        $this->call([
            OwnerSeeder::class,
            SettingSeeder::class,
            RoomTypeSeeder::class,
            FacilitySeeder::class,
            RoomSeeder::class,
        ]);
    }
}
