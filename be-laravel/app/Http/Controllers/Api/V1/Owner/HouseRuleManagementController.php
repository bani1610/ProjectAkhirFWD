<?php

namespace App\Http\Controllers\Api\V1\Owner;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Setting;
use Illuminate\Http\Request;

class HouseRuleManagementController extends Controller
{
    public function show()
    {
        return ApiResponse::success(
            [
                'rules' => Setting::get('kost_rules', ''),
            ],
            'Aturan kost berhasil diambil.'
        );
    }

    public function update(Request $request)
    {
        $validated = $request->validate([
            'rules' => ['required', 'string', 'max:10000'],
        ]);

        Setting::put('kost_rules', $validated['rules']);

        return ApiResponse::success(
            [
                'rules' => Setting::get('kost_rules', ''),
            ],
            'Aturan kost berhasil diperbarui.'
        );
    }
}
