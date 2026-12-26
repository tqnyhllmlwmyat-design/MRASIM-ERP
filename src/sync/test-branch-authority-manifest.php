<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
$path=__DIR__.'/BranchAuthorityManifest.php';
if(!is_file($path))throw new RuntimeException('RED: branch authority manifest validator not implemented');
require_once $path;
function check(bool $ok,string $name):void{if(!$ok)throw new RuntimeException($name);echo "PASS $name\n";}
function rejects(callable $f,string $name):void{try{$f();}catch(InvalidArgumentException $e){echo "PASS $name\n";return;}throw new RuntimeException("Expected refusal: $name");}
$org=str_repeat('1',32);$root=str_repeat('2',32);$branchA=str_repeat('3',32);$branchB=str_repeat('4',32);
$nodeA=str_repeat('5',32);$nodeB=str_repeat('6',32);$alien=str_repeat('7',32);
$secret=sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());$key=sodium_crypto_sign_publickey_from_secretkey($secret);
function signManifest(array $data,string $secret): string{
    $raw=packJson($data);
    return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$secret))]);
}
$spec=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>$org,'revision'=>1,'central_node'=>$root,'branches'=>[
    ['branch'=>$branchA,'node'=>$nodeA,'epoch'=>1],['branch'=>$branchB,'node'=>$nodeB,'epoch'=>1]
]];
$wire=signManifest($spec,$secret);
$m=BranchAuthorityManifest::verify($wire,$key,$org);
check($m->revision()===1,'verified revision');
check($m->writer($org)===$root && $m->writer($branchA)===$nodeA && $m->writer($branchB)===$nodeB,'one writer per branch and global central writer');
check(!$m->permits($root,$branchA,1) && !$m->permits($nodeA,$branchB,1) && !$m->permits($nodeA,$org,1),'cross-branch and global authority rejected');
check($m->permits($nodeA,$branchA,1) && !$m->permits($nodeA,$branchA,2),'exact writer and epoch only');
check($m->writer($alien)===null && !$m->permits($alien,$alien,1),'unknown branch fails closed');
rejects(fn()=>BranchAuthorityManifest::verify($wire,$key,$alien),'wrong organization rejected');
$other=sodium_crypto_sign_publickey(sodium_crypto_sign_keypair());
rejects(fn()=>BranchAuthorityManifest::verify($wire,$other,$org),'unpinned signer rejected');
$t=$spec;$t['branches'][1]['branch']=$branchA;rejects(fn()=>BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org),'duplicate branch rejected');
$t=$spec;$t['branches'][1]['node']=$nodeA;rejects(fn()=>BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org),'duplicate node rejected');
$t=$spec;$t['branches'][0]['node']=$root;rejects(fn()=>BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org),'central node cannot double-act as independent branch');
$t=$spec;$t['branches'][0]['epoch']=0;rejects(fn()=>BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org),'bad epoch rejected');
$t=$spec;$t['branches'][0]['branch']=$org;rejects(fn()=>BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org),'global root may not be branch');
$t=$spec;$t['unexpected']=true;rejects(fn()=>BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org),'unknown fields rejected');
$t=$spec;$t['revision']=2;$next=BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org);
$next->assertSafeSuccessor($m);check(true,'unchanged authority map newer revision accepted');
rejects(fn()=> $m->assertSafeSuccessor($next),'stale revision rejected');
$t['branches'][0]['node']=$alien;$t['branches'][0]['epoch']=2;$takeover=BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org);
rejects(fn()=> $takeover->assertSafeSuccessor($m),'writer change blocked until separately verified handover protocol');
$t=$spec;$t['revision']=2;array_pop($t['branches']);$removed=BranchAuthorityManifest::verify(signManifest($t,$secret),$key,$org);
rejects(fn()=> $removed->assertSafeSuccessor($m),'authority removal requires separately verified fencing');
echo "Authority manifest contract passed (does not enable replication).\n";
