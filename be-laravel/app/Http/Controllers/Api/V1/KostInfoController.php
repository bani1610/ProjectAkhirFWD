<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Setting;
use Illuminate\Http\JsonResponse;

/**
 * Info kost yang boleh dilihat publik. Rekening bank sengaja tidak ikut.
 */
class KostInfoController extends Controller
{
    public function __invoke(): JsonResponse
    {
        return ApiResponse::success([
            'kost_name' => Setting::get('kost_name'),
            'kost_address' => Setting::get('kost_address'),
            'kost_whatsapp' => Setting::get('kost_whatsapp'),
        ], 'Info kost berhasil diambil.');
    }
}
