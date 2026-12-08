<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\ImageManager;
use RuntimeException;

/**
 * Penyimpanan berkas privat (API Specification 9).
 *
 * Ketentuan yang diterapkan:
 * - Validasi MIME dan ekstensi dilakukan di backend.
 * - Nama berkas memakai UUID agar tidak dapat ditebak.
 * - Berkas disimpan pada disk privat, bukan public.
 * - Path filesystem tidak pernah dikembalikan ke klien.
 * - Akses memakai URL bertanda tangan dengan masa berlaku terbatas.
 */
class ImageStorageService
{
    private const DISK = 'local';

    /**
     * Menyimpan foto dan mengompresnya sebelum disimpan.
     *
     * @return string path relatif di dalam disk privat
     */
    public function storeImage(UploadedFile $file, string $folder): string
    {
        $manager = new ImageManager(new Driver);

        try {
            $image = $manager->read($file->getRealPath());
        } catch (\Throwable) {
            throw new RuntimeException('Berkas gambar tidak dapat dibaca.');
        }

        // Sisi terpanjang dibatasi agar ukuran berkas dan waktu muat wajar.
        $image->scaleDown(width: (int) config('kostkuy.upload.image_max_width'));

        $path = $folder.'/'.Str::uuid()->toString().'.jpg';

        Storage::disk(self::DISK)->put(
            $path,
            (string) $image->toJpeg((int) config('kostkuy.upload.image_quality')),
        );

        return $path;
    }

    /**
     * Menyimpan berkas sesuai jenisnya: gambar dikompres, PDF disimpan apa adanya.
     * Dipakai untuk bukti transfer yang boleh berupa JPG, PNG, atau PDF.
     */
    public function storeImageOrDocument(UploadedFile $file, string $folder): string
    {
        return $this->isPdf($file)
            ? $this->storeDocument($file, $folder)
            : $this->storeImage($file, $folder);
    }

    /** True bila berkas yang diunggah berupa PDF. */
    private function isPdf(UploadedFile $file): bool
    {
        return strtolower($file->getClientOriginalExtension() ?: '') === 'pdf';
    }

    /** Menyimpan berkas non-gambar (misalnya bukti transfer PDF) tanpa kompresi. */
    private function storeDocument(UploadedFile $file, string $folder): string
    {
        $extension = strtolower($file->getClientOriginalExtension() ?: 'bin');
        $path = $folder.'/'.Str::uuid()->toString().'.'.$extension;

        Storage::disk(self::DISK)->put($path, $file->get());

        return $path;
    }

    /** Menghapus berkas bila ada. Dipakai saat berkas diganti. */
    public function delete(?string $path): void
    {
        if ($path !== null && $path !== '' && Storage::disk(self::DISK)->exists($path)) {
            Storage::disk(self::DISK)->delete($path);
        }
    }

    /** True bila berkas benar-benar ada di disk privat. */
    public function exists(?string $path): bool
    {
        return $path !== null
            && $path !== ''
            && Storage::disk(self::DISK)->exists($path);
    }

    /** Mengambil isi berkas untuk dikirim sebagai unduhan. */
    public function contents(string $path): string
    {
        return Storage::disk(self::DISK)->get($path);
    }

    public function mimeType(string $path): string
    {
        return Storage::disk(self::DISK)->mimeType($path) ?: 'application/octet-stream';
    }

    /**
     * URL bertanda tangan sementara untuk satu berkas.
     * Klien tidak pernah menerima path filesystem.
     */
    public function signedUrl(string $type, int $id): string
    {
        return URL::temporarySignedRoute(
            'v1.files.show',
            now()->addSeconds((int) config('kostkuy.signed_url_ttl')),
            ['type' => $type, 'id' => $id],
            absolute: false,
        );
    }
}
