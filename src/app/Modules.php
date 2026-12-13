<?php
declare(strict_types=1);
function moduleFlags(array $org): array {
    $raw=$org['booking_policy']??null;
    $p=is_array($raw)?$raw:unpackJson($raw);
    $m=$p['modules']??[];
    return ['customers'=>($m['customers']??((int)($org['public_listing']??0)===1))===true,
        'suppliers'=>($m['suppliers']??true)===true];
}
function moduleBool(mixed $v): bool {
    if (!is_bool($v)) throw new Fault(422,'اختر تفعيل الوحدة أو تعطيلها صراحةً.');
    return $v;
}
function moduleChoices(array $data, array $defaults): array {
    foreach (['customers','suppliers'] as $k) if (array_key_exists($k,$data)) $defaults[$k]=moduleBool($data[$k]);
    return $defaults;
}
function requireModule(Context $ctx,string $key): void {
    if (!moduleFlags($ctx->org)[$key]) throw new Fault(403,$key==='customers'?'بوابة العملاء غير مفعلة.':'وحدة الموردين غير مفعلة؛ استخدم التنفيذ الداخلي.');
}
function moduleAudienceAllowed(array $flags,bool $staff,bool $supplier,bool $historicalSupplier): bool {
    return $staff || ($historicalSupplier ? ($flags['suppliers'] && $supplier) : $flags['customers']);
}
