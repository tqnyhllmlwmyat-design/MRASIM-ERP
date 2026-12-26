<?php
declare(strict_types=1);
require_once __DIR__.'/BranchCentralTopology.php';
require_once __DIR__.'/BranchRuntimeBootstrap.php';

/** Owner-only internal enrollment coordinator, invoked under the exclusive
 * existing maintenance lock. No generic signing function or remote config
 * from a request. Central fence must commit and bind before any grant leaves. */
final class BranchCentralEnrollment
{
    private const ISSUER='BRANCH_LOCAL_BINDING_ISSUED_V1';
    private const CONFIRMED='BRANCH_LOCAL_BINDING_CONFIRMED_V1';
    private const GRANT='BRANCH_CENTER_GRANT_ISSUED_V1';
    private static function fail(string $message):never{throw new Fault(409,$message);}
    private static function fields(array $a,array $f):void{$k=array_keys($a);sort($k);sort($f);if($k!==$f)self::fail('Unexpected enrollment fields.');}
    private static function id(mixed $s):string{if(!is_string($s)||!preg_match('/\A[a-f0-9]{32}\z/D',$s))self::fail('Invalid enrollment identity.');return $s;}
    private static function digest(mixed $s):string{if(!is_string($s)||!preg_match('/\A[a-f0-9]{64}\z/D',$s))self::fail('Invalid enrollment digest.');return $s;}
    private static function decode(string $raw,int $limit=131072):array{
        if(strlen($raw)>$limit)self::fail('Enrollment document exceeds size limit.');
        try{$d=json_decode($raw,true,16,JSON_THROW_ON_ERROR);}catch(Throwable $e){self::fail('Invalid enrollment JSON.');}
        if(!is_array($d)||packJson($d)!==$raw)self::fail('Noncanonical enrollment document.');
        return $d;
    }
    private static function b64(mixed $s,int $max=65536):string{
        if(!is_string($s)||strlen($s)>4*(int)ceil($max/3)||($d=base64_decode($s,true))===false||$d===''||strlen($d)>$max||base64_encode($d)!==$s)
            self::fail('Invalid signed enrollment bytes.');
        return $d;
    }
    private static function verify(mixed $sig,string $body,string $key):void{
        $s=self::b64($sig,64);if(strlen($s)!==64||!sodium_crypto_sign_verify_detached($s,$body,$key))self::fail('Enrollment signature rejected.');
    }
    private static function signed(string $wire,string $key):array{
        $f=self::decode($wire);self::fields($f,['body','sig']);$b=self::b64($f['body']);self::verify($f['sig'],$b,$key);
        return self::decode($b);
    }
    private static function sign(array $body,string $secret,string $name='sig'):string{
        $b=packJson($body);return packJson(['body'=>base64_encode($b),$name=>base64_encode(sodium_crypto_sign_detached($b,$secret))]);
    }
    private static function verifyEvent(array $row,array $expected,string $kind,string $org,string $unit,string $entity,string $code,?string $dedupe):void{
        $a=unpackJson($row['event_details']);ksort($a);$b=$expected;ksort($b);
        if($a!==$b||$row['org_id']!==requireId($org)||$row['unit_id']!==requireId($unit)||$row['entity_id']!==requireId($entity)||
           $row['event_kind']!==$kind||$row['result_code']!==$code||$row['dedupe_key']!==$dedupe||
           !preg_match('/\Auser:[a-f0-9]{32}\z/D',$row['created_actor']))self::fail('Enrollment audit metadata rejected.');
        $in=['id'=>$row['id'],'org_id'=>$row['org_id'],'unit_id'=>$row['unit_id'],'event_kind'=>$kind,'event_details'=>$expected,
            'trace_id'=>$row['trace_id'],'occurred_at'=>$row['occurred_at'],'result_code'=>$code,'entity_id'=>$row['entity_id']];
        if($dedupe!==null)$in['dedupe_key']=$dedupe;
        foreach($in as $k=>$v)if(is_string($v)&&binaryField($k))$in[$k]=hex($v);
        ksort($in);
        if(!hash_equals($row['event_digest'],hash('sha256',packJson([$row['created_actor'],$in]),true)))self::fail('Enrollment audit digest rejected.');
    }
    private static function dedupe(string $code,string $org,string $node):string{return hash('sha256',packJson(['MRASIM:center-enrollment:v1',$code,$org,$node]),true);}
    private static function existing(Database $db,string $code,string $org,string $branch,string $node):?array{
        $key=self::dedupe($code,$org,$node);
        $rows=$db->all("SELECT * FROM audit_events WHERE org_id=? AND (dedupe_key=? OR (result_code=? AND entity_id=?)) LIMIT 2",
            [bytes(requireId($org)),bytes($key),$code,bytes(requireId($node))]);
        if(!$rows)return null;if(count($rows)!==1)self::fail('Conflicting enrollment history.');
        $r=$rows[0];$d=unpackJson($r['event_details']);
        $order=match($code){
            self::ISSUER=>['org','branch','node','seed_sha256','manifest_sha256','body_sha256','request_sha256','issuer_sha256'],
            self::CONFIRMED=>['org','branch','node','seed_sha256','proof','proof_sha256','summary_sha256'],
            self::GRANT=>['org','branch','node','seed_sha256','grant_wire','grant_sha256','expires_at'],
            default=>self::fail('Unknown enrollment evidence.')
        };
        self::fields($d,$order);$ordered=[];foreach($order as $field)$ordered[$field]=$d[$field];
        self::verifyEvent($r,$ordered,'DOMAIN_ACTION',$org,$branch,$node,$code,$key);
        return $ordered;
    }
    private static function record(Context $ctx,string $code,string $branch,string $node,array $d):void{
        $o=hex($ctx->org['id']);$old=self::existing($ctx->db,$code,$o,$branch,$node);
        if($old!==null){if(packJson($old)!==packJson($d)){ $a=$old;$b=$d;ksort($a);ksort($b);if($a!==$b)self::fail('Conflicting immutable enrollment evidence.');}return;}
        audit($ctx->db,'DOMAIN_ACTION',$ctx->org['id'],requireId($branch),$ctx->actor,$d,['result_code'=>$code,'entity_id'=>requireId($node),'dedupe_key'=>self::dedupe($code,$o,$node)]);
    }
    private static function topology(Context $ctx,string $root):array{
        deploymentOwner($ctx);$o=hex($ctx->org['id']);
        if(strlen($root)!==64)self::fail('Invalid root signer.');
        $pending=BranchCentralTopology::loadForActivation($ctx->db,$o,sodium_crypto_sign_publickey_from_secretkey($root));
        return [$pending,BranchRuntimeIdentity::validate($pending['runtime'])];
    }
    private static function profile(BranchRuntimeIdentity $id,string $node):BranchPeerProfile{
        self::id($node);$p=$id->peers()[$node]['profile']??null;
        if(!$p instanceof BranchPeerProfile||$p->recipient()!==$id->node())self::fail('Unregistered branch peer.');
        return $p;
    }
    /** Only exact owner-exported seed provenance may be used. */
    private static function seed(Database $db,BranchRuntimeIdentity $id,string $branch,string $node,string $seed):void{
        $o=$id->organization();self::digest($seed);$root=hash('sha256',$id->rootPublic());
        $rows=$db->all("SELECT * FROM audit_events WHERE org_id=? AND unit_id=? AND entity_id=? AND result_code='BRANCH_FRESH_SEED_EXPORTED'
            AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.sha256'))=? LIMIT 2",[bytes(requireId($o)),bytes(requireId($branch)),bytes(requireId($node)),$seed]);
        if(count($rows)!==1)self::fail('Exact fresh seed export not recorded.');
        $v=unpackJson($rows[0]['event_details']);self::fields($v,['purpose','branch','recipient_node','sha256','root_key_sha256','expires_at','write_authority','replication_enabled']);
        $expected=['purpose'=>'MRASIM_BRANCH_FRESH_SEED','branch'=>$branch,'recipient_node'=>$node,'sha256'=>$seed,'root_key_sha256'=>$root,'expires_at'=>$v['expires_at'],'write_authority'=>false,'replication_enabled'=>false];
        if(!is_int($v['expires_at']))self::fail('Invalid seed provenance.');
        self::verifyEvent($rows[0],$expected,'EXPORT',$o,$branch,$node,'BRANCH_FRESH_SEED_EXPORTED',null);
        $selection=$db->all("SELECT * FROM audit_events WHERE org_id=? AND unit_id=? AND entity_id=? AND result_code='BRANCH_FRESH_SEED_SELECTION_V1'
            AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.seed_sha256'))=? LIMIT 2",[bytes(requireId($o)),bytes(requireId($branch)),bytes(requireId($node)),$seed]);
        if(count($selection)!==1)self::fail('Seed selection commitment missing.');
        $z=unpackJson($selection[0]['event_details']);self::fields($z,['v','purpose','org','branch','recipient_node','seed_sha256','root_key_sha256','grant_bindings','role_bindings']);
        $e=['v'=>1,'purpose'=>'MRASIM_BRANCH_FRESH_SEED_SELECTION','org'=>$o,'branch'=>$branch,'recipient_node'=>$node,'seed_sha256'=>$seed,'root_key_sha256'=>$root,
            'grant_bindings'=>$z['grant_bindings'],'role_bindings'=>$z['role_bindings']];
        if(!is_array($e['grant_bindings'])||!is_array($e['role_bindings'])||!$e['grant_bindings']||!$e['role_bindings'])self::fail('No branch staff selection recorded.');
        self::verifyEvent($selection[0],$e,'EXPORT',$o,$branch,$node,'BRANCH_FRESH_SEED_SELECTION_V1',
            hash('sha256',packJson(['MRASIM:branch-fresh-seed-selection:v1',$o,$branch,$node,$seed]),true));
    }
    public static function issueBinding(Context $ctx,string $root,string $requestWire):array{
        [$pending,$id]=self::topology($ctx,$root);$f=self::decode($requestWire,32768);self::fields($f,['body','sig']);$raw=self::b64($f['body']);$r=self::decode($raw);
        self::fields($r,['v','purpose','org','branch','node','node_public_key','root_key_sha256','seed_sha256','server_uuid','database_name','issued_at','expires_at','request_id']);
        $node=self::id($r['node']);$branch=self::id($r['branch']);$profile=self::profile($id,$node);self::verify($f['sig'],$raw,$profile->peerKey());
        $now=time();self::id($r['request_id']);self::digest($r['seed_sha256']);
        if($r['v']!==1||$r['purpose']!=='MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST'||$r['org']!==$id->organization()||$profile->partition()!==$branch||
            $r['node_public_key']!==base64_encode($profile->peerKey())||$r['root_key_sha256']!==hash('sha256',$id->rootPublic())||
            !is_int($r['issued_at'])||!is_int($r['expires_at'])||$r['issued_at']>$now||$r['expires_at']<=$now||$r['expires_at']-$r['issued_at']>900||
            !is_string($r['server_uuid'])||!preg_match('/\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\z/D',$r['server_uuid'])||
            $r['server_uuid']===$ctx->db->one('SELECT @@server_uuid AS u')['u']||!is_string($r['database_name'])||!preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',$r['database_name']))
            self::fail('Physical branch binding request rejected.');
        self::seed($ctx->db,$id,$branch,$node,$r['seed_sha256']);
        $body=['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY_STAGE','org'=>$id->organization(),'revision'=>$id->authority()->revision(),'node'=>$node,'partition'=>$branch,
            'epoch'=>$profile->epoch(),'node_public_key'=>$r['node_public_key'],'server_uuid'=>$r['server_uuid'],'database_name'=>$r['database_name'],
            'manifest_sha256'=>hash('sha256',$id->manifestWire()),'previous_binding_sha256'=>null,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
        $issuer=self::sign($body,$root,'issuer_sig');$record=['org'=>$id->organization(),'branch'=>$branch,'node'=>$node,'seed_sha256'=>$r['seed_sha256'],'manifest_sha256'=>$body['manifest_sha256'],
            'body_sha256'=>hash('sha256',packJson($body)),'request_sha256'=>hash('sha256',$requestWire),'issuer_sha256'=>hash('sha256',$issuer)];
        $ctx->db->tx($ctx->org['id'],function()use($ctx,$branch,$node,$record){
            $old=self::existing($ctx->db,self::ISSUER,$record['org'],$branch,$node);
            if($old!==null){$a=$old;$b=$record;unset($a['request_sha256'],$b['request_sha256']);ksort($a);ksort($b);if($a!==$b)self::fail('Different physical binding already issued.');return;}
            self::record($ctx,self::ISSUER,$branch,$node,$record);
        });
        $wire=packJson(['manifestWire'=>$id->manifestWire(),'localBindingIssuerWire'=>$issuer]);
        return ['state'=>'BINDING_ISSUED_NOT_ACTIVE','node'=>$node,'branch'=>$branch,'wire'=>$wire,'sha256'=>hash('sha256',$wire)];
    }
    private static function bindingProof(Database $db,BranchRuntimeIdentity $id,string $proof):array{
        $p=self::decode($proof);self::fields($p,['bindingWire','summary','summarySha256']);
        if(!is_string($p['bindingWire'])||!is_array($p['summary']))self::fail('Invalid binding proof.');
        $f=self::decode($p['bindingWire'],16384);self::fields($f,['body','issuer_sig','node_sig']);$raw=self::b64($f['body']);$b=self::decode($raw);
        self::fields($b,['v','purpose','org','revision','node','partition','epoch','node_public_key','server_uuid','database_name','manifest_sha256','previous_binding_sha256','state','write_authority','replication_enabled']);
        $node=self::id($b['node']);$branch=self::id($b['partition']);$peer=self::profile($id,$node);
        self::verify($f['issuer_sig'],$raw,$id->rootPublic());self::verify($f['node_sig'],$raw,$peer->peerKey());
        $issued=self::existing($db,self::ISSUER,$id->organization(),$branch,$node);
        if($issued===null||$issued['body_sha256']!==hash('sha256',$raw)||$issued['issuer_sha256']!==hash('sha256',packJson(['body'=>$f['body'],'issuer_sig'=>$f['issuer_sig']]))||
           $issued['manifest_sha256']!==hash('sha256',$id->manifestWire())||$b['org']!==$id->organization()||$b['partition']!==$peer->partition()||
           $b['node_public_key']!==base64_encode($peer->peerKey())||$b['epoch']!==$peer->epoch()||$b['revision']!==$id->authority()->revision()||
           $b['state']!=='STAGED'||$b['write_authority']!==false||$b['replication_enabled']!==false)self::fail('Binding proof differs from issued physical scope.');
        self::seed($db,$id,$branch,$node,$issued['seed_sha256']);
        $summary=['state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false,'org'=>$id->organization(),'revision'=>$b['revision'],'node'=>$node,'partition'=>$branch,'epoch'=>$b['epoch'],
            'server_uuid'=>$b['server_uuid'],'database_name'=>$b['database_name'],'organization_key_sha256'=>hash('sha256',$id->rootPublic()),'node_key_sha256'=>hash('sha256',$peer->peerKey()),
            'manifest_sha256'=>$b['manifest_sha256'],'binding_sha256'=>hash('sha256',$p['bindingWire']),'previous_binding_sha256'=>$b['previous_binding_sha256']];
        if(packJson($p['summary'])!==packJson($summary)||$p['summarySha256']!==hash('sha256',packJson($summary)))self::fail('Binding summary differs from signed evidence.');
        return ['node'=>$node,'branch'=>$branch,'seed_sha256'=>$issued['seed_sha256'],'proof'=>$proof,'summary'=>$summary,'summary_sha256'=>$p['summarySha256']];
    }
    public static function activateCenter(Context $ctx,string $root,string $candidateSha,array $proofs):array{
        [$pending,$id]=self::topology($ctx,$root);
        if($pending['candidate_sha256']!==self::digest($candidateSha)||!array_is_list($proofs)||count($proofs)!==count($id->peers()))self::fail('Every exact branch binding proof is required.');
        $verified=[];$physical=[];
        foreach($proofs as $proof){
            if(!is_string($proof))self::fail('Invalid proof file.');
            $p=self::bindingProof($ctx->db,$id,$proof);$uuid=$p['summary']['server_uuid'];
            if(isset($verified[$p['node']])||isset($physical[$uuid]))self::fail('Duplicate branch node or physical store.');
            $verified[$p['node']]=$p;$physical[$uuid]=true;
        }
        foreach($id->peers() as $node=>$unused)if(!isset($verified[$node]))self::fail('Missing exact branch proof.');
        $ctx->db->tx($ctx->org['id'],function()use($ctx,$verified,$id){foreach($verified as $node=>$p)self::record($ctx,self::CONFIRMED,$p['branch'],$node,
            ['org'=>$id->organization(),'branch'=>$p['branch'],'node'=>$node,'seed_sha256'=>$p['seed_sha256'],'proof'=>$p['proof'],'proof_sha256'=>hash('sha256',$p['proof']),'summary_sha256'=>$p['summary_sha256']]);});
        // From publication onward, ordinary legacy requests fail closed.
        // Never delete or overwrite a partial publication on error.
        BranchRuntimeIdentity::stage($ctx->db->config,$pending['runtime']);
        $state=new BranchAuthorityState($ctx->db,$id->organization(),$id->rootPublic(),$id->node(),$id->nodePublic());
        $state->stage($id->manifestWire(),$pending['binding_wire']);
        $guard=new BranchCentralFence($ctx->db,$id->organization(),$id->rootPublic(),$id->node(),$id->nodePublic(),$id->nodeSecret());
        $proof=$guard->stageAndBind($id->manifestWire(),$pending['binding_wire'],$pending['proof_wire']);
        $fresh=BranchRuntimeBootstrap::open(new Database($ctx->db->config));
        if($fresh===null||$fresh->mode()!=='CENTRAL_FENCED')self::fail('Guarded restart verification failed.');
        return ['state'=>'CENTRAL_FENCED','remote_branches_activated'=>false,'candidate_sha256'=>$candidateSha,'fence_sha256'=>hash('sha256',$proof),'branch_count'=>count($verified)];
    }
    public static function issueGrant(Context $ctx,string $root,BranchRuntimeBootstrap $runtime,string $node):array{
        deploymentOwner($ctx);$id=$runtime->identity();$peer=self::profile($id,$node);$branch=$peer->partition();$o=$id->organization();
        if($o!==hex($ctx->org['id'])||!hash_equals(sodium_crypto_sign_publickey_from_secretkey($root),$id->rootPublic())||$runtime->mode()!=='CENTRAL_FENCED')self::fail('Verified central root authority required.');
        $confirmed=self::existing($ctx->db,self::CONFIRMED,$o,$branch,$node);
        if($confirmed===null||$confirmed['proof_sha256']!==hash('sha256',$confirmed['proof']))self::fail('Verified branch proof not recorded.');
        $p=self::bindingProof($ctx->db,$id,$confirmed['proof']);$s=$p['summary'];$e=$runtime->centralEvidence();
        $old=self::existing($ctx->db,self::GRANT,$o,$branch,$node);
        if($old!==null){
            $g=self::signed($old['grant_wire'],$id->rootPublic());
            if($old['grant_sha256']!==hash('sha256',$old['grant_wire'])||$g['node']!==$node||$g['seed_sha256']!==$p['seed_sha256']||$g['staged_summary_sha256']!==$p['summary_sha256']||
               $g['center_fence_sha256']!==hash('sha256',$e['fenceWire'])||$g['expires_at']<=time())self::fail('Prior grant expired or changed; verified re-enrollment required.');
            $grant=$old['grant_wire'];
        }else{
            $g=['v'=>1,'purpose'=>'MRASIM_BRANCH_ACTIVATION_GRANT','org'=>$o,'revision'=>$s['revision'],'node'=>$node,'partition'=>$branch,'epoch'=>$s['epoch'],
                'server_uuid'=>$s['server_uuid'],'database_name'=>$s['database_name'],'staged_summary_sha256'=>$p['summary_sha256'],'seed_sha256'=>$p['seed_sha256'],
                'center_fence_sha256'=>hash('sha256',$e['fenceWire']),'expires_at'=>time()+1800,'grant_id'=>hex(newId()),'state'=>'GRANT_STAGED','write_authority'=>false,'replication_enabled'=>false];
            $grant=self::sign($g,$root);
            $ctx->db->tx($ctx->org['id'],fn()=>self::record($ctx,self::GRANT,$branch,$node,['org'=>$o,'branch'=>$branch,'node'=>$node,'seed_sha256'=>$p['seed_sha256'],'grant_wire'=>$grant,'grant_sha256'=>hash('sha256',$grant),'expires_at'=>$g['expires_at']]));
        }
        $wire=packJson(['manifestWire'=>$id->manifestWire(),'centralBindingWire'=>$e['centralBindingWire'],'fenceWire'=>$e['fenceWire'],'grantWire'=>$grant]);
        return ['state'=>'GRANT_STAGED_NOT_ACTIVE','node'=>$node,'branch'=>$branch,'wire'=>$wire,'sha256'=>hash('sha256',$wire),'expires_at'=>$g['expires_at'],'centralPublicKey'=>base64_encode($id->nodePublic()),'centralFingerprint'=>hash('sha256',$id->nodePublic())];
    }
}
