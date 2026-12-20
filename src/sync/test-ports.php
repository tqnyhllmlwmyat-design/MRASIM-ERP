<?php
declare(strict_types=1);
// Test services publish random host ports in CI; local runs retain their defaults.
function syncQaPort(int $default): int
{
    $key = match ($default) {33306 => 'SYNC_QA_PORT_A',33307 => 'SYNC_QA_PORT_B',default => throw new RuntimeException('Unknown QA service')};
    $value = getenv($key);
    if ($value === false || $value === '') return $default;
    if (!ctype_digit($value) || (int)$value < 1 || (int)$value > 65535) throw new RuntimeException('Invalid QA service port');
    return (int)$value;
}
