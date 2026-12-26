<?php
declare(strict_types=1);
/* Isolated fixture only: real staged branch activation API, synthetic root and center proof.
 * Production release is intentionally not emulated as a completed UI journey. */
require_once __DIR__.'/../src/sync/BranchRuntimeBootstrap.php';
try{
 [$script,$data,$topologyPath,$leasePath,$nodePath,$seed]=$argv;
 $topologyWire=file_get_contents($topologyPath);$topology=json_decode($topologyWire,true,20,JSON_THROW_ON_ERROR);
 $lease=file_get_contents($leasePath);$node=json_decode(file_get_contents($nodePath),true,8,JSON_THROW_ON_ERROR);
 $secret=bin2hex(random_bytes(32));$storage=realpath($data.'/storage');
 $config=['db_dsn'=>'mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4','db_user'=>'mrasim_app',
  'db_password'=>getenv('MRASIM_DB_PASSWORD'),'storage'=>$storage,'secret'=>$secret];
 $value=['v'=>1,'org'=>$topology['org'],'node'=>$topology['node'],'root_public'=>$topology['root_public_key'],
  'node_secret'=>$node['secret'],'manifest'=>$topology['manifest_wire'],'peers'=>[$topology['peer']]];
 $identity=BranchRuntimeIdentity::validate($value);$db=new Database($config);
 $engine=new BranchLocalRuntimeActivation($db,$identity,$seed);$preview=$engine->inspectLease($lease);
 if($preview['state']!=='LEASE_VERIFIED')throw new RuntimeException();
 $journal=['v'=>1,'org'=>$identity->organization(),'branch'=>$identity->partition(),'node'=>$identity->node(),'seed_sha256'=>$seed,
  'root_key_sha256'=>hash('sha256',$identity->rootPublic()),'central_key_sha256'=>hash('sha256',$identity->peers()[$identity->node()]['profile']->peerKey()),
  'topology_sha256'=>hash('sha256',$topologyWire),'lease_sha256'=>hash('sha256',$lease),'app_key_sha256'=>hash('sha256',$secret)];
 foreach(['app.key'=>$secret,'branch-activation-preparation.json'=>packJson($journal)] as $name=>$bytes){
  $f=fopen($storage.'/'.$name,'xb');if(!$f)throw new RuntimeException();fwrite($f,$bytes);fflush($f);fclose($f);
 }
 $stored=BranchRuntimeIdentity::stage($config,$value);
 $db=new Database($config);$summary=(new BranchLocalRuntimeActivation($db,$stored,$seed))->activate($lease);
 $fresh=new Database($config);$rt=BranchRuntimeBootstrap::preflightBranch($fresh);
 if($rt->mode()!=='BRANCH_ACTIVE'||!($rt->sender() instanceof BranchRuntimeSender)||$rt->leaseExpiry()!==$summary['expires_at'])throw new RuntimeException();
 echo packJson($summary+['bootstrap_verified'=>true]).PHP_EOL;sodium_memzero($secret);
}catch(Throwable $e){fwrite(STDERR,'Isolated activation fixture failed: '.get_class($e).' at '.basename($e->getFile()).':'.$e->getLine().PHP_EOL);exit(1);}
