<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
if(!is_file(__DIR__.'/BranchFreshSeed.php'))throw new RuntimeException('RED: fresh-only sealed seed not implemented');
require_once __DIR__.'/BranchFreshSeed.php';
require_once __DIR__.'/../app/Modules.php';

function check(bool $condition,string $name):void{if(!$condition)throw new RuntimeException($name);echo "PASS $name\n";}
function reject(callable $f,string $name):void{try{$f();}catch(Fault|InvalidArgumentException|PDOException $e){echo "PASS $name\n";return;}throw new RuntimeException('Expected rejection: '.$name);}
function openDb(string $port):Database{
 if(!ctype_digit($port))throw new RuntimeException('MySQL test port missing');
 return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);
}
function num(Database $db,string $table):int{return (int)$db->one("SELECT COUNT(*) AS n FROM `$table`")['n'];}
$a=openDb((string)getenv('SYNC_QA_PORT_A'));$b=openDb((string)getenv('SYNC_QA_PORT_B'));
check($a->one('SELECT @@server_uuid AS u')['u']!==$b->one('SELECT @@server_uuid AS u')['u'],'independent MySQL servers');
$a->install();$b->install();
$org=newId();$branch=newId();$sibling=newId();$node=hex(newId());$user=newId();$otherUser=newId();$role=newId();$otherRole=newId();$perm=newId();$grant=newId();
$root=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$rootPub=sodium_crypto_sign_publickey_from_secretkey($root);
$receiver=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$receiverPub=sodium_crypto_sign_publickey_from_secretkey($receiver);
$wrongReceiver=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
$a->tx(null,function()use($a,$org,$branch,$sibling,$user,$otherUser,$role,$otherRole,$perm,$grant){
 $a->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'FRESHQA','display_name'=>'Seed organization','public_slug'=>'fresh-seed-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'USD','hold_minutes'=>30,'public_contact'=>['display_phone'=>'SYNTHETIC-private-contact']], 'fixture');
 foreach([[$branch,'A'],[$sibling,'B']] as [$id,$code])$a->insert('org_units',['id'=>$id,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE'],'fixture');
 foreach([[$user,'Approved branch employee'],[$otherUser,'Sibling employee']] as [$id,$name]){
  $a->insert('users',['id'=>$id,'display_name'=>$name,'email_normalized'=>hex($id).'@example.test','state'=>'ACTIVE','locale'=>'ar','auth_epoch'=>21],'fixture');
  $a->insert('auth_records',['user_id'=>$id,'credential_kind'=>'PASSWORD','issuer_key'=>'LOCAL','secret_digest'=>'SYNTHETIC-PASSWORD-DIGEST','state'=>'ACTIVE'],'fixture');
 }
 foreach([[$role,'BRANCH_A'],[$otherRole,'BRANCH_B']] as [$id,$code])$a->insert('roles',['id'=>$id,'org_id'=>$org,'role_code'=>$code,'label'=>$code,'audience'=>'STAFF','scope_allowed'=>'UNIT_ONLY','unit_kind_allowed'=>'BRANCH','state'=>'ACTIVE'],'fixture');
 $a->insert('role_permissions',['id'=>$perm,'org_id'=>$org,'role_id'=>$role,'permission_code'=>'bookings','state'=>'ENABLED'],'fixture');
 foreach([[$grant,$branch,$user,$role],[newId(),$sibling,$otherUser,$otherRole]] as [$id,$unit,$usr,$r])$a->insert('role_grants',['id'=>$id,'org_id'=>$org,'unit_id'=>$unit,'user_id'=>$usr,'role_id'=>$r,'audience'=>'STAFF','scope_mode'=>'UNIT','valid_from'=>utc(),'state'=>'ACTIVE'],'fixture');
});
$expires=time()+300;
$wire=BranchFreshSeed::export($a,hex($org),hex($branch),$node,$receiverPub,$root,$expires);
$digest=hash('sha256',$wire);
check(method_exists(BranchFreshSeed::class,'preflight'),'pure preflight API available before any target DB access');
$summary=BranchFreshSeed::preflight($wire,$digest,hex($org),hex($branch),$node,$receiver,$rootPub);
check($summary===['org'=>hex($org),'branch'=>hex($branch),'recipient_node'=>$node,'expires_at'=>$expires,'sha256'=>$digest,'counts'=>['org_units'=>2,'users'=>1,'roles'=>1,'role_permissions'=>1,'role_grants'=>1]],'pure preflight returns exact public context and counts only');
reject(fn()=>BranchFreshSeed::preflight($wire,$digest,hex($org),hex($branch),$node,$wrongReceiver,$rootPub),'pure preflight rejects wrong key without target database');
$a->tx($org,function()use($a,$org,$branch,$node,$receiverPub){
 audit($a,'MIGRATION_EVENT',$org,$branch,'fixture',['org'=>hex($org),'branch'=>hex($branch),'node'=>$node,'public_key'=>base64_encode($receiverPub),'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false],['result_code'=>'BRANCH_NODE_STAGED','entity_id'=>hex2bin($node)]);
 audit($a,'COMMAND_RESULT',$org,$branch,'fixture',['action'=>'settings.branchNode','result'=>['state'=>'STAGED']],['result_code'=>'SUCCESS']);
 audit($a,'COMMAND_RESULT',$org,$branch,'fixture',['action'=>'branch.save','result'=>['id'=>hex($branch)]],['result_code'=>'SUCCESS']);
});
check(is_string(BranchFreshSeed::export($a,hex($org),hex($branch),$node,$receiverPub,$root,$expires)),'non-authorizing staged identity and topology command history permits seed export');

check(!str_contains($wire,'Approved branch employee')&&!str_contains($wire,'SYNTHETIC-PASSWORD-DIGEST'),'wire does not contain plaintext metadata or credentials');
$import=fn(string $w,string $d,string $o,string $p,string $n,string $sk,string $pk)=>BranchFreshSeed::import($b,$w,$d,$o,$p,$n,$sk,$pk);
// Synthetic root-authorized test helper: examine actual sealed plaintext as
// recipient and build malformed but cryptographically valid test envelopes.
$outer=json_decode(base64_decode(json_decode($wire,true)['body']),true);
$pair=sodium_crypto_box_keypair_from_secretkey_and_publickey(sodium_crypto_sign_ed25519_sk_to_curve25519($receiver),sodium_crypto_sign_ed25519_pk_to_curve25519($receiverPub));
$plain=sodium_crypto_box_seal_open(base64_decode($outer['cipher']),$pair);
check(is_string($plain)&&!str_contains($plain,'SYNTHETIC-PASSWORD-DIGEST')&&!str_contains($plain,'private-contact')&&!str_contains($plain,'@example.test')&&!str_contains($plain,'Sibling employee'),'decrypted payload has no credentials, private contacts, sibling data');
$v=json_decode($plain,true);
check(!isset($v['rows']['auth_records'])&&array_keys($v['rows']['users'][0])===['id','display_name','locale'],'decrypted payload contains exact safe user fields');
function resign(array $v,string $receiverPub,string $root):string{
 $cipher=sodium_crypto_box_seal(packJson($v),sodium_crypto_sign_ed25519_pk_to_curve25519($receiverPub));
 $body=packJson(['meta'=>$v['meta'],'cipher_sha256'=>hash('sha256',$cipher),'cipher'=>base64_encode($cipher)]);
 return packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$root))]);
}
function badSeed(array $bad,string $receiverPub,string $root,callable $import,string $org,string $branch,string $node,string $receiver,string $rootPub):void{
 $w=resign($bad,$receiverPub,$root);$import($w,hash('sha256',$w),$org,$branch,$node,$receiver,$rootPub);
}
$bad=$v;$bad['meta']['issued_at']=time()-60;$bad['meta']['expires_at']=time()-1;
reject(fn()=>badSeed($bad,$receiverPub,$root,$import,hex($org),hex($branch),$node,$receiver,$rootPub),'validly signed expired seed rejected on import');
$bad=$v;$bad['rows']['users'][0]['secret_digest']='SYNTHETIC-UNAPPROVED';
reject(fn()=>badSeed($bad,$receiverPub,$root,$import,hex($org),hex($branch),$node,$receiver,$rootPub),'valid signature cannot authorize unknown protected field');
$bad=$v;$bad['rows']['org_units'][1]['unit_code']=$bad['rows']['org_units'][0]['unit_code'];
reject(fn()=>badSeed($bad,$receiverPub,$root,$import,hex($org),hex($branch),$node,$receiver,$rootPub),'database constraint conflict rejects entire signed seed');
check(num($b,'org_units')===0&&num($b,'audit_events')===0,'constraint conflict rolls back prior root and audit insert including seed provenance');
$existing=newId();$b->execute('INSERT INTO auth_records (id,credential_kind,issuer_key,state,created_actor,updated_actor) VALUES (?,?,?,?,?,?)',[bytes($existing),'EMAIL_VERIFY','LOCAL','ACTIVE','fixture','fixture']);
reject(fn()=>$import($wire,$digest,hex($org),hex($branch),$node,$receiver,$rootPub),'unrelated existing identity row blocks empty-target seed');
check(num($b,'auth_records')===1&&num($b,'org_units')===0,'unrelated existing row preserved without partial topology');
$b->execute('DELETE FROM auth_records WHERE id=?',[bytes($existing)]);

reject(fn()=>$import($wire,str_repeat('a',64),hex($org),hex($branch),$node,$receiver,$rootPub),'independent digest mismatch rejected');
$tamper=$wire;$tamper[50]=$tamper[50]==='A'?'B':'A';
reject(fn()=>$import($tamper,hash('sha256',$tamper),hex($org),hex($branch),$node,$receiver,$rootPub),'tampered package rejected despite matching supplied digest');
reject(fn()=>$import($wire,$digest,hex($org),hex($branch),$node,$wrongReceiver,$rootPub),'wrong recipient key rejected');
reject(fn()=>$import($wire,$digest,hex(newId()),hex($branch),$node,$receiver,$rootPub),'wrong organization rejected');
reject(fn()=>$import($wire,$digest,hex($org),hex($sibling),$node,$receiver,$rootPub),'wrong branch rejected');
reject(fn()=>$import($wire,$digest,hex($org),hex($branch),hex(newId()),$receiver,$rootPub),'wrong node rejected');
reject(fn()=>$import($wire,$digest,hex($org),hex($branch),$node,$receiver,sodium_crypto_sign_publickey(sodium_crypto_sign_keypair())),'wrong root signature key rejected');
reject(fn()=>BranchFreshSeed::export($a,hex($org),hex($branch),$node,$receiverPub,$root,time()-1),'expired package rejected');
foreach(array_keys(MRASIM_ENTITIES) as $t)check(num($b,$t)===0,'target still empty '.$t);
$b->execute('SET SESSION FOREIGN_KEY_CHECKS=0');
reject(fn()=>$import($wire,$digest,hex($org),hex($branch),$node,$receiver,$rootPub),'session with foreign key checks disabled is refused');
$b->execute('SET SESSION FOREIGN_KEY_CHECKS=1');

$import($wire,$digest,hex($org),hex($branch),$node,$receiver,$rootPub);
$seedMarker=$b->one("SELECT event_details FROM audit_events WHERE result_code='BRANCH_FRESH_SEED_IMPORTED_V1'");
check($seedMarker!==null&&unpackJson($seedMarker['event_details'])['seed_sha256']===$digest,'successful import durable seed digest marker');
check(num($b,'org_units')===2&&$b->get('org_units',$branch)['parent_id']===$org&&$b->get('org_units',$sibling)===null,'exact organization and selected branch hierarchy only');
check($b->get('org_units',$org)['public_contact']===null&&(int)$b->get('org_units',$org)['public_listing']===0&&$b->get('org_units',$branch)['state']==='RESTRICTED','no public/private contact or public activation');
check(moduleFlags($b->get('org_units',$org))===['customers'=>false,'suppliers'=>false]&&unpackJson($b->get('org_units',$org)['booking_policy'])===['modules'=>['customers'=>false,'suppliers'=>false]],'fresh imported root explicitly disables both portals until signed policy');
check(num($b,'users')===1&&$b->get('users',$otherUser)===null&&$b->get('users',$user)['display_name']==='Approved branch employee','only selected branch user metadata');
check($b->get('users',$user)['email_normalized']===null&&$b->get('users',$user)['state']==='SUSPENDED'&&(int)$b->get('users',$user)['auth_epoch']===1&&num($b,'auth_records')===0,'no auth secrets or active login');
check(num($b,'roles')===1&&$b->get('roles',$otherRole)===null&&$b->get('roles',$role)['state']==='DISABLED','only branch role imported disabled');
check(num($b,'role_permissions')===1&&$b->get('role_permissions',$perm)['state']==='ENABLED','approved permission metadata preserved with role disabled');
check(num($b,'role_grants')===1&&$b->get('role_grants',$grant)['state']==='PENDING'&&$b->get('role_grants',$grant)['unit_id']===$branch,'branch grant pending cannot authorize');
reject(fn()=>$import($wire,$digest,hex($org),hex($branch),$node,$receiver,$rootPub),'existing populated target refuses replay');
check(num($b,'org_units')===2&&num($b,'role_grants')===1,'existing target unchanged');
$business=$a->tx($org,fn()=>$a->insert('catalog_items',['org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'NONFRESH','name'=>'Existing business data','state'=>'ACTIVE'],'fixture'));
reject(fn()=>BranchFreshSeed::export($a,hex($org),hex($branch),$node,$receiverPub,$root,time()+300),'source with branch business records refuses fresh-only export');
$a->execute('DELETE FROM catalog_items WHERE id=?',[bytes($business['id'])]);
reject(fn()=>BranchFreshSeed::export($a,hex($org),hex($branch),$node,$receiverPub,$root,time()+300),'historical business audit prevents fresh-only export even after deletion');
echo "FRESH SEED CONTRACT PASSED\n";
