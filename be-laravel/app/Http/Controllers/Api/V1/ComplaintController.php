<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\ApiResponse;
use App\Models\Complaint;
use App\Models\Facility;
use App\Services\ComplaintService;
use App\Services\ImageStorageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Keluhan penyewa dan penanganannya oleh pemilik (API Specification 4.7).
 *
 * Penyewa hanya melihat keluhannya sendiri (ComplaintPolicy); pemilik
 * melihat semua lewat Gate::before.
 */
class ComplaintController extends Controller
{
    private const MAX_PHOTOS = 3;

    public function __construct(
        private readonly ComplaintService $complaints,
        private readonly ImageStorageService $storage,
    ) {}

    /** GET /owner/complaints: darurat yang belum selesai tampil paling atas. */
    public function ownerIndex(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['sometimes', Rule::in(Complaint::STATUSES)],
            'urgency' => ['sometimes', Rule::in(['normal', 'emergency'])],
        ]);

        // shortcut: tanpa paginasi karena satu kost hanya punya puluhan keluhan aktif; paginasi bila data membesar.
        $list = $this->query()
            ->when(isset($validated['status']), fn ($q) => $q->where('status', $validated['status']))
            ->when(isset($validated['urgency']), fn ($q) => $q->where('urgency', $validated['urgency']))
            ->orderByRaw("CASE WHEN urgency = 'emergency' AND status NOT IN ('resolved', 'confirmed') THEN 0 ELSE 1 END")
            ->latest()
            ->get()
            ->map(fn (Complaint $c) => $this->payload($c));

        return ApiResponse::success($list, 'Daftar keluhan berhasil diambil.');
    }

    /** GET /tenant/complaints: keluhan sendiri + fasilitas yang bisa dikeluhkan. */
    public function tenantIndex(Request $request): JsonResponse
    {
        $user = $request->user();

        return ApiResponse::success([
            'complaints' => $this->query()
                ->where('user_id', $user->id)
                ->latest()
                ->get()
                ->map(fn (Complaint $c) => $this->payload($c)),
            'facilities' => $this->reportableFacilities($request)->values(),
        ], 'Daftar keluhan berhasil diambil.');
    }

    /** POST /tenant/complaints (multipart, photos[] 1-3). */
    public function store(Request $request): JsonResponse
    {
        $occupancy = $request->user()->activeOccupancy()->first();

        if ($occupancy === null) {
            return ApiResponse::error('Keluhan hanya bisa dibuat saat Anda memiliki hunian aktif.', 409, 'NO_ACTIVE_OCCUPANCY');
        }

        $validated = $request->validate([
            'category' => ['required', Rule::in(Complaint::CATEGORIES)],
            // Fasilitas wajib kecuali kategori Lainnya (SRS-FR-CMP-01).
            'facility_id' => [
                Rule::requiredIf($request->input('category') !== 'other'),
                'nullable',
                'integer',
                Rule::in($this->reportableFacilities($request)->pluck('id')->all()),
            ],
            'urgency' => ['required', Rule::in(['normal', 'emergency'])],
            'title' => ['required', 'string', 'max:150'],
            'description' => ['required', 'string', 'max:2000'],
            'photos' => ['required', 'array', 'min:1', 'max:'.self::MAX_PHOTOS],
            'photos.*' => $this->imageRules(),
        ], [
            'facility_id.in' => 'Fasilitas tidak tersedia di kamar Anda maupun area bersama.',
            'facility_id.required' => 'Pilih fasilitas yang bermasalah, atau pilih kategori Lainnya.',
            'photos.required' => 'Foto wajib diunggah (1–3 foto).',
            'photos.array' => 'Foto wajib diunggah (1–3 foto).',
            'photos.min' => 'Foto wajib diunggah minimal 1 foto.',
            'photos.max' => 'Maksimal '.self::MAX_PHOTOS.' foto per keluhan.',
        ]);

        $complaint = $this->complaints->create(
            $request->user(),
            collect($validated)->except('photos')->all() + ['room_id' => $occupancy->room_id],
            $request->file('photos'),
        );

        return ApiResponse::success($this->payload($this->fresh($complaint)), 'Keluhan berhasil dikirim.', 201);
    }

    /** GET /complaints/{complaint} */
    public function show(Complaint $complaint): JsonResponse
    {
        Gate::authorize('view', $complaint);

        return ApiResponse::success($this->payload($this->fresh($complaint)), 'Detail keluhan berhasil diambil.');
    }

    /** POST /complaints/{complaint}/transition */
    public function transition(Request $request, Complaint $complaint): JsonResponse
    {
        Gate::authorize('view', $complaint);

        $resolving = $request->input('action') === 'resolve';

        $validated = $request->validate([
            'action' => ['required', Rule::in(array_keys(ComplaintService::ACTIONS))],
            // Akar masalah, tindakan, dan biaya wajib saat menyelesaikan (SRS-FR-CMP-05).
            'root_cause_category' => [Rule::requiredIf($resolving), 'nullable', Rule::in(Complaint::ROOT_CAUSES)],
            'root_cause_note' => [Rule::requiredIf($resolving), 'nullable', 'string', 'max:2000'],
            'action_taken' => [Rule::requiredIf($resolving), 'nullable', 'string', 'max:2000'],
            'repair_cost' => [Rule::requiredIf($resolving), 'nullable', 'integer', 'min:0'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);

        $updated = $this->complaints->transition($complaint, $request->user(), $validated['action'], $validated);

        return ApiResponse::success($this->payload($this->fresh($updated)), 'Status keluhan berhasil diperbarui.');
    }

    /** POST /complaints/{complaint}/comments: menerima "comment" (spesifikasi) atau "body". */
    public function comment(Request $request, Complaint $complaint): JsonResponse
    {
        Gate::authorize('view', $complaint);

        $request->merge(['body' => $request->input('body', $request->input('comment'))]);

        $validated = $request->validate([
            'body' => ['required', 'string', 'max:2000'],
            'photo' => ['sometimes', ...$this->imageRules()],
        ]);

        $comment = $complaint->comments()->create([
            'user_id' => $request->user()->id,
            'body' => $validated['body'],
            'photo_path' => $request->hasFile('photo') ? $this->storage->storeImage($request->file('photo'), 'complaints') : null,
        ]);

        $this->complaints->notifyComment($complaint, $request->user());

        return ApiResponse::success($this->commentPayload($comment->load('user:id,name,role')), 'Komentar berhasil dikirim.', 201);
    }

    /** POST /complaints/{complaint}/photos: tambahan foto, total maksimal 3. */
    public function photos(Request $request, Complaint $complaint): JsonResponse
    {
        Gate::authorize('view', $complaint);

        $remaining = self::MAX_PHOTOS - $complaint->photos()->count();

        $request->validate([
            'photos' => ['required', 'array', 'min:1', 'max:'.max($remaining, 0)],
            'photos.*' => $this->imageRules(),
        ], ['photos.max' => 'Maksimal '.self::MAX_PHOTOS.' foto per keluhan.']);

        foreach ($request->file('photos') as $file) {
            $complaint->photos()->create(['path' => $this->storage->storeImage($file, 'complaints')]);
        }

        return ApiResponse::success($this->payload($this->fresh($complaint)), 'Foto keluhan berhasil ditambahkan.', 201);
    }

    /** GET /complaints/{complaint}/status-histories */
    public function histories(Complaint $complaint): JsonResponse
    {
        Gate::authorize('view', $complaint);

        return ApiResponse::success(
            $complaint->statusHistories()->with('changer:id,name,role')->orderBy('id')->get(),
            'Histori status keluhan berhasil diambil.'
        );
    }

    private function query()
    {
        return Complaint::query()->with([
            'user:id,name,phone',
            'room:id,number',
            'facility:id,name,scope',
            'photos',
            'comments' => fn ($q) => $q->orderBy('id'),
            'comments.user:id,name,role',
        ]);
    }

    private function fresh(Complaint $complaint): Complaint
    {
        return $this->query()->findOrFail($complaint->id);
    }

    /** Fasilitas kamar yang sedang dihuni + seluruh fasilitas bersama. */
    private function reportableFacilities(Request $request)
    {
        $roomId = $request->user()->activeOccupancy()->value('room_id');

        return Facility::query()
            ->where('scope', Facility::SCOPE_SHARED)
            ->when($roomId, fn ($q) => $q->orWhereHas('roomFacilities', fn ($rf) => $rf->where('room_id', $roomId)))
            ->orderBy('scope')
            ->orderBy('name')
            ->get(['id', 'name', 'scope']);
    }

    private function imageRules(): array
    {
        return [
            'file',
            'max:'.(int) config('kostkuy.upload.max_kilobytes'),
            'mimes:'.implode(',', config('kostkuy.upload.image_mimes')),
        ];
    }

    private function payload(Complaint $c): array
    {
        return [
            'id' => $c->id,
            'user_id' => $c->user_id,
            'room_id' => $c->room_id,
            'facility_id' => $c->facility_id,
            'category' => $c->category,
            'urgency' => $c->urgency,
            'title' => $c->title,
            'description' => $c->description,
            'status' => $c->status,
            'root_cause_category' => $c->root_cause_category,
            'root_cause_note' => $c->root_cause_note,
            'action_taken' => $c->action_taken,
            'repair_cost' => $c->repair_cost,
            'resolved_at' => $c->resolved_at,
            'confirmed_at' => $c->confirmed_at,
            'created_at' => $c->created_at,
            'tenant_name' => $c->user?->name,
            'room_number' => $c->room?->number,
            'facility_name' => $c->facility?->name,
            'user' => $c->user?->only(['id', 'name', 'phone']),
            'room' => $c->room?->only(['id', 'number']),
            'facility' => $c->facility?->only(['id', 'name', 'scope']),
            'photos' => $c->photos->map(fn ($p) => [
                'id' => $p->id,
                'url' => $this->storage->signedUrl('complaint-photo', $p->id),
            ])->all(),
            'comments' => $c->comments->map(fn ($cm) => $this->commentPayload($cm))->all(),
        ];
    }

    private function commentPayload($comment): array
    {
        return [
            'id' => $comment->id,
            'author' => $comment->user?->name,
            'role' => $comment->user?->role,
            'body' => $comment->body,
            'photo_url' => $comment->photo_path ? $this->storage->signedUrl('complaint-comment-photo', $comment->id) : null,
            'created_at' => $comment->created_at,
        ];
    }
}
