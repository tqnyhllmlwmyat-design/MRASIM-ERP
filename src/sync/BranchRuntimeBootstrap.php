<?php
declare(strict_types=1);
require_once __DIR__.'/../app/MigrationControl.php';
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchCentralFence.php';
require_once __DIR__.'/BranchRuntimeReceiver.php';

/** The only normal application entry point for an independent runtime.
 * Caller MUST hold the existing shared maintenance lock until request exit.
 * Activation/staging is a separate exclusive-lock path; never inferred here. */
final class BranchRuntimeBootstrap
{
    private static ?WeakMap $opened=null;
    private function __construct(private readonly BranchRuntimeIdentity $identity,private readonly BranchCentralFence $guard,private readonly BranchRuntimeReceiver $receiver, private readonly string $fenceWire, private readonly string $bindingWire){}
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
        if(self::$opened!==null&&isset(self::$opened[$db]))return self::$opened[$db];
        if(!BranchRuntimeIdentity::exists($db->config)&&!BranchRuntimeBarrier::durableMarker($db))return null;
        try{
            if(!$db->mysql)throw new InvalidArgumentException('Independent MySQL runtime required');
            $id=BranchRuntimeIdentity::load($db->config);
            if($id===null)throw new InvalidArgumentException('Independent private runtime missing');
            // Branch activation is deliberately disabled until its own signed
            // durable, historically verified receipt and source journal bind.
            if($id->partition()!==$id->organization())throw new InvalidArgumentException('Branch runtime activation not verified');
            self::pinnedRoot($db,$id);
            $guard=new BranchCentralFence($db,$id->organization(),$id->rootPublic(),$id->node(),$id->nodePublic(),$id->nodeSecret());
            $fenceWire=$guard->loadAndBind();
            $manifest=$guard->boundManifest();$bound=$guard->boundFence();
            if(!hash_equals($manifest->wireSha256(),hash('sha256',$id->manifestWire())))
                throw new InvalidArgumentException('Private topology differs from durable center marker');
            $receiver=new BranchRuntimeReceiver($db,$manifest,$id->node(),$id->nodeSecret(),$bound,array_column($id->peers(),'profile'));
            $marker=$db->one("SELECT event_details FROM audit_events WHERE result_code='BRANCH_CENTER_FENCED_V1' AND created_actor='sync-center-fence:v1'");
            $details=unpackJson($marker['event_details']??null);$bindingWire=$details['binding_wire']??null;
            if(!is_string($bindingWire)||($details['proof_wire']??null)!==$fenceWire)throw new InvalidArgumentException('Durable center binding unavailable');
            $runtime=new self($id,$guard,$receiver,$fenceWire,$bindingWire);
            self::$opened??=new WeakMap();self::$opened[$db]=$runtime;
            return $runtime;
        }catch(Throwable $e){
            // Do not log private identity, signed bodies, credentials or paths.
            throw new Fault(503,'تعذر التحقق من مرجعية الخادم المستقل؛ تم إيقاف الطلب حفاظاً على البيانات.');
        }
    }
    public static function verifiedFor(Database $db):?self{return self::$opened[$db]??null;}
    public function identity():BranchRuntimeIdentity{return $this->identity;}
    public function centralEvidence():array{return ['centralBindingWire'=>$this->bindingWire,'fenceWire'=>$this->fenceWire];}
    public function mode():string{return 'CENTRAL_FENCED';}
    public function receiver():BranchRuntimeReceiver{return $this->receiver;}
}
