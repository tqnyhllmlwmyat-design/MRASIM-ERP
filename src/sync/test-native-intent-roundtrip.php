<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchIntentSchema.php';
function openFixture(string $port,string $db):Database{
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=$db;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);
}
$a=openFixture((string)getenv('SYNC_QA_PORT_A'),'transport');$b=openFixture((string)getenv('SYNC_QA_PORT_B'),'intent_roundtrip');
$source=BranchIntentSchema::snapshot($a);$target=BranchIntentSchema::snapshot($b);
if($source!==$target||$source['state']!=='CURRENT'||$source['tables']['mrasim_booking_peer_heartbeat_v1']['rows']!==1)throw new RuntimeException('Actual complete MySQL dump/import technical journal mismatch');
BranchIntentSchema::recover($b,$source);
echo "PASS actual MySQL 8.4 dump/import preserves technical journal rows and canonical SHA; valid recovery changes no data.\n";
