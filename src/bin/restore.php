#!/usr/bin/env php
<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit;
require dirname(__DIR__) . '/app/Core.php';
require dirname(__DIR__) . '/app/Backup.php';

if ($argc !== 3 || !str_starts_with($argv[2], '--to=')) {
    fwrite(STDERR, 'php bin/restore.php BACKUP.mrasim.gz --to=/absolute/new-directory' . PHP_EOL);
    exit(2);
}

try {
    $target = substr($argv[2], 5);
    restoreBackup($argv[1], $target);
    fwrite(STDOUT, 'تمت استعادة البيانات في ' . $target . PHP_EOL);
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . PHP_EOL);
    exit(1);
}
