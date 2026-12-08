<?php
declare(strict_types=1);

return [
    // The installer writes a random key under storage when secret is omitted.
    // 'secret' => 'set-a-stable-random-key-of-at-least-32-bytes',
    // 'storage' => '/srv/mrasim-private',
    // Create the empty MySQL 8.4 database and grant installation rights first.
    // 'db_dsn' => 'mysql:host=127.0.0.1;port=3306;dbname=mrasim_admin;charset=utf8mb4',
    // 'db_user' => 'mrasim',
    // 'db_password' => '',
    'public_slug' => 'alluluah',
    'base_url' => '',
    'timezone' => 'Asia/Aden',
    'currency' => 'YER-OLD',
    'mail_enabled' => false,
    'mail_from' => 'noreply@example.com',
    'trust_proxy' => false,
];
