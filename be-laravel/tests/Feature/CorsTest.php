<?php

namespace Tests\Feature;

use Tests\TestCase;

class CorsTest extends TestCase
{
    public function test_hanya_domain_frontend_yang_diizinkan(): void
    {
        config(['cors.allowed_origins' => ['https://kostkuy.sibm5.karyakreasi.id']]);

        $this->withHeaders(['Origin' => 'https://kostkuy.sibm5.karyakreasi.id'])
            ->getJson('/api/v1/ping')
            ->assertHeader('Access-Control-Allow-Origin', 'https://kostkuy.sibm5.karyakreasi.id');

        // Origin lain tidak pernah dipantulkan, jadi browser memblokir responsnya.
        $other = $this->withHeaders(['Origin' => 'https://situs-lain.example'])->getJson('/api/v1/ping');
        $this->assertNotSame('https://situs-lain.example', $other->headers->get('Access-Control-Allow-Origin'));
    }
}
