<?php
declare(strict_types=1);
require_once __DIR__.'/test-ports.php';
require __DIR__.'/../app/Core.php';
if(PHP_SAPI!=='cli'||$argc!==5)exit(2);
$db=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port='.syncQaPort(33306).';dbname=transport;charset=utf8mb4','db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD')]);
$org=hex($db->one("SELECT id FROM org_units WHERE unit_kind='ORG'")['id']);
$branches=array_map(fn($r)=>hex($r['id']),$db->all("SELECT id FROM org_units WHERE unit_kind='BRANCH' ORDER BY id"));
$nodes=[bin2hex(newId()),bin2hex(newId())];
$keys=[sodium_crypto_sign_keypair(),sodium_crypto_sign_keypair()];
foreach([0,1] as $i){
 $other=1-$i;$dir=$argv[1+$i];$pin=$argv[3+$other];
 $config=['org'=>$org,'node'=>$nodes[$i],'branch'=>$branches[$i],
 'secret'=>base64_encode(sodium_crypto_sign_secretkey($keys[$i])),
 'peers'=>[$nodes[$other]=>['branch'=>$branches[$other],'key'=>base64_encode(sodium_crypto_sign_publickey($keys[$other])),
 'url'=>'https://127.0.0.1:'.(18443+$other).'/sync.php','pin'=>$pin,'ca'=>'peer.pem']]];
 file_put_contents($dir.'/transport-node.json',packJson($config));chmod($dir.'/transport-node.json',0600);
}
echo packJson(['nodes'=>$nodes,'org'=>$org,'branches'=>$branches]);
