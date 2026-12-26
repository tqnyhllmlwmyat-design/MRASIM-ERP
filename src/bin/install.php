#!/usr/bin/env php
<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once dirname(__DIR__) . '/app/Seed.php';
require_once dirname(__DIR__) . '/app/MigrationControl.php';

function mrasimInstallerUsage(): void
{
    fwrite(STDOUT, <<<'USAGE'
تهيئة مراسيم
  php bin/install.php --demo
  php bin/install.php --owner-email=EMAIL --owner-name=NAME --org-name=NAME --password-file=FILE

يمكن تمرير كلمة مرور المدير في MRASIM_OWNER_PASSWORD. يتطلب التثبيت PHP 8.2+ مع PDO وOpenSSL.
عند استخدام MySQL أنشئ قاعدة فارغة واربطها عبر MRASIM_DB_DSN أو config/local.php.

USAGE
    );
}

$options = getopt('', ['demo', 'owner-email:', 'owner-name:', 'org-name:', 'password-file:', 'help']);
if (array_key_exists('help', $options)) {
    mrasimInstallerUsage();
    exit;
}
$lock = null;
try {
    if (PHP_VERSION_ID < 80200 || !extension_loaded('pdo') || !extension_loaded('openssl')) {
        throw new RuntimeException('يلزم PHP 8.2 أو أحدث، مع PDO وOpenSSL.');
    }
    $config = require dirname(__DIR__) . '/app/config.php';
    $demo = array_key_exists('demo', $options);
    $storage = $config['storage'];
    if (!is_dir($storage) && !mkdir($storage, 0700, true) && !is_dir($storage)) {
        throw new RuntimeException('تعذّر إنشاء مجلد البيانات.');
    }
    $lock = fopen($storage . '/install.lock', 'c');
    if ($lock === false || !flock($lock, LOCK_EX)) {
        throw new RuntimeException('تعذّر قفل التهيئة.');
    }
    if ($config['secret'] === '' && is_file($storage . '/app.key')) {
        $config['secret'] = trim((string) file_get_contents($storage . '/app.key'));
    }
    if ($config['secret'] === '') {
        $key = bin2hex(random_bytes(32));
        if (file_put_contents($storage . '/app.key', $key . PHP_EOL, LOCK_EX) === false) {
            throw new RuntimeException('تعذّر تثبيت مفتاح التطبيق.');
        }
        chmod($storage . '/app.key', 0600);
        $config['secret'] = $key;
    }
    localKey($config, 'installation');
    $previousUmask = umask(0077);
    $db = new Database($config);
    $db->install();
    migrationAssertActive($db);
    $existing = $db->one("SELECT booking_policy FROM org_units WHERE unit_kind = 'ORG' AND public_slug = ?", [$config['public_slug']]);
    if ($existing !== null) {
        if ($demo !== (bool) (unpackJson($existing['booking_policy'])['is_demo'] ?? false)) {
            throw new RuntimeException('قاعدة البيانات مهيأة لمنشأة في وضع مختلف. اختر قاعدة ومسار بيانات مستقلين.');
        }
        if ($demo && !is_file($storage . '/demo.flag')) {
            if (file_put_contents($storage . '/demo.flag', "demo\n", LOCK_EX) === false) {
                throw new RuntimeException('تعذّر حفظ علامة وضع المعاينة.');
            }
        }
        fwrite(STDOUT, "مراسيم مهيأ بالفعل.\n");
        exit;
    }

    if ($demo) {
        $owner = ['email' => 'admin@mrasim.test', 'name' => 'إدارة صالة اللؤلؤة', 'password' => MRASIM_DEMO_PASSWORD];
    } else {
        if (!isset($options['owner-email'], $options['owner-name'])) {
            mrasimInstallerUsage();
            throw new RuntimeException('أدخل اسم مدير المنشأة وبريده الإلكتروني.');
        }
        $password = isset($options['password-file'])
            ? file_get_contents((string) $options['password-file'])
            : getenv('MRASIM_OWNER_PASSWORD');
        if (!is_string($password)) {
            throw new RuntimeException('أدخل كلمة المرور عبر ملف محلي أو MRASIM_OWNER_PASSWORD.');
        }
        $owner = [
            'email' => authNormalizedEmail($options['owner-email']),
            'name' => label($options['owner-name'], 160),
            'password' => authNewPassword(rtrim($password, "\r\n")),
        ];
    }
    $name = label($options['org-name'] ?? 'صالة اللؤلؤة', 180);
    initializeMrasim($db, $owner, $name, $demo);
    if ($demo) {
        if (file_put_contents($storage . '/demo.flag', "demo\n", LOCK_EX) === false) {
            throw new RuntimeException('تعذّر حفظ علامة وضع المعاينة.');
        }
        fwrite(STDOUT, "تم تثبيت قاعدة المعاينة وبياناتها. حساب الإدارة admin@mrasim.test وكلمة المرور " . MRASIM_DEMO_PASSWORD . PHP_EOL);
    } else {
        fwrite(STDOUT, "تم تثبيت قاعدة مراسيم وحساب مدير المنشأة.\n");
    }
    umask($previousUmask);
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . PHP_EOL);
    exit(1);
} finally {
    if (is_resource($lock)) {
        fclose($lock);
    }
}
