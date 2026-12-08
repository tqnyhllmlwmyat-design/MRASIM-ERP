#!/usr/bin/env php
<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit;
require dirname(__DIR__) . '/app/Core.php';
require dirname(__DIR__) . '/app/Backup.php';

try {
    $config = require dirname(__DIR__) . '/app/config.php';
    $metadata = createBackup(new Database($config));
    fwrite(STDOUT, $config['storage'] . '/backups/' . $metadata['name'] . PHP_EOL);
    fwrite(STDOUT, 'SHA-256 ' . $metadata['sha256'] . PHP_EOL);
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . PHP_EOL);
    exit(1);
}
