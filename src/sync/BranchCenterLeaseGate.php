<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchOfflineLeaseIssuer.php';

/** Concrete center-only inbound authorization. The lease is never provided by
 * a replication HTTP request. Read exact durable root-signed issuance,
 * current grant and central staff policy for each request and before commit. */
final class BranchCenterLeaseGate
{
    private const RESULT='BRANCH_OFFLINE_LEASE_ISSUED_V1';
    private const GRANT='BRANCH_CENTER_GRANT_ISSUED_V1';
    private const COMMIT_MARGIN=2;
    private readonly string $fenceSha;
    public function __construct(private readonly Database $db,private readonly BranchRuntimeIdentity $identity,
        private readonly BranchAuthorityManifest $authority,string $fenceWire){
        if(!$db->mysql||$identity->partition()!==$identity->organization()||$authority->organization()!==$identity->organization()||
            $authority->partitionForNode($identity->node())!==$authority->organization()||
            !hash_equals($authority->wireSha256(),hash('sha256',$identity->manifestWire()))||strlen($fenceWire)>32768)
            throw new InvalidArgumentException('Verified center lease runtime required.');
        // Actual bootstrap has already verified and bound the center fence;
        // independently bind the exact proof to the durable center marker.
        $f=self::decode($fenceWire);self::fields($f,['body','issuer_sig','node_sig']);
        $body=self::b64($f['body']);self::verifySignature($body,$f['issuer_sig'],$identity->rootPublic());
        self::verifySignature($body,$f['node_sig'],$identity->nodePublic());
        $v=self::decode($body);self::fields($v,['v','purpose','org','revision','manifest_sha256','central_node','server_uuid','database_name','center_binding_sha256','fence_id','declaration']);
        $physical=$db->one('SELECT @@server_uuid server_uuid,DATABASE() database_name');
        $rows=$db->all("SELECT org_id,unit_id,entity_id,event_details FROM audit_events WHERE result_code='BRANCH_CENTER_FENCED_V1' AND created_actor='sync-center-fence:v1' LIMIT 2");
        if(count($rows)!==1||$rows[0]['org_id']!==requireId($identity->organization())||$rows[0]['unit_id']!==requireId($identity->organization())||
            $rows[0]['entity_id']!==requireId($identity->node())||(unpackJson($rows[0]['event_details'])['proof_wire']??null)!==$fenceWire||
            $v['v']!==1||$v['purpose']!=='MRASIM_CENTER_FENCE_DECLARATION'||$v['declaration']!=='CENTRAL_PARTITION_ONLY'||
            $v['org']!==$identity->organization()||$v['revision']!==$authority->revision()||$v['manifest_sha256']!==$authority->wireSha256()||
            $v['central_node']!==$identity->node()||$v['server_uuid']!==($physical['server_uuid']??null)||$v['database_name']!==($physical['database_name']??null))
            throw new InvalidArgumentException('Actual durable center lease fence mismatch.');
        $this->fenceSha=hash('sha256',$fenceWire);
    }
    public function matches(Database $db,BranchAuthorityManifest $m,string $center):bool{
        return $this->db===$db&&$this->authority===$m&&$this->identity->node()===$center;
    }
    private static function fail():never{throw new InvalidArgumentException('Invalid center lease evidence.');}
    private static function fields(array $d,array $keys):void{$a=array_keys($d);sort($a);sort($keys);if($a!==$keys)self::fail();}
    private static function decode(string $wire):array{
        if(strlen($wire)>32768)self::fail();
        $a=json_decode($wire,true,16,JSON_THROW_ON_ERROR);
        if(!is_array($a)||packJson($a)!==$wire)self::fail();return $a;
    }
    private static function b64(mixed $v):string{
        if(!is_string($v)||$v===''||($raw=base64_decode($v,true))===false||base64_encode($raw)!==$v)self::fail();return $raw;
    }
    private static function verifySignature(string $body,mixed $encoded,string $key):void{
        $sig=self::b64($encoded);if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$key))self::fail();
    }
    private function signed(string $wire):array{
        $f=self::decode($wire);self::fields($f,['body','sig']);$body=self::b64($f['body']);
        self::verifySignature($body,$f['sig'],$this->identity->rootPublic());return self::decode($body);
    }
    private static function digest(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))self::fail();return $v;
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))self::fail();return $v;
    }
    private static function ids(mixed $v):void{
        if(!is_array($v)||!array_is_list($v)||count($v)<1||count($v)>128)self::fail();
        foreach($v as $id)self::id($id);$sorted=$v;sort($sorted,SORT_STRING);
        if($v!==$sorted||count(array_unique($v))!==count($v))self::fail();
    }
    private static function timestamp(string $s):int{
        $d=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$s,new DateTimeZone('UTC'));
        if(!$d||$d->format('Y-m-d H:i:s.u')!==$s)self::fail();return $d->getTimestamp();
    }
    private function event(string $code,string $org,string $node,string $key,bool $permitRenewal=false):array{
        // Exact dedupe lookup and competing marker detection; a future
        // successor cannot silently fall back to a stale initial lease.
        $query="SELECT * FROM audit_events WHERE dedupe_key=? OR (org_id=? AND entity_id=? AND result_code=?";
        $args=[bytes($key),bytes(requireId($org)),bytes(requireId($node)),$code];
        if($permitRenewal)$query.=" OR org_id=? AND entity_id=? AND result_code='BRANCH_OFFLINE_LEASE_RENEWED_V1'";
        if($permitRenewal){$args[]=bytes(requireId($org));$args[]=bytes(requireId($node));}
        $query.=") LIMIT 2";
        $rows=$this->db->all($query,$args);if(count($rows)!==1)self::fail();return $rows[0];
    }
    private static function integrity(array $r,array $details,string $org,string $branch,string $entity,string $code,string $kind,string $key):void{
        $actual=unpackJson($r['event_details']);$expected=$details;ksort($actual);ksort($expected);
        if($actual!==$expected||$r['org_id']!==requireId($org)||$r['unit_id']!==requireId($branch)||$r['entity_id']!==requireId($entity)||
            $r['event_kind']!==$kind||$r['result_code']!==$code||$r['dedupe_key']!==$key||$r['reason_code']!==null||
            !preg_match('/\Auser:[a-f0-9]{32}\z/D',$r['created_actor']))self::fail();
        $data=['id'=>$r['id'],'org_id'=>$r['org_id'],'unit_id'=>$r['unit_id'],'event_kind'=>$kind,'event_details'=>$details,
            'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],'result_code'=>$code,'entity_id'=>$r['entity_id'],'dedupe_key'=>$key];
        foreach($data as $k=>$v)if(is_string($v)&&binaryField($k))$data[$k]=hex($v);ksort($data);
        if(!is_string($r['event_digest'])||!hash_equals($r['event_digest'],hash('sha256',packJson([$r['created_actor'],$data]),true)))self::fail();
    }
    private function grant(array $l):void{
        $key=hash('sha256',packJson(['MRASIM:center-enrollment:v1',self::GRANT,$l['org'],$l['node']]),true);
        $r=$this->event(self::GRANT,$l['org'],$l['node'],$key);
        $d=unpackJson($r['event_details']);self::fields($d,['org','branch','node','seed_sha256','grant_wire','grant_sha256','expires_at']);
        if(!is_string($d['grant_wire'])||$d['grant_sha256']!==hash('sha256',$d['grant_wire'])||$d['grant_sha256']!==$l['grant_sha256'])self::fail();
        $g=$this->signed($d['grant_wire']);self::fields($g,['v','purpose','org','revision','node','partition','epoch','server_uuid','database_name','staged_summary_sha256','seed_sha256','center_fence_sha256','expires_at','grant_id','state','write_authority','replication_enabled']);
        foreach(['org','revision','node','partition','epoch','server_uuid','database_name','seed_sha256','center_fence_sha256'] as $k)if($g[$k]!==$l[$k])self::fail();
        self::digest($g['staged_summary_sha256']);self::id($g['grant_id']);
        if($g['v']!==1||$g['purpose']!=='MRASIM_BRANCH_ACTIVATION_GRANT'||$g['state']!=='GRANT_STAGED'||$g['write_authority']!==false||
            $g['replication_enabled']!==false||!is_int($g['expires_at'])||$g['expires_at']<=self::timestamp($r['occurred_at'])||
            self::timestamp($r['occurred_at'])>$l['issued_at'])self::fail();
        // Original grant may expire after the branch's accepted receipt;
        // the current root-signed lease attests that exact receipt digest.
        self::integrity($r,['org'=>$l['org'],'branch'=>$l['partition'],'node'=>$l['node'],'seed_sha256'=>$l['seed_sha256'],
            'grant_wire'=>$d['grant_wire'],'grant_sha256'=>$l['grant_sha256'],'expires_at'=>$g['expires_at']],
            $l['org'],$l['partition'],$l['node'],self::GRANT,'DOMAIN_ACTION',$key);
    }
    private function registration(array $l,BranchPeerProfile $p):void{
        $key=hash('sha256','MRASIM:branch-node:v1:'.$l['org'].':'.$l['node'],true);
        $r=$this->event('BRANCH_NODE_STAGED',$l['org'],$l['node'],$key);
        self::integrity($r,['org'=>$l['org'],'branch'=>$l['partition'],'node'=>$l['node'],'public_key'=>base64_encode($p->peerKey()),
            'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false],$l['org'],$l['partition'],$l['node'],'BRANCH_NODE_STAGED','MIGRATION_EVENT',$key);
    }
    /** Throws generic authorization fault. Commit checks run under the same
     * organization-locked transaction as the replica/receipt. A conservative
     * margin prevents accepting near expiry; DB commit is issued while valid,
     * but an OS/DB stall after that instant cannot be timed absolutely. */
    public function assertPeer(BranchPeerProfile $p,bool $insideTransaction=false):void{
        try{
            $entry=$this->identity->peers()[$p->sender()]??null;
            if(!$entry||($entry['profile']??null)!==$p||!is_string($entry['wire_sha256']??null)||
                !$p->isReceiverFor($this->authority,$this->identity->node(),$this->identity->nodePublic())||
                ($insideTransaction&&(!$this->db->inManagedTransaction()||!$this->db->pdo->inTransaction())))self::fail();
            $org=$this->identity->organization();$node=$p->sender();$key=hash('sha256',packJson(['MRASIM:branch-offline-lease:v1',$org,$node]),true);
            $r=$this->event(self::RESULT,$org,$node,$key,true);$d=unpackJson($r['event_details']);
            self::fields($d,['v','org','branch','node','receipt_sha256','lease_sha256','lease_wire','authorization_sha256','permission_snapshot_sha256','issued_at','expires_at','lease_id']);
            if(!is_string($d['lease_wire'])||$d['lease_sha256']!==hash('sha256',$d['lease_wire']))self::fail();
            $l=$this->signed($d['lease_wire']);
            self::fields($l,['v','purpose','org','partition','node','revision','epoch','manifest_sha256','receipt_sha256','seed_sha256','grant_sha256','center_fence_sha256','profile_sha256',
                'server_uuid','database_name','user','role_ids','grant_ids','issued_at','expires_at','lease_id']);
            foreach(['manifest_sha256','receipt_sha256','seed_sha256','grant_sha256','center_fence_sha256','profile_sha256'] as $k)self::digest($l[$k]);
            self::id($l['user']);self::id($l['lease_id']);self::ids($l['role_ids']);self::ids($l['grant_ids']);
            $now=time();$eventTime=self::timestamp($r['occurred_at']);$center=$this->db->one('SELECT @@server_uuid u');
            if($l['v']!==1||$l['purpose']!=='MRASIM_BRANCH_OFFLINE_LEASE'||$l['org']!==$org||$l['node']!==$node||$l['partition']!==$p->partition()||
                $l['revision']!==$this->authority->revision()||$l['epoch']!==$p->epoch()||$l['manifest_sha256']!==$this->authority->wireSha256()||
                $l['center_fence_sha256']!==$this->fenceSha||$l['profile_sha256']!==$entry['wire_sha256']||
                !is_string($l['server_uuid'])||!preg_match('/\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\z/D',$l['server_uuid'])||
                $l['server_uuid']===($center['u']??null)||!is_string($l['database_name'])||!preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',$l['database_name'])||
                !is_int($l['issued_at'])||!is_int($l['expires_at'])||$l['issued_at']>$eventTime||$eventTime>$now||
                $l['issued_at']<1||$l['expires_at']<=$now+self::COMMIT_MARGIN||$l['expires_at']-$l['issued_at']>86400)self::fail();
            $authSha=self::digest($d['authorization_sha256']);$permSha=self::digest($d['permission_snapshot_sha256']);
            self::integrity($r,['v'=>1,'org'=>$org,'branch'=>$l['partition'],'node'=>$node,'receipt_sha256'=>$l['receipt_sha256'],
                'lease_sha256'=>hash('sha256',$d['lease_wire']),'lease_wire'=>$d['lease_wire'],'authorization_sha256'=>$authSha,'permission_snapshot_sha256'=>$permSha,
                'issued_at'=>$l['issued_at'],'expires_at'=>$l['expires_at'],'lease_id'=>$l['lease_id']],$org,$l['partition'],$node,self::RESULT,'DOMAIN_ACTION',$key);
            $this->registration($l,$p);$this->grant($l);
            $cap=BranchOfflineLeaseIssuer::assertCurrentPolicy($this->db,$l,$this->identity->rootPublic(),$authSha,$permSha);
            if($l['expires_at']>$cap||$l['expires_at']<=time()+self::COMMIT_MARGIN)self::fail();
        }catch(Throwable $e){throw new Fault(403,'Branch offline lease unavailable.');}
    }
}
