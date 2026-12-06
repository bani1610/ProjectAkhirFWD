<?php

namespace Tests\Concerns;

use App\Models\Occupancy;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\RoomTypePrice;
use App\Models\User;

trait BuildsBillingData
{
    protected function makeOwner(): User
    {
        return User::create([
            'role' => User::ROLE_OWNER,
            'name' => 'Pemilik KostKuy',
            'phone' => '081200000001',
            'password' => 'password',
            'is_active' => true,
            'must_change_password' => false,
            'consented_at' => now(),
        ]);
    }

    protected function makeTenant(string $phone = '081311110001', string $name = 'Budi Santoso'): User
    {
        return User::create([
            'role' => User::ROLE_TENANT,
            'name' => $name,
            'phone' => $phone,
            'password' => 'password',
            'is_active' => true,
            'must_change_password' => false,
            'consented_at' => now(),
        ]);
    }

    /** @param array<int,int> $prices [bulan => harga] */
    protected function makeRoomType(string $name = 'AC', array $prices = [1 => 900000, 6 => 5000000, 12 => 9600000]): RoomType
    {
        $type = RoomType::create(['name' => $name]);

        foreach ($prices as $months => $price) {
            RoomTypePrice::create([
                'room_type_id' => $type->id,
                'period_months' => $months,
                'price' => $price,
            ]);
        }

        return $type;
    }

    protected function makeRoom(string $number, RoomType $type): Room
    {
        return Room::create([
            'number' => $number,
            'floor' => 1,
            'room_type_id' => $type->id,
            'status' => Room::STATUS_VACANT,
        ]);
    }

    protected function makeOccupancy(User $tenant, Room $room, string $startDate, int $months = 1): Occupancy
    {
        return Occupancy::create([
            'user_id' => $tenant->id,
            'room_id' => $room->id,
            'start_date' => $startDate,
            'next_period_months' => $months,
            'status' => Occupancy::STATUS_ACTIVE,
        ]);
    }
}
