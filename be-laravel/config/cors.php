<?php

// Frontend dan backend beda domain di produksi. Login memakai token Bearer,
// bukan cookie, jadi cukup batasi origin ke domain frontend (FRONTEND_URL,
// boleh beberapa dipisah koma).
return [
    'paths' => ['api/*'],

    'allowed_methods' => ['*'],

    'allowed_origins' => array_values(array_filter(array_map(
        fn (string $url) => rtrim(trim($url), '/'),
        explode(',', (string) env('FRONTEND_URL', 'http://localhost:5173')),
    ))),

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => false,
];
