<?php
declare(strict_types=1);
// Engineering observation/receiver adapter only. No UI operation is replaced.
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../src/sync/BranchOfflineLeaseIssuer.php';
require_once __DIR__.'/../src/app/BranchSeedExport.php';
function check(bool $v,string $label):void{if(!$v)throw new RuntimeException($label);echo "PASS engineering $label\n";}
function localConfig(array $c,string $letter):array{$c['db_dsn']='mysql:host=127.0.0.1;port='.getenv("QA_DISTRIBUTED_${letter}_PORT").';dbname=transport;charset=utf8mb4';$c['storage']=getenv("QA_DISTRIBUTED_${letter}_STORAGE");$c['secret']=getenv("QA_DISTRIBUTED_${letter}_KEY");return $c;}
$c=require __DIR__.'/../src/app/config.php';$f=unpackJson(file_get_contents(getenv('QA_DISTRIBUTED_FIXTURE')));$center=new Database($c);$runtime=BranchRuntimeBootstrap::open($center);$receiver=$runtime->receiver();
$mode=$argv[1]??'';$letter=$argv[2]??'A';$lc=localConfig($c,$letter);$branch=new Database($lc);$id=BranchRuntimeIdentity::load($lc);$peer=$id->peers()[$id->node()]['profile'];
$outbox=new BranchBatchOutbox($branch,$id->authority(),$id->node(),$peer->recipient(),$id->nodeSecret(),$peer->epoch());
$path=parse_url($peer->endpoint(),PHP_URL_PATH);$packets=$outbox->pending();
if($mode==='transfer'){
 BranchRuntimeBootstrap::open($branch);
 check(count($packets)>0,"$letter actual UI-generated signed outbox packets");
 foreach($packets as $packet){
  $r=$receiver->handle('POST','application/json',$path,$packet['wire'],true);
  check($r['status']===200,"$letter genuine signed packet through real center receiver guard");
  $outbox->acknowledge($r['body'],$peer->peerKey());
 }
}elseif($mode==='denied'){
 check(count($packets)>0,"$letter actual queued packets retained for denial");
 foreach($packets as $packet){$r=$receiver->handle('POST','application/json',$path,$packet['wire'],true);check($r['status']===403,"$letter receiver denied expired/revoked authority");}
}elseif($mode==='renew'){
 startAppSession($c);$owner=$center->one("SELECT * FROM users WHERE email_normalized='distributedowner@local.mrasim.invalid'");authActivateSession(authCreateSession($center,$owner,false));
 $lease=BranchSeedExport::renewBranchLease($c,['org'=>$f['org'],'receipt_wire'=>$f[$letter]['receipt_wire'],'previous_lease_sha256'=>$f[$letter]['lease_sha256'],'confirm_renewal'=>true],$_SESSION['csrf']);
 check($lease['state']==='LEASE_RENEWED'&&$lease['sequence']===2,'explicit root verified successor issued');
 $activation=new BranchLocalRuntimeActivation($branch,$id,$f[$letter]['seed_sha256']);$result=$activation->renew($lease['wire']);
 $newDb=new Database($lc);$verified=BranchRuntimeBootstrap::open($newDb);check($verified->mode()==='BRANCH_ACTIVE'&&$verified->leaseExpiry()===$lease['expires_at'],'explicit verified successor bound on fresh local runtime');
}elseif($mode==='revoke-center'){
 // Synthetic QA fault injection to demonstrate receiver current policy denies.
 $center->execute("UPDATE role_grants SET state='REVOKED' WHERE id=?",[bytes(requireId($f[$letter]['grant']))]);
 check($center->get('role_grants',requireId($f[$letter]['grant']))['state']==='REVOKED','central simulated grant revocation');
}elseif($mode==='revoke-local'){
 // Synthetic corruption/revocation negative, no product revocation UI claim.
 $branch->execute("UPDATE role_grants SET state='REVOKED' WHERE id=?",[bytes(requireId($f[$letter]['grant']))]);
 try{BranchRuntimeBootstrap::open(new Database($lc));throw new RuntimeException('Local revoke unexpectedly opened');}
 catch(Fault $e){check($e->status===503,'local runtime detects selected grant revocation');}
}else throw new RuntimeException('Unexpected QA mode');
