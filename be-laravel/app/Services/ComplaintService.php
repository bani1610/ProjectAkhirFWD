<?php

namespace App\Services;

use App\Exceptions\ApiException;
use App\Models\Complaint;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Siklus keluhan (SRS-FR-CMP-01 s.d. 05, SRS 6.11, API Specification 5.13-5.16).
 *
 * Status hanya berubah lewat aksi yang sah untuk role dan status saat ini;
 * setiap perubahan dicatat di complaint_status_histories dan memberi notifikasi.
 */
class ComplaintService
{
    /** aksi => [role, status asal, status tujuan] */
    public const ACTIONS = [
        'accept' => [User::ROLE_OWNER, 'submitted', 'accepted'],
        'start_processing' => [User::ROLE_OWNER, 'accepted', 'in_progress'],
        'resolve' => [User::ROLE_OWNER, 'in_progress', 'resolved'],
        'confirm' => [User::ROLE_TENANT, 'resolved', 'confirmed'],
        'reopen' => [User::ROLE_TENANT, 'resolved', 'in_progress'],
    ];

    public const AUTO_CONFIRM_DAYS = 3;

    private const LABELS = [
        'submitted' => 'Dikirim',
        'accepted' => 'Diterima',
        'in_progress' => 'Diproses',
        'resolved' => 'Selesai',
        'confirmed' => 'Dikonfirmasi',
    ];

    public function __construct(
        private readonly ImageStorageService $storage,
        private readonly Notifier $notifier,
    ) {}

    /**
     * Penyewa membuat keluhan untuk kamar yang sedang ia huni.
     *
     * @param  UploadedFile[]  $photos
     */
    public function create(User $tenant, array $data, array $photos): Complaint
    {
        // Berkas disimpan dulu; bila transaksi gagal, berkas dihapus lagi.
        $paths = array_map(fn (UploadedFile $file) => $this->storage->storeImage($file, 'complaints'), $photos);

        try {
            $complaint = DB::transaction(function () use ($tenant, $data, $paths) {
                $complaint = Complaint::create($data + ['user_id' => $tenant->id, 'status' => 'submitted']);
                $complaint->photos()->createMany(array_map(fn ($path) => ['path' => $path], $paths));
                $this->history($complaint, null, 'submitted', $tenant->id);

                return $complaint;
            });
        } catch (Throwable $e) {
            array_walk($paths, fn ($path) => $this->storage->delete($path));

            throw $e;
        }

        $prefix = $complaint->urgency === 'emergency' ? '[DARURAT] ' : '';
        $this->notifier->toOwners(
            'complaint_created',
            $prefix.'Keluhan baru',
            "{$tenant->name} melaporkan: {$complaint->title}.",
            "complaint-created:{$complaint->id}",
            ['complaint_id' => $complaint->id],
        );

        return $complaint;
    }

    /**
     * Menjalankan aksi transisi. Melempar 409 bila aksi tidak sah untuk role
     * atau status saat ini.
     */
    public function transition(Complaint $complaint, User $actor, string $action, array $data = []): Complaint
    {
        [$role, $from, $to] = self::ACTIONS[$action];

        return DB::transaction(function () use ($complaint, $actor, $action, $data, $role, $from, $to) {
            $current = Complaint::whereKey($complaint->id)->lockForUpdate()->firstOrFail();

            if ($actor->role !== $role || $current->status !== $from) {
                throw ApiException::conflict(
                    'Aksi ini tidak dapat dilakukan pada keluhan berstatus '.self::LABELS[$current->status].'.',
                    'COMPLAINT_INVALID_TRANSITION',
                );
            }

            $changes = ['status' => $to];

            if ($action === 'resolve') {
                $changes += array_intersect_key($data, array_flip(['root_cause_category', 'root_cause_note', 'action_taken', 'repair_cost']));
                $changes['resolved_at'] = now();
            }

            if ($action === 'confirm') {
                $changes['confirmed_at'] = now();
            }

            if ($action === 'reopen') {
                // Penyelesaian sebelumnya tidak berlaku; hitungan 3 hari dimulai lagi saat diselesaikan ulang.
                $changes['resolved_at'] = null;
            }

            $current->update($changes);
            $this->history($current, $from, $to, $actor->id, $data['note'] ?? null);
            $this->notifyStatus($current, $to, $actor);

            return $current;
        });
    }

    /**
     * Keluhan Selesai tanpa respons penyewa selama 3 hari kalender menjadi
     * Dikonfirmasi. Idempotent: hanya menyentuh keluhan yang masih resolved.
     */
    public function autoConfirm(?CarbonImmutable $now = null): int
    {
        $limit = ($now ?? CarbonImmutable::now())->subDays(self::AUTO_CONFIRM_DAYS);
        $count = 0;

        Complaint::query()
            ->where('status', 'resolved')
            ->where('resolved_at', '<=', $limit)
            ->pluck('id')
            ->each(function (int $id) use (&$count) {
                DB::transaction(function () use ($id, &$count) {
                    $complaint = Complaint::whereKey($id)->lockForUpdate()->first();

                    if ($complaint?->status !== 'resolved') {
                        return;
                    }

                    $complaint->update(['status' => 'confirmed', 'confirmed_at' => now()]);
                    $this->history($complaint, 'resolved', 'confirmed', null, 'Dikonfirmasi otomatis setelah 3 hari tanpa respons.');
                    $this->notifyStatus($complaint, 'confirmed', null);
                    $count++;
                });
            });

        return $count;
    }

    /** Notifikasi komentar ke pihak lawan bicara. */
    public function notifyComment(Complaint $complaint, User $author): void
    {
        $title = 'Komentar baru pada keluhan';
        $body = "{$author->name}: \"{$complaint->title}\"";

        $author->isOwner()
            ? $this->notifier->send($complaint->user_id, 'complaint_comment', $title, $body, null, ['complaint_id' => $complaint->id])
            : $this->notifier->toOwners('complaint_comment', $title, $body, null, ['complaint_id' => $complaint->id]);
    }

    private function history(Complaint $complaint, ?string $from, string $to, ?int $by, ?string $note = null): void
    {
        $complaint->statusHistories()->create([
            'old_status' => $from,
            'new_status' => $to,
            'changed_by' => $by,
            'note' => $note,
        ]);
    }

    /** Pihak lawan dari pelaku diberi tahu; proses otomatis (null) memberi tahu keduanya. */
    private function notifyStatus(Complaint $complaint, string $to, ?User $actor): void
    {
        $title = 'Keluhan '.self::LABELS[$to];
        $body = $to === 'resolved'
            ? "\"{$complaint->title}\" ditandai Selesai. Konfirmasi apakah masalah sudah beres dalam ".self::AUTO_CONFIRM_DAYS.' hari.'
            : "\"{$complaint->title}\" kini berstatus ".self::LABELS[$to].'.';

        if ($actor === null || $actor->isOwner()) {
            $this->notifier->send($complaint->user_id, 'complaint_status', $title, $body, null, ['complaint_id' => $complaint->id]);
        }

        if ($actor === null || $actor->isTenant()) {
            $this->notifier->toOwners('complaint_status', $title, $body, null, ['complaint_id' => $complaint->id]);
        }
    }
}
