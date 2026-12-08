<?php
declare(strict_types=1);

const MRASIM_BACKUP_HEADER = "MRASIM_LOCAL_BACKUP_1\n";
const MRASIM_BACKUP_CHUNK = 1048576;

function privateBackupDirectory(string $path): void
{
    if (is_link($path) || (!is_dir($path) && !@mkdir($path, 0700) && !is_dir($path))) {
        throw new RuntimeException('تعذر إنشاء مجلد النسخ الاحتياطية.');
    }
    if (!is_writable($path) || (DIRECTORY_SEPARATOR === '/' && (fileperms($path) & 0077) !== 0 && !chmod($path, 0700))) {
        throw new RuntimeException('تعذر ضبط صلاحيات مجلد النسخ الاحتياطية.');
    }
}

function backupDatabaseRead(string $path): PDO
{
    $pdo = new PDO('sqlite:' . $path, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::SQLITE_ATTR_OPEN_FLAGS => PDO::SQLITE_OPEN_READONLY,
    ]);
    $pdo->exec('PRAGMA trusted_schema = OFF');
    return $pdo;
}

function backupAttachmentPath(string $key): string
{
    if (!preg_match('/\A[0-9a-f]{48}\z/', $key)) {
        throw new RuntimeException('تضم قاعدة البيانات مفتاح تخزين غير صالح للنسخ.');
    }
    return 'files/' . $key;
}

function backupAttachmentFiles(PDO $snapshot, string $storage): array
{
    $rows = $snapshot->query("SELECT storage_key, size_bytes, sha256_digest, state FROM attachments WHERE state IN ('PENDING_SCAN', 'CLEAN', 'ARCHIVED')");
    $files = [];
    $root = realpath($storage);
    foreach ($rows as $row) {
        $relative = backupAttachmentPath($row['storage_key']);
        $path = realpath($storage . '/' . $relative);
        if (!$path && $row['state'] === 'ARCHIVED') continue;
        if ($path === false || !$root || !str_starts_with($path, $root . DIRECTORY_SEPARATOR) || !is_file($path)) {
            throw new RuntimeException('تعذر الوصول إلى أحد المرفقات اللازمة للنسخة الاحتياطية.');
        }
        $hash = hash_file('sha256', $path);
        if (!$hash || ($row['sha256_digest'] !== null && !hash_equals(bin2hex($row['sha256_digest']), $hash))
            || ($row['size_bytes'] !== null && filesize($path) !== (int) $row['size_bytes'])) {
            throw new RuntimeException('تختلف بصمة أحد المرفقات عن السجل المحفوظ.');
        }
        $files[$relative] = $path;
    }
    return $files;
}

function backupWrite($archive, string $bytes): void
{
    if ($bytes !== '' && gzwrite($archive, $bytes) !== strlen($bytes)) {
        throw new RuntimeException('تعذرت كتابة النسخة الاحتياطية.');
    }
}

function backupWriteEntry($archive, string $name, string $content, bool $fromFile = false): void
{
    $size = $fromFile ? filesize($content) : strlen($content);
    $hash = $fromFile ? hash_file('sha256', $content) : hash('sha256', $content);
    if ($size === false || $hash === false) throw new RuntimeException('تعذرت قراءة مصدر النسخة الاحتياطية.');
    backupWrite($archive, json_encode(['path' => $name, 'bytes' => $size, 'sha256' => $hash], JSON_THROW_ON_ERROR) . "\n");
    if (!$fromFile) {
        backupWrite($archive, $content);
        return;
    }
    $source = fopen($content, 'rb');
    if ($source === false) throw new RuntimeException('تعذر فتح مصدر النسخة الاحتياطية.');
    $observed = hash_init('sha256');
    try {
        $remaining = $size;
        while ($remaining > 0) {
            $chunk = fread($source, min(MRASIM_BACKUP_CHUNK, $remaining));
            if ($chunk === false || $chunk === '') throw new RuntimeException('تغير مصدر النسخة الاحتياطية أثناء القراءة.');
            backupWrite($archive, $chunk);
            hash_update($observed, $chunk);
            $remaining -= strlen($chunk);
        }
        if (fread($source, 1) !== '' || !hash_equals($hash, hash_final($observed))) {
            throw new RuntimeException('تغير مصدر النسخة الاحتياطية أثناء القراءة.');
        }
    } finally {
        fclose($source);
    }
}

function createBackup(Database $db): array
{
    if ($db->mysql) throw new Fault(422, 'أنشئ نسخة MySQL باستخدام أداة النسخ الاحتياطي لخادم قاعدة البيانات.');
    if (!extension_loaded('zlib')) throw new Fault(500, 'يلزم تفعيل امتداد ضغط النسخ الاحتياطية في PHP.');
    $storage = (string) $db->config['storage'];
    $secret = (string) ($db->config['secret'] ?? '');
    if (strlen($secret) < 32) throw new Fault(500, 'مفتاح حماية البيانات غير متاح للنسخ الاحتياطي.');
    $directory = $storage . '/backups';
    privateBackupDirectory($directory);
    $now = time();
    $tag = gmdate('Ymd\THis\Z', $now) . '-' . bin2hex(random_bytes(8));
    $name = "mrasim-$tag.mrasim.gz";
    $work = $directory . '/.work-' . $tag;
    privateBackupDirectory($work);
    $sqliteFile = $work . '/mrasim.sqlite';
    $archiveFile = $work . '/archive.gz';
    $archive = null;
    try {
        $db->execute('VACUUM INTO ?', [$sqliteFile])->closeCursor();
        $snapshot = backupDatabaseRead($sqliteFile);
        $files = backupAttachmentFiles($snapshot, $storage);
        unset($snapshot);
        $archive = gzopen($archiveFile, 'wb6');
        if ($archive === false) throw new RuntimeException('تعذر فتح ملف النسخة الاحتياطية.');
        backupWrite($archive, MRASIM_BACKUP_HEADER);
        backupWriteEntry($archive, 'mrasim.sqlite', $sqliteFile, true);
        backupWriteEntry($archive, 'app.key', $secret);
        if ($db->config['demo'] ?? false) backupWriteEntry($archive, 'demo.flag', "1\n");
        foreach ($files as $relative => $path) backupWriteEntry($archive, $relative, $path, true);
        backupWrite($archive, "{\"complete\":true}\n");
        $closed = gzclose($archive);
        $archive = null;
        if (!$closed || !chmod($archiveFile, 0600)) throw new RuntimeException('تعذر إقفال النسخة الاحتياطية.');
        $hash = hash_file('sha256', $archiveFile);
        $size = filesize($archiveFile);
        if (!$hash || !$size || !rename($archiveFile, $directory . '/' . $name)) {
            throw new RuntimeException('تعذر حفظ نتيجة النسخ الاحتياطي.');
        }
        return ['name' => $name, 'size' => $size, 'sha256' => $hash, 'created_at' => gmdate('Y-m-d H:i:s', $now)];
    } finally {
        if (is_resource($archive)) gzclose($archive);
        if (is_file($sqliteFile)) unlink($sqliteFile);
        if (is_file($archiveFile)) unlink($archiveFile);
        rmdir($work);
    }
}

function backupRemoveStage(string $path): void
{
    foreach (new FilesystemIterator($path) as $item) {
        if ($item->isDir() && !$item->isLink()) backupRemoveStage($item->getPathname());
        else unlink($item->getPathname());
    }
    rmdir($path);
}

function backupReadEntry($archive, string $name, int $size, string $hash, string $stage): void
{
    $path = $stage . '/' . $name;
    $directory = dirname($path);
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('تعذر إنشاء مجلد استعادة الملفات.');
    }
    $file = fopen($path, 'xb');
    if ($file === false) throw new RuntimeException('تعذر إنشاء ملف الاستعادة.');
    $observed = hash_init('sha256');
    try {
        while ($size > 0) {
            $chunk = gzread($archive, min(MRASIM_BACKUP_CHUNK, $size));
            if ($chunk === false || $chunk === '' || fwrite($file, $chunk) !== strlen($chunk)) {
                throw new RuntimeException('النسخة الاحتياطية منقوصة أو مساحة الاستعادة غير كافية.');
            }
            hash_update($observed, $chunk);
            $size -= strlen($chunk);
        }
        if (!hash_equals($hash, hash_final($observed)) || !chmod($path, 0600)) {
            throw new RuntimeException('فشل التحقق من بصمة ملف الاستعادة أو صلاحياته.');
        }
    } finally {
        fclose($file);
    }
}

function restoreBackup(string $archivePath, string $target): void
{
    if (!str_starts_with($target, DIRECTORY_SEPARATOR) && !preg_match('~\A[A-Za-z]:[/\\\\]~', $target)) {
        throw new RuntimeException('حدد مسارًا مطلقًا لمجلد استعادة جديد.');
    }
    $target = rtrim($target, '/\\');
    $parent = realpath(dirname($target));
    $target = $parent ? $parent . DIRECTORY_SEPARATOR . basename($target) : '';
    $public = realpath(__DIR__ . '/../public');
    if (!$parent || !$target || file_exists($target) || is_link($target) || ($public && str_starts_with($target, $public . DIRECTORY_SEPARATOR))) {
        throw new RuntimeException('حدد مجلدًا جديدًا خارج مجلد الويب وداخل مسار موجود.');
    }
    if (!is_readable($archivePath) || !is_file($archivePath)) throw new RuntimeException('ملف النسخة الاحتياطية غير متاح للقراءة.');
    $archive = gzopen($archivePath, 'rb');
    if ($archive === false) throw new RuntimeException('تعذر فتح النسخة الاحتياطية.');
    $stage = $parent . DIRECTORY_SEPARATOR . '.mrasim-restore-' . bin2hex(random_bytes(8));
    $seen = [];
    try {
        privateBackupDirectory($stage);
        if (gzgets($archive, 128) !== MRASIM_BACKUP_HEADER) throw new RuntimeException('تنسيق النسخة الاحتياطية غير مدعوم.');
        while (true) {
            $line = gzgets($archive, 1024);
            if ($line === false || !str_ends_with($line, "\n")) throw new RuntimeException('النسخة الاحتياطية منقوصة.');
            $entry = json_decode($line, true, 8, JSON_THROW_ON_ERROR);
            if ($entry === ['complete' => true]) break;
            $name = $entry['path'] ?? null;
            $size = $entry['bytes'] ?? null;
            $hash = $entry['sha256'] ?? null;
            $known = is_string($name) && (in_array($name, ['mrasim.sqlite', 'app.key', 'demo.flag'], true)
                || (str_starts_with($name, 'files/') && backupAttachmentPath(substr($name, 6)) === $name));
            if (!$known || isset($seen[$name]) || !is_int($size) || $size < 0 || !is_string($hash) || !preg_match('/\A[0-9a-f]{64}\z/', $hash)) {
                throw new RuntimeException('تتضمن النسخة الاحتياطية سجل ملفات غير صالح.');
            }
            if (($name === 'app.key' && ($size < 32 || $size > 4096)) || ($name === 'demo.flag' && $size !== 2)) {
                throw new RuntimeException('تتضمن النسخة الاحتياطية إعدادات غير صالحة.');
            }
            backupReadEntry($archive, $name, $size, $hash, $stage);
            $seen[$name] = true;
        }
        if (gzread($archive, 1) !== '' || !isset($seen['app.key'], $seen['mrasim.sqlite'])) {
            throw new RuntimeException('محتوى النسخة الاحتياطية غير مكتمل.');
        }
        $snapshot = backupDatabaseRead($stage . '/mrasim.sqlite');
        $tables = $snapshot->query("SELECT name FROM sqlite_master WHERE type = 'table'")->fetchAll(PDO::FETCH_COLUMN);
        if (array_diff(array_keys(MRASIM_ENTITIES), $tables) || $snapshot->query('PRAGMA integrity_check(1)')->fetchColumn() !== 'ok'
            || $snapshot->query('PRAGMA foreign_key_check')->fetch() !== false) {
            throw new RuntimeException('قاعدة بيانات النسخة الاحتياطية غير صالحة للاستعادة.');
        }
        backupAttachmentFiles($snapshot, $stage);
        unset($snapshot);
        if (file_exists($target) || is_link($target) || !rename($stage, $target)) {
            throw new RuntimeException('تعذر تثبيت مجلد البيانات المستعاد.');
        }
    } finally {
        gzclose($archive);
        if (is_dir($stage)) backupRemoveStage($stage);
    }
}
