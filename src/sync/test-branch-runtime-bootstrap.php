<?php
declare(strict_types=1);
require_once __DIR__.'/../app/MigrationControl.php';
if(!is_file(__DIR__.'/BranchRuntimeBootstrap.php'))throw new RuntimeException('RED: production runtime bootstrap missing');
require_once __DIR__.'/BranchRuntimeBootstrap.php';
function ok(bool $v,string $s):void{if(!$v)throw new RuntimeException($s);echo "PASS $s\n";}
function deny(callable $f,string $s):void{try{$f();}catch(Fault|InvalidArgumentException $e){echo "PASS $s\n";return;}throw new RuntimeException('Expected refusal: '.$s);}
function sk():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function pk(string $s):string{return sodium_crypto_sign_publickey_from_secretkey($s);}
function wire(array $v,string $root,?string $node=null):string{$b=packJson($v);return packJson($node===null?['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$root))]:['body'=>base64_encode($b),'issuer_sig'=>base64_encode(sodium_crypto_sign_detached($b,$root)),'node_sig'=>base64_encode(sodium_crypto_sign_detached($b,$node))]);}
$dir=sys_get_temp_dir().'/mrasim-boot-'.bin2hex(random_bytes(6));mkdir($dir,0700);
$cfg=['db_dsn'=>'mysql:host=127.0.0.1;port='.getenv('SYNC_QA_PORT_A').';dbname=transport;charset=utf8mb4','db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'storage'=>$dir,'secret'=>bin2hex(random_bytes(32))];
$db=new Database($cfg);$db->install();$org=newId();$branch=newId();$uid=newId();$o=hex($org);$br=hex($branch);$center=sk();$root=sk();$local=sk();$cn=hex(newId());$ln=hex(newId());
$db->tx(null,function()use($db,$org,$branch,$uid){
 $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'ORG','display_name'=>'Bootstrap fixture','public_slug'=>'boot','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30],'fixture');
 $db->insert('org_units',['id'=>$branch,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>'A','display_name'=>'Branch A','state'=>'ACTIVE'],'fixture');
 $db->insert('users',['id'=>$uid,'display_name'=>'Owner fixture','state'=>'ACTIVE'],'fixture');
 $role=$db->insert('roles',['org_id'=>$org,'role_code'=>'OWNER','label'=>'Owner','audience'=>'STAFF','scope_allowed'=>'WITH_SUBTREE','unit_kind_allowed'=>'ORG','state'=>'ACTIVE'],'fixture');
 $db->insert('role_permissions',['org_id'=>$org,'role_id'=>$role['id'],'permission_code'=>'*','state'=>'ENABLED'],'fixture');
 $db->insert('role_grants',['org_id'=>$org,'unit_id'=>$org,'user_id'=>$uid,'role_id'=>$role['id'],'audience'=>'STAFF','scope_mode'=>'SUBTREE','valid_from'=>'2020-01-01 00:00:00.000000','state'=>'ACTIVE'],'fixture');
 $db->insert('auth_records',['user_id'=>$uid,'credential_kind'=>'PASSWORD','issuer_key'=>'LOCAL','state'=>'ACTIVE'],'fixture');
});
$m=wire(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$o,'revision'=>1,'central_node'=>$cn,'branches'=>[['branch'=>$br,'node'=>$ln,'epoch'=>1]]],$root);
$physical=$db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name');
$body=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$o,'revision'=>1,'node'=>$cn,'partition'=>$o,'epoch'=>1,'node_public_key'=>base64_encode(pk($center))]+$physical+['manifest_sha256'=>hash('sha256',$m),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
$binding=wire($body,$root,$center);
$fence=wire(['v'=>1,'purpose'=>'MRASIM_CENTER_FENCE_DECLARATION','org'=>$o,'revision'=>1,'manifest_sha256'=>hash('sha256',$m),'central_node'=>$cn]+$physical+['center_binding_sha256'=>hash('sha256',$binding),'fence_id'=>hex(newId()),'declaration'=>'CENTRAL_PARTITION_ONLY'],$root,$center);
$key=openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);$csr=openssl_csr_new(['commonName'=>'center.example.invalid'],$key);$cert=openssl_csr_sign($csr,null,$key,1);$pem='';openssl_x509_export($cert,$pem);
$peer=wire(['v'=>1,'purpose'=>'MRASIM_BRANCH_PEER_PROFILE','org'=>$o,'manifest_sha256'=>hash('sha256',$m),'revision'=>1,'sender'=>$ln,'recipient'=>$cn,'partition'=>$br,'epoch'=>1,'sender_public_key'=>base64_encode(pk($local)),'recipient_public_key'=>base64_encode(pk($center)),'endpoint'=>'https://center.example.invalid:43790/branch-sync.php','certificate_sha256'=>openssl_x509_fingerprint($cert,'sha256'),'ca_sha256'=>hash('sha256',$pem)],$root);
$identity=['v'=>1,'org'=>$o,'node'=>$cn,'root_public'=>base64_encode(pk($root)),'node_secret'=>base64_encode($center),'manifest'=>$m,'peers'=>[['wire'=>$peer,'ca'=>base64_encode($pem),'leaf'=>base64_encode($pem)]]];
try{
 ok(BranchRuntimeBootstrap::open(new Database($cfg))===null,'normal standalone store boots without distributed inputs');
 BranchRuntimeIdentity::stage($cfg,$identity);
 deny(fn()=>BranchRuntimeBootstrap::open(new Database($cfg)),'private config alone is not authority');
 $state=new BranchAuthorityState($db,$o,pk($root),$cn,pk($center));$state->stage($m,$binding);
 audit($db,'MIGRATION_EVENT',$org,$branch,'user:'.hex($uid),['org'=>$o,'branch'=>$br,'node'=>$ln,'public_key'=>base64_encode(pk($local)),'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false],['dedupe_key'=>hash('sha256','MRASIM:branch-node:v1:'.$o.':'.$ln,true),'result_code'=>'BRANCH_NODE_STAGED','entity_id'=>requireId($ln)]);
 audit($db,'DOMAIN_ACTION',$org,$org,'user:'.hex($uid),['org'=>$o,'root_public_key'=>base64_encode(pk($root)),'root_key_sha256'=>hash('sha256',pk($root))],['dedupe_key'=>hash('sha256','MRASIM:seed-root-signer:v1:'.$o,true),'result_code'=>'BRANCH_SEED_SIGNER_PINNED','entity_id'=>$org]);
 $guard=new BranchCentralFence($db,$o,pk($root),$cn,pk($center),$center);$guard->stageAndBind($m,$binding,$fence);
 $fresh=new Database($cfg);$boot=BranchRuntimeBootstrap::open($fresh);
 ok($boot!==null&&$boot->mode()==='CENTRAL_FENCED'&&$boot->receiver() instanceof BranchRuntimeReceiver,'fresh guarded normal runtime loads only verified central marker and receiver');
 $fresh->tx($org,fn()=>$fresh->update('org_units',$fresh->get('org_units',$org),['display_name'=>'Central updated'],'fixture'));
 ok($fresh->get('org_units',$org)['display_name']==='Central updated','global central edit succeeds after fresh boot');
 deny(fn()=>$fresh->tx($org,fn()=>$fresh->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'FORBIDDEN','name'=>'Forbidden','state'=>'ACTIVE'],'fixture')),'normal reopened central runtime fences branch writes');
 deny(fn()=>migrationAssertActive(new Database($cfg)),'legacy sync and recovery cannot use verified distributed store');
 $p=$dir.'/branch-runtime.json';$raw=file_get_contents($p);file_put_contents($p,'{}');
 deny(fn()=>BranchRuntimeBootstrap::open(new Database($cfg)),'corrupted private identity refuses normal startup');
 unlink($p);deny(fn()=>BranchRuntimeBootstrap::open(new Database($cfg)),'missing private identity after durable fence refuses startup');
 BranchRuntimeIdentity::stage($cfg,$identity);ok(BranchRuntimeBootstrap::open(new Database($cfg))!==null,'original authenticated identity restores guarded startup');
 $other=$cfg;$other['db_dsn']='mysql:host=127.0.0.1;port='.getenv('SYNC_QA_PORT_B').';dbname=transport;charset=utf8mb4';$otherDb=new Database($other);$otherDb->install();
 deny(fn()=>BranchRuntimeBootstrap::open($otherDb),'copied private runtime cannot authorize a different physical store');
}finally{foreach(glob($dir.'/*')?:[] as $f)unlink($f);rmdir($dir);}
