<?php
declare(strict_types=1);
foreach (['pdo_mysql','sodium','zip','openssl','mbstring','fileinfo'] as $ext) {
    if (!extension_loaded($ext)) {fwrite(STDERR,"Missing PHP extension: $ext\n");exit(1);}
}
echo "PHP ".PHP_VERSION." required extensions available\n";
