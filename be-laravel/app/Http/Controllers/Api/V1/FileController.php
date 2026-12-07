<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ComplaintComment;
use App\Models\ComplaintPhoto;
use App\Models\Payment;
use App\Models\RoomFacility;
use App\Models\User;
use App\Services\ImageStorageService;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Akses berkas privat lewat URL bertanda tangan (API Specification 9.2).
 *
 * Middleware "signed" memastikan URL tidak dapat ditebak, dan Policy tetap
 * diperiksa agar berkas tidak bisa dibuka oleh pengguna yang tidak berhak.
 */
class FileController extends Controller
{
    public function __construct(private readonly ImageStorageService $storage) {}

    public function show(Request $request, string $type, int $id): StreamedResponse
    {
        $path = match ($type) {
            'payment-proof' => $this->paymentProof($request, $id),
            'room-facility-photo' => $this->roomFacilityPhoto($request, $id),
            'tenant-photo' => $this->tenantPhoto($request, $id),
            'complaint-photo' => $this->complaintPhoto($request, $id),
            'complaint-comment-photo' => $this->complaintCommentPhoto($request, $id),
            default => null,
        };

        if ($path === null || ! $this->storage->exists($path)) {
            abort(404, 'Berkas tidak ditemukan.');
        }

        return response()->streamDownload(
            fn () => print $this->storage->contents($path),
            basename($path),
            ['Content-Type' => $this->storage->mimeType($path)],
        );
    }

    private function paymentProof(Request $request, int $id): ?string
    {
        $payment = Payment::query()->with('invoice.occupancy')->find($id);

        if ($payment === null) {
            return null;
        }

        $user = $request->user();
        $isOwner = $user->isOwner();
        $isOwnerOfPayment = $payment->invoice?->occupancy?->user_id === $user->id;

        return ($isOwner || $isOwnerOfPayment) ? $payment->proof_path : null;
    }

    private function roomFacilityPhoto(Request $request, int $id): ?string
    {
        $roomFacility = RoomFacility::query()->find($id);
        $user = $request->user();

        // Penyewa hanya boleh melihat foto fasilitas kamar yang sedang ia huni.
        $isOwnRoom = $roomFacility !== null
            && $user->activeOccupancy()->where('room_id', $roomFacility->room_id)->exists();

        return ($user->isOwner() || $isOwnRoom) ? $roomFacility?->photo_path : null;
    }

    private function tenantPhoto(Request $request, int $id): ?string
    {
        $user = $request->user();

        if (! $user->isOwner() && $user->id !== $id) {
            return null;
        }

        return User::query()->find($id)?->photo_path;
    }

    private function complaintPhoto(Request $request, int $id): ?string
    {
        $photo = ComplaintPhoto::query()->with('complaint')->find($id);

        if ($photo === null) {
            return null;
        }

        $user = $request->user();
        $isOwner = $user->isOwner();
        $isAuthor = $photo->complaint?->user_id === $user->id;

        return ($isOwner || $isAuthor) ? $photo->path : null;
    }

    private function complaintCommentPhoto(Request $request, int $id): ?string
    {
        $comment = ComplaintComment::query()->with('complaint')->find($id);
        $user = $request->user();

        $allowed = $comment !== null && ($user->isOwner() || $comment->complaint?->user_id === $user->id);

        return $allowed ? $comment->photo_path : null;
    }
}
