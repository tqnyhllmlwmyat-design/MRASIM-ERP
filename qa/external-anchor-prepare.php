<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows')exit(2);
require_once __DIR__.'/../src/app/Auth.php';
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
require_once __DIR__.'/../src/sync/BranchExternalAccess.php';
function signedExternal(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
$secret=null;$phase='ENTRY';
try{
 $mode=$argv[1]??'';$config=require __DIR__.'/../src/app/config.php';
 $scope=realpath((string)getenv('RUNNER_TEMP'));$data=realpath(dirname($config['storage']));
 if(!$scope||!$data||!str_starts_with(strtolower(str_replace('\\','/',$data)),strtolower(str_replace('\\','/',$scope)).'/'))throw new RuntimeException('Synthetic isolated runner only.');
 $phase='RUNTIME';$db=new Database($config);$rt=BranchRuntimeBootstrap::open($db);
 if(!$rt||$rt->mode()!=='BRANCH_ACTIVE')throw new RuntimeException('Verified synthetic branch required.');
 $id=$rt->identity();
 if($mode==='verify'){
  $user=requireId($argv[2]);$row=$db->get('users',$user);
  if(!$row||$row['state']!=='SUSPENDED'||BranchExternalAccess::permitted($db,$row))throw new RuntimeException('Revoked account unexpectedly enabled.');
  echo "PASS repaired actual runtime verifies and customer remains revoked\n";exit(0);
 }
 if($mode!=='prepare'||$argc!==3)throw new RuntimeException();
 $signer=realpath($argv[2]);
 if(!$signer||!str_starts_with(strtolower(str_replace('\\','/',$signer)),strtolower(str_replace('\\','/',$scope)).'/'))throw new RuntimeException();
 $secret=file_get_contents($signer);
 if(!is_string($secret)||strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||!hash_equals($id->rootPublic(),sodium_crypto_sign_publickey_from_secretkey($secret)))throw new RuntimeException();
 // Engineering fixture only: synthetic controlled global policy already approved.
 // The actual native repair itself is exclusively operated through visible controls.
 $phase='POLICY_FIXTURE';$org=requireId($id->organization());$row=$db->get('org_units',$org);$policy=unpackJson($row['booking_policy']);$policy['modules']['customers']=true;
 $db->pdo->prepare('UPDATE org_units SET booking_policy=? WHERE id=?')->execute([packJson($policy),$org]);
 $now=time();$expiry=$rt->leaseExpiry();if(!is_int($expiry)||$expiry<=$now+120)throw new RuntimeException('Insufficient test lease window.');
 $user=hex(newId());
 $body=['v'=>1,'purpose'=>'MRASIM_BRANCH_EXTERNAL_ACCESS','action'=>'ENROLL','org'=>$id->organization(),'partition'=>$id->partition(),'node'=>$id->node(),
  'revision'=>$id->authority()->revision(),'epoch'=>$id->peers()[$id->node()]['profile']->epoch(),'lease_sha256'=>$rt->leaseDigest(),'lease_expires_at'=>$expiry,
  'user'=>$user,'username'=>'qa-anchor-customer','audience'=>'CUSTOMER','supplier'=>null,'role'=>null,'grant'=>null,'permission'=>null,'role_code'=>null,'seat_no'=>null,
  'sequence'=>1,'previous_sha256'=>null,'issued_at'=>$now,'redeem_by'=>min($now+60,$expiry),'expires_at'=>$expiry,'invitation'=>hex(newId())];
 $phase='ENROLL';$wire=signedExternal($body,$secret);
 if(BranchExternalAccess::redeem(new Context($db),['wire'=>$wire,'password'=>'Synthetic-local-anchor-password!'])['state']!=='ENROLLED')throw new RuntimeException();
 $phase='REVOKE';$body['action']='REVOKE';$body['sequence']=2;$body['previous_sha256']=hash('sha256',$wire);$body['invitation']=hex(newId());
 if(BranchExternalAccess::redeem(new Context($db),['wire'=>signedExternal($body,$secret)])['state']!=='REVOKED')throw new RuntimeException();
 $phase='ANCHOR_PREFIX';$anchor=$config['storage'].'/branch-external-acceptance-v1/'.$user.'-0002.sha256';
 $exact=file_get_contents($anchor);
 if(!is_string($exact)||!preg_match('/\A[a-f0-9]{64}\n\z/D',$exact))throw new RuntimeException();
 // Exact prefix simulates only interrupted private anchor publication in this disposable fixture.
 file_put_contents($anchor,substr($exact,0,12));
 try{BranchRuntimeBootstrap::open(new Database($config));throw new RuntimeException('Unrepaired runtime accepted.');}catch(Fault $denied){}
 echo packJson(['user'=>$user,'sequence'=>2,'anchor_sha256'=>trim($exact),'prefix'=>substr($exact,0,12)]).PHP_EOL;
}catch(Throwable $e){fwrite(STDERR,"External anchor engineering fixture refused; phase=".$phase."; line=".$e->getLine()."; class=".get_class($e).".\n");exit(1);}
finally{if(is_string($secret))sodium_memzero($secret);}
