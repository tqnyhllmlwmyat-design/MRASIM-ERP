<?php
declare(strict_types=1);

$project = dirname(__DIR__);
$env = static function (string $key, mixed $default = null): mixed {
    $value = getenv($key);
    return $value === false || $value === '' ? $default : $value;
};
$flag = static fn(mixed $value): bool => filter_var($value, FILTER_VALIDATE_BOOL);
$localPath = $project . '/config/local.php';
$local = is_file($localPath) ? require $localPath : [];
if (!is_array($local)) {
    throw new RuntimeException('config/local.php must return an array.');
}

$normalizePath = static fn(string $path): string => rtrim(str_replace('\\', '/', $path), '/');
$storage = $normalizePath((string) $env('MRASIM_STORAGE', $local['storage'] ?? $project . '/var'));
$absolute = str_starts_with($storage, '/') || (PHP_OS_FAMILY === 'Windows' && preg_match('~^[a-z]:/~i', $storage));
if (!$absolute || $storage === '' || preg_match('~(?:^|/)[.]{1,2}(?:/|$)~', $storage)) {
    throw new RuntimeException('MRASIM storage must be an absolute path outside public/.');
}
$publicDir = $normalizePath(realpath($project . '/public') ?: $project . '/public');
$ancestor = $storage;
$segments = [];
while (!file_exists($ancestor)) {
    $parent = dirname($ancestor);
    if ($parent === $ancestor) break;
    array_unshift($segments, basename($ancestor));
    $ancestor = $parent;
}
$storageReal = $normalizePath(realpath($ancestor) ?: $ancestor);
if ($segments) $storageReal .= '/' . implode('/', $segments);
if (PHP_OS_FAMILY === 'Windows') {
    $publicDir = strtolower($publicDir);
    $storageReal = strtolower($storageReal);
}
if ($storageReal === $publicDir || str_starts_with($storageReal, $publicDir . '/')) {
    throw new RuntimeException('MRASIM storage must be outside public/.');
}
$localKeyFile = $storage . '/app.key';
$localKey = is_file($localKeyFile) ? trim((string) file_get_contents($localKeyFile)) : '';

$config = array_replace([
    'storage' => $storage,
    'db_dsn' => 'sqlite:' . $storage . '/mrasim.sqlite',
    'db_user' => null,
    'db_password' => null,
    'secret' => $localKey,
    'demo' => is_file($storage . '/demo.flag'),
    'mail_enabled' => false,
    'mail_from' => 'noreply@mrasim.test',
    'public_slug' => 'alluluah',
    'base_url' => '',
    'trust_proxy' => false,
    'trusted_proxy_addresses' => [],
    'timezone' => 'Asia/Aden',
    'currency' => 'YER-OLD',
], $local, [
    'storage' => $storage,
]);
$config['db_dsn'] = $env('MRASIM_DB_DSN', $config['db_dsn']);
$config['db_user'] = $env('MRASIM_DB_USER', $config['db_user']);
$config['db_password'] = $env('MRASIM_DB_PASSWORD', $config['db_password']);
$config['secret'] = $env('MRASIM_APP_KEY', $config['secret']);
$config['demo'] = $flag($env('MRASIM_DEMO', $config['demo']));
$config['mail_enabled'] = $flag($env('MRASIM_MAIL_ENABLED', $config['mail_enabled']));
$config['mail_from'] = $env('MRASIM_MAIL_FROM', $config['mail_from']);
$config['public_slug'] = $env('MRASIM_PUBLIC_SLUG', $config['public_slug']);
$config['base_url'] = rtrim((string) $env('MRASIM_BASE_URL', $config['base_url']), '/');
$config['trust_proxy'] = $flag($env('MRASIM_TRUST_PROXY', $config['trust_proxy']));
$trusted=$env('MRASIM_TRUSTED_PROXY_ADDRESSES',$config['trusted_proxy_addresses']);
if(is_string($trusted))$trusted=array_map('trim',explode(',',$trusted));
if(!is_array($trusted))throw new RuntimeException('Invalid trusted proxy address list.');
$config['trusted_proxy_addresses']=array_values(array_unique(array_filter($trusted,static fn($ip)=>is_string($ip)&&filter_var($ip,FILTER_VALIDATE_IP))));
$config['timezone'] = $env('MRASIM_TIMEZONE', $config['timezone']);
$config['currency'] = $env('MRASIM_CURRENCY', $config['currency']);

date_default_timezone_set('UTC');
return $config;
