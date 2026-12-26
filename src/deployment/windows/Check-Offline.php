<?php
declare(strict_types=1);
foreach (['pdo_mysql','sodium','zip','openssl','mbstring','fileinfo','curl'] as $ext) {
    if (!extension_loaded($ext)) {fwrite(STDERR,"Missing PHP extension: $ext\n");exit(1);}
}
if (!defined('CURLOPT_PINNEDPUBLICKEY') || !function_exists('curl_init')) {fwrite(STDERR,"Missing pinned HTTPS client\n");exit(1);}
echo "PHP ".PHP_VERSION." required extensions available\n";
