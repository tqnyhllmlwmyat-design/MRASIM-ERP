<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityState.php';

/**
 * Immutable, signed GRANT_STAGED evidence, not write or replication authority.
 * The central proof authenticates a DECLARATION, not actual fence enforcement.
 * The seed digest must come from an independent trusted seed-verification step,
 * not from the grant or caller-controlled network input. This module does not
 * import seed data, enforce the center fence, activate, or grant permissions.
 * One journal entry per org/store deliberately forbids replacement or renewal.
 */
final class BranchActivationGrant
{
    private const ACTOR='sync-activation-grant:v1';
    private const RESULT='BRANCH_GRANT_STAGED_V1';
    private const MAX_WIRE=16384;
    private readonly BranchAuthorityState $localState;
    private readonly string $rawOrg;

    public function __construct(
        private readonly Database $db,
        private readonly string $org,
        private readonly string $rootKey,
        private readonly string $node,
        private readonly string $nodeKey,
        private readonly string $centralKey,
        private readonly ?string $expectedSeedSha256=null
    ){
        $this->rawOrg=requireId(self::id($org));self::id($node);
        if(strlen($centralKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||
           hash_equals($centralKey,$rootKey)||hash_equals($centralKey,$nodeKey))
            throw new InvalidArgumentException('Independent pinned central public key required');
        $this->localState=new BranchAuthorityState($db,$org,$rootKey,$node,$nodeKey,$expectedSeedSha256);
    }
    private static function id(mixed $s):string{
        if(!is_string($s)||preg_match('/\A[a-f0-9]{32}\z/D',$s)!==1)
            throw new InvalidArgumentException('Invalid activation grant identifier');
        return $s;
    }
    private static function digest(mixed $s):string{
        if(!is_string($s)||preg_match('/\A[a-f0-9]{64}\z/D',$s)!==1)
            throw new InvalidArgumentException('Invalid activation grant digest');
        return $s;
    }
    private static function fields(array $a,array $expected):void{
        $actual=array_keys($a);sort($actual);sort($expected);
        if($actual!==$expected)throw new InvalidArgumentException('Unexpected activation grant fields');
    }
    private static function decode(string $wire):array{
        try{$a=json_decode($wire,true,12,JSON_THROW_ON_ERROR);}
        catch(JsonException $e){throw new InvalidArgumentException('Invalid activation grant JSON',0,$e);}
        if(!is_array($a)||packJson($a)!==$wire)throw new InvalidArgumentException('Noncanonical activation grant JSON');
        return $a;
    }
    private static function b64(mixed $s):string{
        if(!is_string($s)||$s===''||($raw=base64_decode($s,true))===false||base64_encode($raw)!==$s)
            throw new InvalidArgumentException('Invalid activation grant encoding');
        return $raw;
    }
    private static function signature(mixed $sig,string $body,string $key):void{
        $raw=self::b64($sig);
        if(strlen($raw)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($raw,$body,$key))
            throw new InvalidArgumentException('Activation grant signature rejected');
    }
    private function signed(string $wire,bool $dual):array{
        if(strlen($wire)>self::MAX_WIRE)throw new InvalidArgumentException('Activation grant evidence too large');
        $a=self::decode($wire);
        self::fields($a,$dual?['body','issuer_sig','node_sig']:['body','sig']);
        $body=self::b64($a['body']);
        self::signature($a[$dual?'issuer_sig':'sig'],$body,$this->rootKey);
        if($dual)self::signature($a['node_sig'],$body,$this->centralKey);
        return self::decode($body);
    }
    private static function sha(string $wire):string{return hash('sha256',$wire);}
    private function compareFlat(mixed $a,array $expected):bool{
        if(!is_array($a))return false;
        ksort($a,SORT_STRING);ksort($expected,SORT_STRING);return $a===$expected;
    }
    private function verify(string $manifestWire,string $centralBindingWire,string $fenceWire,string $grantWire,string $seed,?array $s,?int $acceptedAt=null):array{
        self::digest($seed);
        if($this->expectedSeedSha256!==null&&!hash_equals($this->expectedSeedSha256,$seed))
            throw new InvalidArgumentException('Grant seed digest differs from verified imported seed.');
        if($s===null||$s['state']!=='STAGED'||$s['write_authority']!==false||$s['replication_enabled']!==false||
           $s['node']!==$this->node||$s['partition']===$this->org||$s['manifest_sha256']!==self::sha($manifestWire))
            throw new InvalidArgumentException('Exact current local BRANCH STAGED manifest required');
        $m=BranchAuthorityManifest::verify($manifestWire,$this->rootKey,$this->org);
        $central=$m->writer($this->org);
        if($central===null||$central===$this->node||$m->revision()!==$s['revision'])
            throw new InvalidArgumentException('Unexpected central authority identity');
        $b=$this->signed($centralBindingWire,true);
        self::fields($b,['v','purpose','org','revision','node','partition','epoch','node_public_key','server_uuid','database_name',
                         'manifest_sha256','previous_binding_sha256','state','write_authority','replication_enabled']);
        if($b['v']!==1||$b['purpose']!=='MRASIM_BRANCH_AUTHORITY_STAGE'||$b['org']!==$this->org||$b['revision']!==$s['revision']||
           $b['node']!==$central||$b['partition']!==$this->org||$b['epoch']!==1||
           !hash_equals(self::b64($b['node_public_key']),$this->centralKey)||
           !is_string($b['server_uuid'])||preg_match('/\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\z/D',$b['server_uuid'])!==1||
           $b['server_uuid']===$s['server_uuid']||
           !is_string($b['database_name'])||preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',$b['database_name'])!==1||
           $b['manifest_sha256']!==$s['manifest_sha256']||$b['state']!=='STAGED'||$b['write_authority']!==false||$b['replication_enabled']!==false)
            throw new InvalidArgumentException('Central signed binding mismatch');
        if($b['revision']===1){if($b['previous_binding_sha256']!==null)throw new InvalidArgumentException('Initial central binding predecessor must be null');}
        else self::digest($b['previous_binding_sha256']);
        $f=$this->signed($fenceWire,true);
        self::fields($f,['v','purpose','org','revision','manifest_sha256','central_node','server_uuid','database_name','center_binding_sha256','fence_id','declaration']);
        $fenceId=self::id($f['fence_id']);
        if($f['v']!==1||$f['purpose']!=='MRASIM_CENTER_FENCE_DECLARATION'||$f['org']!==$this->org||
           $f['revision']!==$s['revision']||$f['manifest_sha256']!==$s['manifest_sha256']||
           $f['central_node']!==$central||$f['server_uuid']!==$b['server_uuid']||$f['database_name']!==$b['database_name']||
           $f['center_binding_sha256']!==self::sha($centralBindingWire)||$f['declaration']!=='CENTRAL_PARTITION_ONLY')
            throw new InvalidArgumentException('Central fence declaration mismatch');
        $g=$this->signed($grantWire,false);
        self::fields($g,['v','purpose','org','revision','node','partition','epoch','server_uuid','database_name','staged_summary_sha256',
                         'seed_sha256','center_fence_sha256','expires_at','grant_id','state','write_authority','replication_enabled']);
        $grantId=self::id($g['grant_id']);$now=$acceptedAt??time();$stagedHash=self::sha(packJson($s));
        if($g['v']!==1||$g['purpose']!=='MRASIM_BRANCH_ACTIVATION_GRANT'||$g['org']!==$this->org||
           $g['revision']!==$s['revision']||$g['node']!==$s['node']||$g['partition']!==$s['partition']||$g['epoch']!==$s['epoch']||
           $g['server_uuid']!==$s['server_uuid']||$g['database_name']!==$s['database_name']||
           $g['staged_summary_sha256']!==$stagedHash||$g['seed_sha256']!==$seed||$g['center_fence_sha256']!==self::sha($fenceWire)||
           !is_int($g['expires_at'])||$g['expires_at']<=$now||
           $g['state']!=='GRANT_STAGED'||$g['write_authority']!==false||$g['replication_enabled']!==false)
            throw new InvalidArgumentException('Activation grant does not match current staging, seed, fence or expiry');
        return ['state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false,'org'=>$this->org,
                'revision'=>$s['revision'],'node'=>$s['node'],'partition'=>$s['partition'],'epoch'=>$s['epoch'],
                'server_uuid'=>$s['server_uuid'],'database_name'=>$s['database_name'],'staged_summary_sha256'=>$stagedHash,
                'seed_sha256'=>$seed,'center_fence_sha256'=>self::sha($fenceWire),'center_binding_sha256'=>self::sha($centralBindingWire),
                'central_node'=>$central,'central_server_uuid'=>$b['server_uuid'],'central_database_name'=>$b['database_name'],
                'central_key_sha256'=>self::sha($this->centralKey),'fence_id'=>$fenceId,'grant_id'=>$grantId,
                'expires_at'=>$g['expires_at'],'grant_sha256'=>self::sha($grantWire)];
    }
    private function key():string{
        return hash('sha256',packJson(['MRASIM:branch-activation-grant:v1',$this->org]),true);
    }
    private function stored(string $seed,?array $s,?int $acceptedAt=null):?array{
        $rows=$this->db->all("SELECT org_id,unit_id,entity_id,event_kind,created_actor,result_code,reason_code,dedupe_key,event_details FROM audit_events
            WHERE org_id=? AND (created_actor=? OR result_code LIKE 'BRANCH_GRANT_%') LIMIT 2",[bytes($this->rawOrg),self::ACTOR]);
        if(count($rows)===0)return null;
        if(count($rows)!==1)throw new Fault(409,'Multiple competing activation grants found.');
        try{
            $r=$rows[0];$d=unpackJson($r['event_details']);
            self::fields($d,['summary','manifest_wire','center_binding_wire','fence_wire','grant_wire']);
            foreach(['manifest_wire','center_binding_wire','fence_wire','grant_wire'] as $field)
                if(!is_string($d[$field]))throw new InvalidArgumentException('Stored activation grant evidence missing');
            $verified=$this->verify($d['manifest_wire'],$d['center_binding_wire'],$d['fence_wire'],$d['grant_wire'],$seed,$s,$acceptedAt);
            if(!$this->compareFlat($d['summary'],$verified)||$r['org_id']!==$this->rawOrg||
               $r['unit_id']!==requireId($verified['partition'])||$r['entity_id']!==requireId($verified['node'])||
               $r['event_kind']!=='MIGRATION_EVENT'||$r['created_actor']!==self::ACTOR||$r['result_code']!==self::RESULT||
               $r['reason_code']!==$verified['grant_id']||!is_string($r['dedupe_key'])||!hash_equals($this->key(),$r['dedupe_key']))
                throw new InvalidArgumentException('Stored activation grant journal mismatch');
            $d['summary']=$verified;return $d;
        }catch(InvalidArgumentException $e){throw new Fault(409,'Stored activation grant is invalid, obsolete, expired or mismatched.');}
    }

    /** Historical receipt path; never accepts an external time or expiry override. */
    public function acceptedReceiptEvidence(string $expectedSeedSha256):?array{
        if($this->expectedSeedSha256===null||!hash_equals($this->expectedSeedSha256,$expectedSeedSha256))
            throw new InvalidArgumentException('Historical receipt requires imported seed pin.');
        require_once __DIR__.'/BranchLocalActivationProof.php';
        return $this->db->tx($this->rawOrg,function()use($expectedSeedSha256){
            $receipt=BranchLocalActivationProof::verifiedReceipt($this->db,$this->org,$this->rootKey,$this->node,$this->nodeKey,$this->centralKey,$expectedSeedSha256);
            if($receipt===null)return null;
            $s=$this->localState->current();
            $old=$this->stored($expectedSeedSha256,$s,$receipt['accepted_at']);
            $g=$old['summary']??null;
            if($g===null||$receipt['grant_sha256']!==$g['grant_sha256']||$receipt['grant_id']!==$g['grant_id']||
               $receipt['grant_expires_at']!==$g['expires_at']||$receipt['center_fence_sha256']!==$g['center_fence_sha256']||
               $receipt['staged_summary_sha256']!==$g['staged_summary_sha256']||$receipt['revision']!==$g['revision']||
               $receipt['epoch']!==$g['epoch']||$receipt['partition']!==$g['partition'])
                throw new Fault(409,'Durable local receipt is not bound to the exact signed grant.');
            return ['receipt'=>$receipt,'grant'=>$g];
        });
    }

    public function current(string $expectedSeedSha256):?array{
        self::digest($expectedSeedSha256);
        return $this->db->tx($this->rawOrg,function()use($expectedSeedSha256){
            $entry=$this->stored($expectedSeedSha256,$this->localState->current());return $entry['summary']??null;
        });
    }

    public function stage(string $manifestWire,string $centralBindingWire,string $fenceWire,string $grantWire,string $expectedSeedSha256):array{
        return $this->db->tx($this->rawOrg,function()use($manifestWire,$centralBindingWire,$fenceWire,$grantWire,$expectedSeedSha256){
            $s=$this->localState->current();
            $summary=$this->verify($manifestWire,$centralBindingWire,$fenceWire,$grantWire,$expectedSeedSha256,$s);
            $old=$this->stored($expectedSeedSha256,$s);
            if($old!==null){
                if($old['manifest_wire']!==$manifestWire||$old['center_binding_wire']!==$centralBindingWire||
                   $old['fence_wire']!==$fenceWire||$old['grant_wire']!==$grantWire)
                    throw new Fault(409,'An immutable activation grant already exists; replacement is not supported.');
                return $old['summary'];
            }
            audit($this->db,'MIGRATION_EVENT',$this->rawOrg,requireId($summary['partition']),self::ACTOR,[
                'summary'=>$summary,'manifest_wire'=>$manifestWire,'center_binding_wire'=>$centralBindingWire,
                'fence_wire'=>$fenceWire,'grant_wire'=>$grantWire
            ],['entity_id'=>requireId($summary['node']),'result_code'=>self::RESULT,
               'reason_code'=>$summary['grant_id'],'dedupe_key'=>$this->key()]);
            return $summary;
        });
    }
}
