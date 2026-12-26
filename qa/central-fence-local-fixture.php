<?php
declare(strict_types=1);
require_once __DIR__.'/../src/app/Auth.php';
require_once __DIR__.'/../src/sync/BranchFreshSeed.php';
require_once __DIR__.'/../src/sync/BranchAuthorityState.php';
require_once __DIR__.'/../src/sync/BranchActivationGrant.php';
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
$command=$argv[1]??'';$i=(int)($argv[2]??0);
$f=unpackJson(file_get_contents(getenv('QA_SEED_FIXTURE')));$dir=getenv('QA_CENTER_FILES');$c=require __DIR__.'/../src/app/config.php';
if($command==='verify-center'){
 $db=new Database($c);
 if(!BranchCentralFence::markerPresent($db)||BranchRuntimeBootstrap::open($db)?->mode()!=='CENTRAL_FENCED')throw new RuntimeException('Center guard not bound.');
 $reg=$f['registrations'][0]['registration'];$id=newId();$org=hex2bin($reg['org']);$branch=hex2bin($reg['branch']);
 try{$db->tx($org,fn()=>$db->insert('catalog_items',['id'=>$id,'org_id'=>$org,'unit_id'=>$branch,'item_kind'=>'HALL','item_code'=>'FENCE-DENY','name'=>'Must not write','state'=>'ACTIVE'],'fixture'));throw new RuntimeException('Expected branch-owned write refusal');}
 catch(Fault $e){if($db->get('catalog_items',$id)!==null)throw new RuntimeException('Rejected branch-owned row persisted');}
 echo "PASS actual persisted central guard after UI fence, branch-owned write refused and rolled back\n";exit;
}
$x=$f['registrations'][$i];$n=$x['registration'];$org=$n['org'];$branch=$n['branch'];$node=$n['node'];$secret=base64_decode($x['secret']);$pub=base64_decode($n['public_key']);
$c['db_dsn']='mysql:host=127.0.0.1;port='.getenv('QA_BRANCH_PORT_'.($i+1)).';dbname=transport;charset=utf8mb4';
$c['secret']=$x['app_secret'];$c['storage']=$dir.'/branch-storage-'.$i;if(!is_dir($c['storage']))mkdir($c['storage'],0700);
$db=new Database($c);$db->install();
$seed=file_get_contents("$dir/seed-$i.mrasimseed");$meta=unpackJson(file_get_contents("$dir/seed-$i.json"));$root=base64_decode($meta['root_public_key']);$seedSha=hash('sha256',$seed);
function signNode(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
if($command==='request'){
 BranchFreshSeed::import($db,$seed,$seedSha,$org,$branch,$node,$secret,$root);
 $body=['v'=>1,'purpose'=>'MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST','org'=>$org,'branch'=>$branch,'node'=>$node,'node_public_key'=>base64_encode($pub),'root_key_sha256'=>hash('sha256',$root),'seed_sha256'=>$seedSha]+$db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name')+['issued_at'=>time(),'expires_at'=>time()+600,'request_id'=>hex(newId())];
 file_put_contents("$dir/request-$i.mrasimbindrequest",signNode($body,$secret));
}elseif($command==='proof'){
 $package=unpackJson(file_get_contents("$dir/binding-$i.mrasimbinding"));$issuer=unpackJson($package['localBindingIssuerWire']);
 $localWire=packJson(['body'=>$issuer['body'],'issuer_sig'=>$issuer['issuer_sig'],'node_sig'=>base64_encode(sodium_crypto_sign_detached(base64_decode($issuer['body']),$secret))]);
 $st=new BranchAuthorityState($db,$org,$root,$node,$pub,$seedSha);$summary=$st->stage($package['manifestWire'],$localWire);
 file_put_contents("$dir/proof-$i.mrasimbindproof",packJson(['bindingWire'=>$localWire,'summary'=>$summary,'summarySha256'=>hash('sha256',packJson($summary))]));
}elseif($command==='grant'){
 $package=unpackJson(file_get_contents("$dir/grant-$i.mrasimgrant"));$grant=unpackJson(file_get_contents("$dir/grant-$i.json"));$g=new BranchActivationGrant($db,$org,$root,$node,$pub,base64_decode($grant['centralPublicKey']),$seedSha);
 $res=$g->stage($package['manifestWire'],$package['centralBindingWire'],$package['fenceWire'],$package['grantWire'],$seedSha);
 if($res['state']!=='GRANT_STAGED'||$res['write_authority']!==false||$db->get('org_units',hex2bin($branch))['state']!=='RESTRICTED')throw new RuntimeException('Remote branch must remain restricted after grant staging.');
 echo "PASS branch $i independently validates UI-issued grant, remains restricted\n";
}else throw new RuntimeException('Unknown fixture command');
