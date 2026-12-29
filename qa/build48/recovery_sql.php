<?php
declare(strict_types=1);
require __DIR__.'/../../src/app/Core.php';
$db=new Database(require __DIR__.'/../../src/app/config.php');
$rows=$db->all("SELECT state,used_at FROM auth_records WHERE issuer_key='BUILD48_RECOVERY'");
if(count($rows)!==2)throw new RuntimeException('Missing durable requests');
foreach($rows as $row)if($row['state']!=='CONSUMED'||!$row['used_at'])throw new RuntimeException('Request not consumed');
foreach($db->all("SELECT secret_digest FROM auth_records WHERE credential_kind='PASSWORD' AND state='ACTIVE'") as $row)
    if(!str_starts_with($row['secret_digest'],'$argon2id$'))throw new RuntimeException('Non-Argon2id password');
echo "Stored Argon2id and consumed SQL recovery records confirmed\n";
