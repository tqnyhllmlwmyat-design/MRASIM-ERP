<?php
declare(strict_types=1);
require_once __DIR__.'/../src/sync/BranchCentralTopology.php';
$c=require __DIR__.'/../src/app/config.php';$db=new Database($c);
$f=unpackJson(file_get_contents(getenv('QA_SEED_FIXTURE')));
foreach($f['registrations'] as $r){
 $n=$r['registration'];$bundle=unpackJson(file_get_contents(getenv('QA_TOPOLOGY_OUTPUT').'/'.$n['node'].'.mrasimtopology'));
 $root=base64_decode($bundle['root_public_key']);$secret=base64_decode($r['secret']);
 $id=BranchRuntimeIdentity::validate(['v'=>1,'org'=>$n['org'],'node'=>$n['node'],'root_public'=>$bundle['root_public_key'],'node_secret'=>base64_encode($secret),'manifest'=>$bundle['manifest_wire'],'peers'=>[$bundle['peer']]]);
 if($id->partition()!==$n['branch']||$bundle['candidate_sha256']!==BranchCentralTopology::loadForActivation($db,$n['org'],$root)['candidate_sha256'])throw new RuntimeException('Downloaded branch topology does not match pinned candidate.');
}
if(BranchRuntimeIdentity::exists($c)||BranchCentralFence::markerPresent($db)||BranchRuntimeBarrier::durableMarker($db))throw new RuntimeException('UI created runtime or fence unexpectedly.');
echo "PASS downloaded topology bundles independently verified using actual recipient private identities; no final runtime or durable fence\n";
