<?php

// Di hosting, public/ dipindah ke ~/public_html sehingga base_path('public') tidak ada
// dan DomPDF melempar "Cannot resolve public path". Templat PDF tidak memuat aset dari public/.
return [
    'public_path' => storage_path('app'),
];
