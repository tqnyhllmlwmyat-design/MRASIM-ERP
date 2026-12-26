<?php
declare(strict_types=1);
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchCentralFence.php';
require_once __DIR__.'/BranchRuntimeReceiver.php';
require_once __DIR__.'/BranchCenterLeaseGate.php';
require_once __DIR__.'/BranchLocalRuntimeActivation.php';
require_once __DIR__.'/BranchRuntimeSender.php';

/** The only normal application entry point for an independent runtime.
 * Caller MUST hold the existing shared maintenance lock until request exit.
 * Activation/staging is a separate exclusive-lock path; never inferred here. */
final class BranchRuntimeBootstrap
{
    private static ?WeakMap $opened=null;
    private function __construct(private readonly BranchRuntimeIdentity $identity,private readonly string $mode,
        private readonly ?BranchRuntimeReceiver $receiver=null,private readonly ?BranchRuntimeSender $sender=null,
        private readonly ?string $fenceWire=null,private readonly ?string $bindingWire=null,private readonly ?int $leaseExpiry=null,private readonly ?string $leaseDigest=null){}
    private static function pinnedRoot(Database $db,BranchRuntimeIdentity $id):void{
        $org=requireId($id->organization());$dedupe=hash('sha256','MRASIM:seed-root-signer:v1:'.$id->organization(),true);
        $rows=$db->all("SELECT * FROM audit_events WHERE org_id=? AND (result_code='BRANCH_SEED_SIGNER_PINNED' OR dedupe_key=?) LIMIT 2",[bytes($org),bytes($dedupe)]);
        if(count($rows)!==1)throw new InvalidArgumentException('Exactly one organization signer pin required');
        $r=$rows[0];$expected=['org'=>$id->organization(),'root_public_key'=>base64_encode($id->rootPublic()),'root_key_sha256'=>hash('sha256',$id->rootPublic())];
        $actual=unpackJson($r['event_details']);ksort($actual);$sorted=$expected;ksort($sorted);
        if($actual!==$sorted||$r['org_id']!==$org||$r['unit_id']!==$org||$r['entity_id']!==$org||$r['dedupe_key']!==$dedupe||
            $r['event_kind']!=='DOMAIN_ACTION'||$r['result_code']!=='BRANCH_SEED_SIGNER_PINNED'||!preg_match('/\Auser:[a-f0-9]{32}\z/D',$r['created_actor']))
            throw new InvalidArgumentException('Organization root signer pin rejected');
        $input=['id'=>$r['id'],'org_id'=>$org,'unit_id'=>$org,'event_kind'=>'DOMAIN_ACTION','event_details'=>$expected,
            'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],'dedupe_key'=>$dedupe,'result_code'=>'BRANCH_SEED_SIGNER_PINNED','entity_id'=>$org];
        foreach($input as $k=>$v)if(is_string($v)&&binaryField($k))$input[$k]=hex($v);
        ksort($input);
        if(!hash_equals($r['event_digest'],hash('sha256',packJson([$r['created_actor'],$input]),true)))
            throw new InvalidArgumentException('Organization root signer pin event rejected');
    }
    public static function open(Database $db):?self{
        migrationAssertNotRetired($db);
        if(self::pendingMarkers($db->config))throw new Fault(503,'الخادم معزول لحين التحقق من التثبيت.');
        if(self::$opened!==null&&isset(self::$opened[$db]))return self::$opened[$db];
        if(!BranchRuntimeIdentity::exists($db->config)&&!BranchRuntimeBarrier::durableMarker($db))return null;
        try{
            if(!$db->mysql)throw new InvalidArgumentException('Independent MySQL runtime required');
            $id=BranchRuntimeIdentity::load($db->config);
            if($id===null)throw new InvalidArgumentException('Independent private runtime missing');
            if($id->partition()!==$id->organization()){
                $runtime=self::branch($db,$id);
                self::$opened??=new WeakMap();self::$opened[$db]=$runtime;
                return $runtime;
            }
            self::pinnedRoot($db,$id);
            $guard=new BranchCentralFence($db,$id->organization(),$id->rootPublic(),$id->node(),$id->nodePublic(),$id->nodeSecret());
            $fenceWire=$guard->loadAndBind();
            $manifest=$guard->boundManifest();$bound=$guard->boundFence();
            if(!hash_equals($manifest->wireSha256(),hash('sha256',$id->manifestWire())))
                throw new InvalidArgumentException('Private topology differs from durable center marker');
            $leaseGate=new BranchCenterLeaseGate($db,$id,$manifest,$fenceWire);
            $receiver=new BranchRuntimeReceiver($db,$manifest,$id->node(),$id->nodeSecret(),$bound,array_column($id->peers(),'profile'),$leaseGate,$id);
            $marker=$db->one("SELECT event_details FROM audit_events WHERE result_code='BRANCH_CENTER_FENCED_V1' AND created_actor='sync-center-fence:v1'");
            $details=unpackJson($marker['event_details']??null);$bindingWire=$details['binding_wire']??null;
            if(!is_string($bindingWire)||($details['proof_wire']??null)!==$fenceWire)throw new InvalidArgumentException('Durable center binding unavailable');
            $runtime=new self($id,'CENTRAL_FENCED',$receiver,null,$fenceWire,$bindingWire);
            self::$opened??=new WeakMap();self::$opened[$db]=$runtime;
            return $runtime;
        }catch(Throwable $e){
            // Do not log private identity, signed bodies, credentials or paths.
            throw new Fault(503,'تعذر التحقق من مرجعية الخادم المستقل؛ تم إيقاف الطلب حفاظاً على البيانات.');
        }
    }

    private static function pendingMarkers(array $config):bool{
        $storage=$config['storage']??null;if(!is_string($storage)||$storage==='')return false;
        $root=dirname($storage);
        foreach([$root.'/branch-seed.pending',$root.'/recovery.pending',$storage.'/.migration-quarantine'] as $p)
            if(file_exists($p)||is_link($p))return true;
        return false;
    }
    private static function branch(Database $db,BranchRuntimeIdentity $id):self{
        // Seed digest is loaded from the actual local immutable import marker,
        // never accepted from an HTTP parameter or workstation config.
        $rows=$db->all("SELECT event_details FROM audit_events WHERE org_id=? AND result_code='BRANCH_FRESH_SEED_IMPORTED_V1' AND created_actor='system:fresh-seed' LIMIT 2",
            [bytes(requireId($id->organization()))]);
        if(count($rows)!==1)throw new InvalidArgumentException('Exact local seed marker required');
        $d=unpackJson($rows[0]['event_details']);$seed=$d['seed_sha256']??null;
        if(!is_string($seed)||!preg_match('/\A[a-f0-9]{64}\z/D',$seed))throw new InvalidArgumentException('Invalid local seed digest');
        $activation=new BranchLocalRuntimeActivation($db,$id,$seed);
        $summary=$activation->loadAndBind();
        $sender=BranchRuntimeSender::bind($db,$id,$activation->boundFence());
        return new self($id,'BRANCH_ACTIVE',null,$sender,null,null,$summary['expires_at'],$summary['lease_sha256']);
    }
    /** Native setup CLI only, called with exact two quarantine markers present
     * and exclusive setup maintenance lock. This proves bound source runtime
     * prior to final publication; it must never be used by a public handler. */
    public static function preflightBranch(Database $db):self{
        if(PHP_SAPI!=='cli')throw new Fault(403,'Native setup operation only.');
        migrationAssertNotRetired($db);
        $root=dirname((string)($db->config['storage']??''));
        foreach([$root.'/branch-seed.pending'=>'STAGED',$root.'/recovery.pending'=>'BRANCH_SEED_STAGED'] as $file=>$expected)
            if(is_link($file)||!is_file($file)||file_get_contents($file)!==$expected)throw new Fault(503,'Exact setup quarantine required.');
        if(file_exists($db->config['storage'].'/.migration-quarantine')||is_link($db->config['storage'].'/.migration-quarantine'))throw new Fault(503,'Conflicting migration quarantine.');
        $id=BranchRuntimeIdentity::load($db->config);
        if(!$id||$id->partition()===$id->organization())throw new Fault(503,'Verified branch identity required.');
        return self::branch($db,$id);
    }
    public static function verifiedFor(Database $db):?self{return self::$opened[$db]??null;}
    public function identity():BranchRuntimeIdentity{return $this->identity;}
    public function centralEvidence():array{
        if($this->mode!=='CENTRAL_FENCED'||$this->fenceWire===null||$this->bindingWire===null)throw new Fault(403,'Verified center evidence required.');
        return ['centralBindingWire'=>$this->bindingWire,'fenceWire'=>$this->fenceWire];
    }
    public function mode():string{return $this->mode;}
    public function leaseExpiry():?int{return $this->leaseExpiry;}
    public function leaseDigest():?string{return $this->leaseDigest;}
    public function receiver():BranchRuntimeReceiver{return $this->receiver??throw new Fault(503,'Center receiver unavailable.');}
    public function sender():BranchRuntimeSender{return $this->sender??throw new Fault(503,'Local branch sender unavailable.');}
}
