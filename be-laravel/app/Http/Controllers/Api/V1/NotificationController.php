<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Notifikasi milik pengguna yang login (API spec 5.17). Semua query lewat
 * relasi user, jadi notifikasi orang lain tidak pernah terbaca (404).
 */
class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'read' => ['sometimes', 'boolean'],
        ]);

        $query = $request->user()->appNotifications()->latest()->latest('id');

        if (array_key_exists('read', $validated)) {
            $request->boolean('read') ? $query->whereNotNull('read_at') : $query->whereNull('read_at');
        }

        $page = $query->paginate($validated['per_page'] ?? 20);

        return ApiResponse::success([
            'notifications' => $page->items(),
            'unread_count' => $request->user()->appNotifications()->whereNull('read_at')->count(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'total' => $page->total(),
            ],
        ], 'Daftar notifikasi berhasil diambil.');
    }

    public function read(Request $request, int $id): JsonResponse
    {
        $notification = $request->user()->appNotifications()->findOrFail($id);

        if (! $notification->read_at) {
            $notification->update(['read_at' => now()]);
        }

        return ApiResponse::success($notification, 'Notifikasi ditandai sudah dibaca.');
    }

    public function readAll(Request $request): JsonResponse
    {
        $updated = $request->user()->appNotifications()->whereNull('read_at')->update(['read_at' => now()]);

        return ApiResponse::success(['updated' => $updated], 'Semua notifikasi ditandai sudah dibaca.');
    }
}
