<?php
declare(strict_types=1);
require_once __DIR__.'/BranchOfflineLeaseIssuer.php';
require_once __DIR__.'/../app/Modules.php';

/** Root-signed branch-local external access, not identity or credential replication.
 * The center only authorizes already-existing user IDs and exact least-privilege
 * supplier bindings. A branch must separately verify and redeem the signed wire.
 */
final class BranchExternalAccessIssuer
{
    public const RESULT='BRANCH_EXTERNAL_ACCESS_AUTHORIZED_V1';
    public const RECOVERED='BRANCH_EXTERNAL_ACCESS_RECOVERED_V1';
    public const CONFIRMED='BRANCH_EXTERNAL_ACCESS_ACCEPTANCE_CONFIRMED_V1';
    public const RECOVERY_PURPOSE='MRASIM_BRANCH_EXTERNAL_RECOVERY_PROOF';
    private const RECOVERY_SECONDS=120;
    public const PURPOSE='MRASIM_BRANCH_EXTERNAL_ACCESS';
    public const REDEEM_SECONDS=600;
    private const MAX_HISTORY=1024;
    private const BODY=['v','purpose','action','org','partition','node','revision','epoch','lease_sha256','lease_expires_at',
        'user','username','audience','supplier','role','grant','permission','role_code','seat_no','sequence','previous_sha256',
        'issued_at','redeem_by','expires_at','invitation'];
    private const BINDING=['org','partition','node','revision','epoch','user','username','audience','supplier','role','grant','permission','role_code','seat_no'];

    private static function fail(string $message):never{throw new Fault(409,$message);}
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))self::fail('Invalid branch external identity.');
        return $v;
    }
    private static function sha(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))self::fail('Invalid branch external fingerprint.');
        return $v;
    }
    private static function alias(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-z0-9][a-z0-9_.-]{2,63}\z/D',$v)||authNormalizedEmail($v)!==$v.'@local.mrasim.invalid')self::fail('Invalid branch external local alias.');
        return $v;
    }
    private static function roleCode(mixed $v):string{
        if(!is_string($v)||$v==='OWNER'||!preg_match('/\A[A-Z][A-Z0-9_-]{0,47}\z/D',$v))self::fail('Unsupported external supplier role code.');
        return $v;
    }
    private static function fields(array $v,array $f):void{
        $k=array_keys($v);sort($k);sort($f);if($k!==$f)self::fail('Unexpected external access request fields.');
    }
    private static function decoded(string $raw):array{
        if(strlen($raw)>32768)self::fail('External authorization too large.');
        try{$v=json_decode($raw,true,12,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Invalid external authorization encoding.');}
        if(!is_array($v)||packJson($v)!==$raw)self::fail('Noncanonical external authorization.');
        return $v;
    }
    private static function base64(mixed $v):string{
        if(!is_string($v)||($b=base64_decode($v,true))===false||base64_encode($b)!==$v)self::fail('Invalid external authorization signature encoding.');
        return $b;
    }
    private static function timeOf(string $s):int{
        $d=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$s,new DateTimeZone('UTC'));
        if(!$d||$d->format('Y-m-d H:i:s.u')!==$s)self::fail('Invalid authorization audit time.');
        return $d->getTimestamp();
    }
    private static function parse(string $wire,string $root):array{
        $f=self::decoded($wire);
        if(array_keys($f)!==['body','sig'])self::fail('Invalid external authorization frame.');
        $raw=self::base64($f['body']);$sig=self::base64($f['sig']);
        if(strlen($root)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||
            !sodium_crypto_sign_verify_detached($sig,$raw,$root))self::fail('External authorization signature refused.');
        $b=self::decoded($raw);
        if(array_keys($b)!==self::BODY||$b['v']!==1||$b['purpose']!==self::PURPOSE||
            !in_array($b['action'],['ENROLL','RENEW','REVOKE'],true)||!in_array($b['audience'],['CUSTOMER','SUPPLIER'],true))self::fail('External authorization body refused.');
        foreach(['org','partition','node','user','invitation'] as $f)self::id($b[$f]);
        self::sha($b['lease_sha256']);self::alias($b['username']);
        foreach(['revision','epoch','sequence','issued_at','redeem_by','expires_at','lease_expires_at'] as $f)
            if(!is_int($b[$f])||$b[$f]<1)self::fail('Invalid external authorization scope/time.');
        if($b['partition']===$b['org']||$b['sequence']>self::MAX_HISTORY||$b['issued_at']>=$b['redeem_by']||
            $b['redeem_by']>$b['expires_at']||$b['redeem_by']-$b['issued_at']>self::REDEEM_SECONDS||
            $b['expires_at']>$b['lease_expires_at'])self::fail('External authorization duration refused.');
        if($b['action']==='ENROLL'){
            if($b['sequence']!==1||$b['previous_sha256']!==null)self::fail('Invalid initial authorization.');
        }else{
            if($b['sequence']<2)self::fail('Invalid successor authorization.');
            self::sha($b['previous_sha256']);
        }
        if($b['audience']==='CUSTOMER'){
            foreach(['supplier','role','grant','permission','role_code','seat_no'] as $f)if($b[$f]!==null)self::fail('Customer authorization cannot bind a role.');
        }else{
            foreach(['supplier','role','grant','permission'] as $f)self::id($b[$f]);
            self::roleCode($b['role_code']);if($b['seat_no']!==null)self::fail('Unsupported supplier seat binding.');
        }
        return $b;
    }
    private static function binding(array $b):array{
        $result=[];foreach(self::BINDING as $f)$result[$f]=$b[$f];return $result;
    }
    private static function key(string $org,string $node,string $user,int $sequence,?string $previous=null):string{
        // Initial identity key remains stable. Successor keys bind the exact
        // predecessor so a recovered logical sequence cannot collide with a
        // historical, now-superseded successor.
        $parts=['MRASIM:branch-external-access:v1',$org,$node,$user,$sequence];
        if($sequence>1)$parts[]=self::sha($previous);
        return hash('sha256',packJson($parts),true);
    }
    private static function recoveryKey(array $p):string{
        return hash('sha256',packJson(['MRASIM:branch-external-access-recovery:v1',$p['org'],$p['node'],$p['user'],$p['challenge'],$p['prior_issue_sha256']]),true);
    }
    private static function details(array $b,string $wire,string $ciphertext):array{
        return ['v'=>1,'org'=>$b['org'],'branch'=>$b['partition'],'node'=>$b['node'],'user'=>$b['user'],
            'sequence'=>$b['sequence'],'action'=>$b['action'],'audience'=>$b['audience'],
            'alias_sha256'=>hash('sha256',$b['username']),'authorization_sha256'=>hash('sha256',$wire),
            'authorization_ciphertext'=>$ciphertext,'issued_at'=>$b['issued_at'],'redeem_by'=>$b['redeem_by'],'expires_at'=>$b['expires_at']];
    }
    private static function same(array $a,array $b):bool{ksort($a);ksort($b);return $a===$b;}
    private static function eventIntegrity(array $row,array $expected,string $org,string $branch,string $user,string $code,string $key,int $issued,int $deadline):void{
        $at=self::timeOf($row['occurred_at']);
        if(!self::same(unpackJson($row['event_details']),$expected)||$row['org_id']!==requireId($org)||
            $row['unit_id']!==requireId($branch)||$row['entity_id']!==requireId($user)||$row['event_kind']!=='DOMAIN_ACTION'||
            $row['result_code']!==$code||$row['reason_code']!==null||$row['dedupe_key']!==$key||
            !preg_match('/\Auser:[a-f0-9]{32}\z/D',$row['created_actor'])||$at<$issued||$at>=$deadline)
            self::fail('External authorization journal metadata refused.');
        $d=['id'=>$row['id'],'org_id'=>$row['org_id'],'unit_id'=>$row['unit_id'],'event_kind'=>'DOMAIN_ACTION','event_details'=>$expected,
            'trace_id'=>$row['trace_id'],'occurred_at'=>$row['occurred_at'],'entity_id'=>$row['entity_id'],'result_code'=>$code,'dedupe_key'=>$key];
        foreach($d as $k=>$v)if(is_string($v)&&binaryField($k))$d[$k]=hex($v);
        ksort($d);
        if(!is_string($row['event_digest'])||!hash_equals($row['event_digest'],hash('sha256',packJson([$row['created_actor'],$d]),true)))
            self::fail('External authorization journal digest refused.');
    }
    private static function proof(string $wire,string $nodePublic):array{
        $f=self::decoded($wire);
        if(array_keys($f)!==['body','sig'])self::fail('Invalid external recovery proof frame.');
        $raw=self::base64($f['body']);$sig=self::base64($f['sig']);
        if(strlen($nodePublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||
            !sodium_crypto_sign_verify_detached($sig,$raw,$nodePublic))self::fail('External recovery proof node signature refused.');
        $p=self::decoded($raw);
        if(array_keys($p)!==['v','purpose','org','partition','node','revision','epoch','lease_sha256','lease_expires_at','user',
            'accepted_sequence','accepted_sha256','prior_issue_sha256','issued_at','expires_at','challenge']||
            $p['v']!==1||$p['purpose']!==self::RECOVERY_PURPOSE)self::fail('External recovery proof body refused.');
        foreach(['org','partition','node','user','challenge'] as $k)self::id($p[$k]);
        foreach(['lease_sha256','prior_issue_sha256'] as $k)self::sha($p[$k]);
        foreach(['revision','epoch','issued_at','expires_at','lease_expires_at'] as $k)
            if(!is_int($p[$k])||$p[$k]<1)self::fail('Invalid external recovery scope/time.');
        if($p['partition']===$p['org']||!is_int($p['accepted_sequence'])||$p['accepted_sequence']<0||
            $p['accepted_sequence']>self::MAX_HISTORY||$p['issued_at']>=$p['expires_at']||
            $p['expires_at']-$p['issued_at']>self::RECOVERY_SECONDS||$p['expires_at']>$p['lease_expires_at'])
            self::fail('External recovery scope or duration refused.');
        if($p['accepted_sequence']===0){if($p['accepted_sha256']!==null)self::fail('Zero recovery frontier has no accepted digest.');}
        else self::sha($p['accepted_sha256']);
        return $p;
    }
    private static function leaseEvidence(array $body,array $leases):void{
        $l=$leases[$body['lease_sha256']]['lease']??null;
        if(!$l||$body['org']!==$l['org']||$body['partition']!==$l['partition']||$body['node']!==$l['node']||
            $body['revision']!==$l['revision']||$body['epoch']!==$l['epoch']||$body['lease_expires_at']!==$l['expires_at']||
            $body['issued_at']<$l['issued_at']||$body['user']===$l['user'])
            self::fail('External journal lease scope refused.');
    }
    private static function leaseMap(array $leases):array{
        $out=[];foreach($leases as $i=>$e)$out[$e['marker']['lease_sha256']]=['lease'=>$e['lease'],'rank'=>$i];
        return $out;
    }
    private static function openCipher(Database $db,mixed $cipher):string{
        if(!is_string($cipher)||strlen($cipher)>65536)self::fail('External authorization journal ciphertext missing.');
        try{return decryptLocal($db->config,self::base64($cipher));}
        catch(Throwable){self::fail('External authorization journal encryption authentication refused.');}
    }
    private static function recoveryFields(array $p,string $proofWire,string $proofCipher,array $lost,string $state):array{
        return ['recovery_state'=>$state,'recovery_proof_sha256'=>hash('sha256',$proofWire),'recovery_proof_ciphertext'=>$proofCipher,
            'challenge'=>$p['challenge'],'accepted_sequence'=>$p['accepted_sequence'],'accepted_sha256'=>$p['accepted_sha256'],
            'prior_issue_sha256'=>$p['prior_issue_sha256'],'superseded_sha256'=>$lost];
    }
    private static function terminalDetails(array $p,string $proofWire,string $proofCipher,array $lost,int $at):array{
        return ['v'=>1,'org'=>$p['org'],'branch'=>$p['partition'],'node'=>$p['node'],'user'=>$p['user']]+
            self::recoveryFields($p,$proofWire,$proofCipher,$lost,'NO_LOCAL_ACCOUNT_REVOKED')+['reconciled_at'=>$at];
    }

    private static function confirmationKey(array $p):string{
        // One-use node challenge, independent of the selected user/issue.
        return hash('sha256',packJson(['MRASIM:branch-external-acceptance-confirmed:v1',$p['org'],$p['node'],$p['challenge']]),true);
    }
    private static function confirmationDetails(array $p,string $wire,string $cipher,int $at):array{
        return ['v'=>1,'org'=>$p['org'],'branch'=>$p['partition'],'node'=>$p['node'],'user'=>$p['user'],
            'state'=>'ALREADY_ACCEPTED','sequence'=>$p['accepted_sequence'],'accepted_sha256'=>$p['accepted_sha256'],
            'prior_issue_sha256'=>$p['prior_issue_sha256'],'lease_sha256'=>$p['lease_sha256'],
            'proof_sha256'=>hash('sha256',$wire),'challenge'=>$p['challenge'],'acceptance_proof_ciphertext'=>$cipher,'confirmed_at'=>$at];
    }
    /** Confirmations are not issuance records. Independently verify them only
     * to prevent a later recovery from regressing durable accepted evidence. */
    private static function confirmedFrontier(Database $db,string $org,string $branch,string $node,string $user,string $nodePublic,array $leases,array $effective):array{
        $map=self::leaseMap($leases);
        $rows=$db->all("SELECT * FROM audit_events WHERE (org_id=? AND unit_id=? AND entity_id=? AND result_code=?)
            OR (org_id=? AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.node'))=? AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.user'))=?
            AND JSON_EXTRACT(event_details,'$.acceptance_proof_ciphertext') IS NOT NULL) LIMIT ".(self::MAX_HISTORY+1),
            [bytes(requireId($org)),bytes(requireId($branch)),bytes(requireId($user)),self::CONFIRMED,bytes(requireId($org)),$node,$user]);
        if(count($rows)>self::MAX_HISTORY)self::fail('External acceptance confirmation history exhausted.');
        $floor=0;$seen=[];
        foreach($rows as $row){
            $d=unpackJson($row['event_details']);$cipher=$d['acceptance_proof_ciphertext']??null;$wire=self::openCipher($db,$cipher);
            $p=self::proof($wire,$nodePublic);self::leaseEvidence($p,$map);$n=$p['accepted_sequence'];$at=$d['confirmed_at']??null;
            if($p['org']!==$org||$p['partition']!==$branch||$p['node']!==$node||$p['user']!==$user||$n<1||
                $n>count($effective)||$p['accepted_sha256']!==$p['prior_issue_sha256']||
                $effective[$n-1]['sha256']!==$p['accepted_sha256']||$effective[$n-1]['body']['sequence']!==$n||
                $effective[$n-1]['body']['issued_at']>$p['issued_at']||
                $map[$effective[$n-1]['body']['lease_sha256']]['rank']>$map[$p['lease_sha256']]['rank']||
                isset($seen[$p['challenge']])||!is_int($at)||$at<$p['issued_at']||$at>=$p['expires_at'])
                self::fail('External acceptance confirmation evidence refused.');
            $seen[$p['challenge']]=true;$expected=self::confirmationDetails($p,$wire,$cipher,$at);
            self::eventIntegrity($row,$expected,$org,$branch,$user,self::CONFIRMED,self::confirmationKey($p),$at,$p['expires_at']);
            $floor=max($floor,$n);
        }
        return ['floor'=>$floor,'count'=>count($rows)];
    }
    private static function recoveryChallengeUsed(Database $db,array $p):bool{
        return $db->one("SELECT id FROM audit_events WHERE dedupe_key=? OR (org_id=? AND
            JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.node'))=? AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.challenge'))=?
            AND (result_code IN (?,?) OR JSON_EXTRACT(event_details,'$.recovery_proof_ciphertext') IS NOT NULL
                OR JSON_EXTRACT(event_details,'$.acceptance_proof_ciphertext') IS NOT NULL)) LIMIT 1",
            [bytes(self::confirmationKey($p)),bytes(requireId($p['org'])),$p['node'],$p['challenge'],self::RECOVERED,self::CONFIRMED])!==null;
    }
    /** The exact local frontier and every lost authorization must be proven.
     * Existing old wires remain in immutable history, never overwritten.
     */
    private static function recoveryPlan(array $effective,array $p,array $leaseMap):array{
        self::leaseEvidence($p,$leaseMap);
        $last=$effective?end($effective):null;$n=$p['accepted_sequence'];
        if(!$last||!empty($last['reconciled_empty'])||$p['prior_issue_sha256']!==$last['sha256']||$n>=count($effective)||
            ($n>0&&($effective[$n-1]['sha256']!==$p['accepted_sha256']||$effective[$n-1]['body']['sequence']!==$n)))
            self::fail('External recovery does not match exact current issued and accepted frontiers.');
        $suffix=array_slice($effective,$n);$lost=[];$revoked=false;
        foreach($suffix as $e){
            $b=$e['body'];
            if($b['redeem_by']>=$p['issued_at']&&($b['lease_sha256']===$p['lease_sha256']||
                $leaseMap[$b['lease_sha256']]['rank']>=$leaseMap[$p['lease_sha256']]['rank']))
                self::fail('Prior external invitation still redeemable at recovery proof time.');
            $lost[]=$e['sha256'];if($b['action']==='REVOKE')$revoked=true;
        }
        $first=$suffix[0]['body'];
        if($revoked&&$last['body']['action']!=='REVOKE')self::fail('External revocation history refused.');
        return ['first'=>$first,'lost'=>$lost,'accepted'=>$n,'action'=>$revoked?'REVOKE':$first['action'],
            'terminal'=>$revoked&&$n===0];
    }
    /** Verify the complete immutable issuance graph, then derive the effective
     * logical chain. Recovery can replace only a proven irrevocably unredeemable
     * suffix; normal successors always point at the effective prior issue.
     */
    private static function history(Database $db,string $org,string $branch,string $node,string $user,string $root,string $nodePublic,array $leases):array{
        $leaseMap=self::leaseMap($leases);
        $rows=$db->all("SELECT * FROM audit_events WHERE dedupe_key=? OR (org_id=? AND unit_id=? AND entity_id=? AND result_code IN (?,?))
            OR (org_id=? AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.node'))=? AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.user'))=?
            AND (JSON_EXTRACT(event_details,'$.authorization_ciphertext') IS NOT NULL OR JSON_EXTRACT(event_details,'$.recovery_proof_ciphertext') IS NOT NULL))
            LIMIT ".(self::MAX_HISTORY+1),
            [bytes(self::key($org,$node,$user,1)),bytes(requireId($org)),bytes(requireId($branch)),bytes(requireId($user)),
            self::RESULT,self::RECOVERED,bytes(requireId($org)),$node,$user]);
        if(count($rows)>self::MAX_HISTORY)self::fail('External authorization history limit reached.');
        $records=[];$children=[];$invitations=[];$challenges=[];
        foreach($rows as $row){
            $d=unpackJson($row['event_details']);$code=$row['result_code'];$p=null;$body=null;$wire=null;$proofWire=null;$proofCipher=null;
            if(!in_array($code,[self::RESULT,self::RECOVERED],true))self::fail('External authorization journal result refused.');
            $terminal=$code===self::RECOVERED&&($d['recovery_state']??null)==='NO_LOCAL_ACCOUNT_REVOKED';
            if(!$terminal){
                $cipher=$d['authorization_ciphertext']??null;$wire=self::openCipher($db,$cipher);$body=self::parse($wire,$root);
                self::leaseEvidence($body,$leaseMap);
                if($body['org']!==$org||$body['partition']!==$branch||$body['node']!==$node||$body['user']!==$user||
                    isset($invitations[$body['invitation']]))self::fail('External authorization history scope refused.');
                $invitations[$body['invitation']]=true;$sha=hash('sha256',$wire);$expected=self::details($body,$wire,$cipher);
                $entry=['body'=>$body,'sha256'=>$sha,'wire'=>$wire];$recordId=$sha;
            }else{$entry=null;}
            if($code===self::RESULT){
                $parent=$body['previous_sha256'];
                $key=self::key($org,$node,$user,$body['sequence'],$parent);
                self::eventIntegrity($row,$expected,$org,$branch,$user,$code,$key,$body['issued_at'],$body['redeem_by']);
            }else{
                $proofCipher=$d['recovery_proof_ciphertext']??null;$proofWire=self::openCipher($db,$proofCipher);$p=self::proof($proofWire,$nodePublic);
                self::leaseEvidence($p,$leaseMap);
                if($p['org']!==$org||$p['partition']!==$branch||$p['node']!==$node||$p['user']!==$user||isset($challenges[$p['challenge']]))
                    self::fail('External recovery journal proof scope refused.');
                $challenges[$p['challenge']]=true;$parent=$p['prior_issue_sha256'];
                $lost=$d['superseded_sha256']??null;
                if(!is_array($lost)||!array_is_list($lost)||!$lost||count($lost)>self::MAX_HISTORY||count(array_unique($lost))!==count($lost))
                    self::fail('External recovery superseded set refused.');
                foreach($lost as $v)self::sha($v);
                if($terminal){
                    $at=$d['reconciled_at']??null;if(!is_int($at)||$at<$p['issued_at']||$at>=$p['expires_at'])self::fail('External terminal recovery time refused.');
                    $expected=self::terminalDetails($p,$proofWire,$proofCipher,$lost,$at);
                    $recordId='terminal:'.hash('sha256',$proofWire);
                }else{
                    if(($d['recovery_state']??null)!=='REPLACED'||$body['lease_sha256']!==$p['lease_sha256']||
                        $body['issued_at']<$p['issued_at']||$body['issued_at']>=$p['expires_at'])self::fail('External recovery replacement scope/time refused.');
                    $expected+=self::recoveryFields($p,$proofWire,$proofCipher,$lost,'REPLACED');
                }
                self::eventIntegrity($row,$expected,$org,$branch,$user,$code,self::recoveryKey($p),$p['issued_at'],$p['expires_at']);
            }
            $edge=$parent??'ROOT';
            if(isset($records[$recordId])||isset($children[$edge]))self::fail('External authorization issuance graph fork refused.');
            $records[$recordId]=['entry'=>$entry,'proof'=>$p,'lost'=>$d['superseded_sha256']??null,'terminal'=>$terminal];
            $children[$edge]=$recordId;
        }
        if(!$records)return [];
        $cursor=$children['ROOT']??null;$visited=[];$effective=[];
        while($cursor!==null){
            if(isset($visited[$cursor])||!isset($records[$cursor]))self::fail('External authorization issuance graph loop refused.');
            $visited[$cursor]=true;$r=$records[$cursor];$e=$r['entry'];$p=$r['proof'];$prior=$effective?end($effective):null;
            if($p===null){
                $b=$e['body'];
                if($b['sequence']!==count($effective)+1||($prior===null&&$b['action']!=='ENROLL')||
                    ($prior!==null&&($b['action']==='ENROLL'||$prior['body']['action']==='REVOKE'||$b['previous_sha256']!==$prior['sha256']||
                    self::binding($b)!==self::binding($prior['body'])||$b['issued_at']<$prior['body']['issued_at'])))
                    self::fail('External authorization predecessor/history refused.');
                $effective[]=$e;
            }else{
                $plan=self::recoveryPlan($effective,$p,$leaseMap);
                if($r['lost']!==$plan['lost']||$r['terminal']!==$plan['terminal'])self::fail('External recovery journal plan refused.');
                if($r['terminal']){
                    $effective[count($effective)-1]['reconciled_empty']=true;
                }else{
                    $b=$e['body'];
                    if($b['sequence']!==$p['accepted_sequence']+1||$b['previous_sha256']!==$p['accepted_sha256']||
                        $b['action']!==$plan['action']||self::binding($b)!==self::binding($plan['first']))
                        self::fail('External recovered logical authorization scope refused.');
                    $effective=array_slice($effective,0,$plan['accepted']);$effective[]=$e;
                }
            }
            $cursor=$children[$cursor]??null;
        }
        if(count($visited)!==count($records))self::fail('External authorization issuance graph disconnected.');
        if($effective)$effective[count($effective)-1]['journal_count']=count($records);
        return $effective;
    }
    private static function externalIdentity(Database $db,string $org,string $branch,string $user,string $audience,int $cap):array{
        $u=$db->get('users',requireId($user));
        if(!$u||$u['state']!=='ACTIVE')self::fail('Active central external user required.');
        // No historical staff identity can become an external branch actor,
        // even if its prior central role has since been revoked.
        $grants=$db->all('SELECT * FROM role_grants WHERE user_id=? LIMIT 129',[bytes(requireId($user))]);
        if(count($grants)>128||array_filter($grants,fn($g)=>$g['audience']==='STAFF'))self::fail('Staff history cannot authorize external access.');
        $map=['supplier'=>null,'role'=>null,'grant'=>null,'permission'=>null,'role_code'=>null,'seat_no'=>null];
        if($audience==='CUSTOMER'){
            if($grants)self::fail('Customer cannot have supplier grant history.');
            return [$map,$cap];
        }
        $now=utc();
        $live=array_values(array_filter($grants,fn($g)=>$g['state']!=='REVOKED'&&($g['valid_to']===null||$g['valid_to']>$now)));
        if(count($live)!==1)self::fail('Exactly one current supplier unit grant required.');
        $g=$live[0];$o=requireId($org);$br=requireId($branch);
        if($g['org_id']!==$o||$g['unit_id']!==$br||$g['audience']!=='SUPPLIER'||$g['state']!=='ACTIVE'||
            $g['scope_mode']!=='UNIT'||$g['parent_grant_id']!==null||$g['supplier_id']===null||$g['seat_no']!==null||$g['valid_from']>$now)
            self::fail('Supplier grant must be exact current branch-local scope.');
        $role=$db->get('roles',$g['role_id']);$supplier=$db->get('suppliers',$g['supplier_id']);
        if(!$role||$role['org_id']!==$o||$role['state']!=='ACTIVE'||$role['audience']!=='SUPPLIER'||
            $role['scope_allowed']!=='UNIT_ONLY'||$role['unit_kind_allowed']!=='BRANCH'||(int)$role['is_protected']!==0||$role['seat_limit']!==null||
            !$supplier||$supplier['org_id']!==$o||$supplier['managing_unit_id']!==$br||$supplier['state']!=='ACTIVE')
            self::fail('Supplier role or branch-owned supplier refused.');
        $p=$db->all('SELECT id,permission_code,state FROM role_permissions WHERE org_id=? AND role_id=? LIMIT 2',[bytes($o),bytes($role['id'])]);
        if(count($p)!==1||$p[0]['permission_code']!=='portal'||$p[0]['state']!=='ENABLED')self::fail('Supplier role must have exactly one portal permission.');
        if($g['valid_to']!==null)$cap=min($cap,self::timeOf($g['valid_to']));
        return [['supplier'=>hex($supplier['id']),'role'=>hex($role['id']),'grant'=>hex($g['id']),'permission'=>hex($p[0]['id']),
            'role_code'=>self::roleCode($role['role_code']),'seat_no'=>null],$cap];
    }
    /** Owner-only internal service. No generic signer or public route. */
    public static function issue(Context $ctx,string $rootSecret,BranchRuntimeBootstrap $runtime,array $input):array{
        deploymentOwner($ctx);$db=$ctx->db;
        if($runtime!==BranchRuntimeBootstrap::verifiedFor($db)||$runtime->mode()!=='CENTRAL_FENCED'||$db->inManagedTransaction()||$db->pdo->inTransaction())
            self::fail('Verified independent center runtime required.');
        self::fields($input,['action','node','user','username','audience','previous_sha256']);
        $action=$input['action'];$audience=$input['audience'];$node=self::id($input['node']);$user=self::id($input['user']);$username=self::alias($input['username']);
        if(!in_array($action,['ENROLL','RENEW','REVOKE'],true)||!in_array($audience,['CUSTOMER','SUPPLIER'],true))
            self::fail('Unsupported external authorization action/audience.');
        $previous=$input['previous_sha256'];
        if($action==='ENROLL'){if($previous!==null)self::fail('Initial external authorization has no predecessor.');}
        else self::sha($previous);
        $id=$runtime->identity();$org=$id->organization();
        if(strlen($rootSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||!hash_equals(sodium_crypto_sign_publickey_from_secretkey($rootSecret),$id->rootPublic())||
            $id->partition()!==$org||hex($ctx->org['id'])!==$org||$node===$id->node())self::fail('Center root/organization scope refused.');
        $entry=$id->peers()[$node]??null;$profile=$entry['profile']??null;
        if(!($profile instanceof BranchPeerProfile)||$profile->sender()!==$node||$profile->recipient()!==$id->node())self::fail('Verified independent branch peer required.');
        $branch=$profile->partition();$epoch=$profile->epoch();$revision=$id->authority()->revision();
        if($branch===$org||!$id->authority()->permits($node,$branch,$epoch))self::fail('Branch authority scope refused.');
        $fence=$runtime->centralEvidence()['fenceWire']??null;
        if(!is_string($fence))self::fail('Verified center fence unavailable.');
        return $db->tx(requireId($org),function()use($ctx,$db,$rootSecret,$id,$org,$branch,$node,$epoch,$revision,$user,$username,$audience,$action,$previous,$entry,$fence){
            $unit=$db->get('org_units',requireId($branch));$orgRow=$db->get('org_units',requireId($org));
            if(!$unit||$unit['state']!=='ACTIVE'||$unit['org_id']!==requireId($org)||$unit['unit_kind']!=='BRANCH'||
                !$orgRow||$orgRow['state']!=='ACTIVE')self::fail('Current active branch organization required.');
            $chain=BranchOfflineLeaseIssuer::verifiedLeaseChain($db,$org,$branch,$node,$id->rootPublic());
            $latest=$chain[count($chain)-1];$lease=$latest['lease'];$marker=$latest['marker'];$now=time();
            if($lease['expires_at']<=$now||$lease['revision']!==$revision||$lease['epoch']!==$epoch||
                $lease['manifest_sha256']!==hash('sha256',$id->manifestWire())||$lease['profile_sha256']!==($entry['wire_sha256']??null)||
                $lease['center_fence_sha256']!==hash('sha256',$fence)||$lease['user']===$user)
                self::fail('Current signed branch lease scope/validity refused.');
            $history=self::history($db,$org,$branch,$node,$user,$id->rootPublic(),$entry['profile']->peerKey(),$chain);
            $prior=$history?end($history):null;
            if(($prior['journal_count']??0)>=self::MAX_HISTORY)self::fail('External authorization history exhausted.');
            if(($action==='ENROLL')!==($prior===null)||($prior!==null&&($prior['body']['action']==='REVOKE'||$previous!==$prior['sha256']||
                $prior['body']['username']!==$username||$prior['body']['audience']!==$audience)))
                self::fail('External authorization action or exact predecessor refused.');
            $cap=$lease['expires_at'];
            if($action==='REVOKE'){
                $map=array_intersect_key($prior['body'],array_flip(['supplier','role','grant','permission','role_code','seat_no']));
            }else{
                BranchOfflineLeaseIssuer::assertCurrentPolicy($db,$lease,$id->rootPublic(),$marker['authorization_sha256'],$marker['permission_snapshot_sha256']);
                if(!moduleFlags($orgRow)[$audience==='CUSTOMER'?'customers':'suppliers'])self::fail('External portal module disabled.');
                [$map,$cap]=self::externalIdentity($db,$org,$branch,$user,$audience,$cap);
            }
            // A local alias is unique on this node for life. No transfer or
            // reassignment of an alias from another external actor.
            $conflict=$db->one("SELECT id FROM audit_events WHERE org_id=? AND unit_id=? AND result_code=? AND entity_id<>?
                AND JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.alias_sha256'))=? LIMIT 1",
                [bytes(requireId($org)),bytes(requireId($branch)),self::RESULT,bytes(requireId($user)),hash('sha256',$username)]);
            if($conflict)self::fail('External local alias already allocated.');
            $now=time();$seq=$prior===null?1:$prior['body']['sequence']+1;
            if($cap<=$now||$seq>self::MAX_HISTORY)self::fail('External access validity/history exhausted.');
            $body=['v'=>1,'purpose'=>self::PURPOSE,'action'=>$action,'org'=>$org,'partition'=>$branch,'node'=>$node,
                'revision'=>$revision,'epoch'=>$epoch,'lease_sha256'=>$marker['lease_sha256'],'lease_expires_at'=>$lease['expires_at'],
                'user'=>$user,'username'=>$username,'audience'=>$audience]+$map+['sequence'=>$seq,'previous_sha256'=>$previous,'issued_at'=>$now,
                'redeem_by'=>min($now+self::REDEEM_SECONDS,$cap),'expires_at'=>$cap,'invitation'=>hex(newId())];
            if($prior!==null&&self::binding($body)!==self::binding($prior['body']))self::fail('External actor binding changed; explicit revoke required.');
            $raw=packJson($body);$wire=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$rootSecret))]);
            if(self::parse($wire,$id->rootPublic())!==$body)self::fail('Generated external authorization failed verification.');
            $details=self::details($body,$wire,base64_encode(encryptLocal($db->config,$wire)));
            audit($db,'DOMAIN_ACTION',requireId($org),requireId($branch),$ctx->actor,$details,
                ['entity_id'=>requireId($user),'result_code'=>self::RESULT,'dedupe_key'=>self::key($org,$node,$user,$seq,$previous)]);
            if(time()>=$body['redeem_by'])self::fail('External authorization expired before publication.');
            return self::response($body,$wire);
        });
    }

    /** Safe owner selection projection. Journal status means issued, never
     * that the independent branch received/redeemed the bearer wire. */
    public static function options(Context $ctx,BranchRuntimeBootstrap $runtime):array{
        deploymentOwner($ctx);$db=$ctx->db;
        if($runtime!==BranchRuntimeBootstrap::verifiedFor($db)||$runtime->mode()!=='CENTRAL_FENCED'||$db->inManagedTransaction()||$db->pdo->inTransaction())
            self::fail('Verified independent center runtime required.');
        $id=$runtime->identity();$org=$id->organization();
        if($id->partition()!==$org||hex($ctx->org['id'])!==$org)self::fail('Center organization scope refused.');
        $fence=$runtime->centralEvidence()['fenceWire']??null;
        if(!is_string($fence))self::fail('Verified center fence unavailable.');
        return $db->tx(requireId($org),function()use($db,$id,$org,$fence){
            // Bounded selection result; this does not prevent a separately
            // authorized exact user ID from being signed by issue().
            $users=$db->all("SELECT id,display_name FROM users WHERE state='ACTIVE' ORDER BY id LIMIT 501");
            $truncated=count($users)>500;$users=array_slice($users,0,500);$branches=[];
            $orgRow=$db->get('org_units',requireId($org));
            if(!$orgRow||$orgRow['state']!=='ACTIVE')self::fail('Active center organization required.');
            $flags=moduleFlags($orgRow);
            foreach($id->peers() as $node=>$e){
                $p=$e['profile']??null;
                if(!($p instanceof BranchPeerProfile)||$p->sender()!==$node||$p->recipient()!==$id->node()||
                    !$id->authority()->permits($node,$p->partition(),$p->epoch()))self::fail('Verified branch peer refused.');
                $branch=$p->partition();$unit=$db->get('org_units',requireId($branch));
                if(!$unit||$unit['org_id']!==requireId($org)||$unit['unit_kind']!=='BRANCH')self::fail('Current branch identity refused.');
                $row=['branch'=>$branch,'node'=>$node,'display_name'=>$unit['display_name'],'lease_sha256'=>null,'lease_expires_at'=>null,
                    'eligible'=>[],'issued'=>[],'state'=>'LEASE_UNAVAILABLE'];
                try{$leases=BranchOfflineLeaseIssuer::verifiedLeaseChain($db,$org,$branch,$node,$id->rootPublic());}
                catch(Fault){$branches[]=$row;continue;}
                $latest=$leases[count($leases)-1];$l=$latest['lease'];$m=$latest['marker'];
                if($l['revision']!==$id->authority()->revision()||$l['epoch']!==$p->epoch()||
                    $l['manifest_sha256']!==hash('sha256',$id->manifestWire())||$l['profile_sha256']!==($e['wire_sha256']??null)||
                    $l['center_fence_sha256']!==hash('sha256',$fence))self::fail('Branch lease projection scope refused.');
                $row['lease_sha256']=$m['lease_sha256'];$row['lease_expires_at']=$l['expires_at'];
                $live=$unit['state']==='ACTIVE'&&$l['expires_at']>time();$staffPolicy=false;
                if($live){
                    $row['state']='LEASE_PRESENT';
                    try{
                        BranchOfflineLeaseIssuer::assertCurrentPolicy($db,$l,$id->rootPublic(),$m['authorization_sha256'],$m['permission_snapshot_sha256']);
                        $staffPolicy=true;$row['state']='ELIGIBLE';
                    }catch(Fault){}
                }
                $historyUsers=$db->all("SELECT DISTINCT entity_id FROM audit_events WHERE org_id=? AND unit_id=? AND
                    (result_code IN (?,?) OR JSON_EXTRACT(event_details,'$.authorization_ciphertext') IS NOT NULL
                    OR JSON_EXTRACT(event_details,'$.recovery_proof_ciphertext') IS NOT NULL) ORDER BY entity_id LIMIT 501",
                    [bytes(requireId($org)),bytes(requireId($branch)),self::RESULT,self::RECOVERED]);
                $historyTruncated=count($historyUsers)>500;if($historyTruncated)$truncated=true;
                $already=[];
                foreach(array_slice($historyUsers,0,500) as $hu){
                    $u=hex($hu['entity_id']);$h=self::history($db,$org,$branch,$node,$u,$id->rootPublic(),$p->peerKey(),$leases);
                    if(!$h)self::fail('External authorization history missing.');
                    $last=end($h);$b=$last['body'];$already[$u]=true;
                    $terminal=!empty($last['reconciled_empty']);$revoked=$b['action']==='REVOKE';
                    $room=($last['journal_count']??self::MAX_HISTORY)<self::MAX_HISTORY;
                    $subject=false;$cap=0;
                    if($live&&$staffPolicy&&!$revoked&&!$terminal&&$flags[$b['audience']==='CUSTOMER'?'customers':'suppliers']){
                        try{
                            [$map,$cap]=self::externalIdentity($db,$org,$branch,$u,$b['audience'],$l['expires_at']);
                            $subject=array_intersect_key($b,$map)===$map&&$cap>time();
                        }catch(Fault){}
                    }
                    // These are current owner action prerequisites, never
                    // proof that the independent branch accepted an invite.
                    // A live exact node proof may confirm already accepted status
                    // without authority; replacement additionally requires
                    // policy validity and a wholly unredeemable lost suffix.
                    $liveNow=$live&&$l['expires_at']>time();
                    $row['issued'][]=['user'=>$u,'username'=>$b['username'],'audience'=>$b['audience'],'sha256'=>$last['sha256'],
                        'lease_sha256'=>$b['lease_sha256'],'sequence'=>$b['sequence'],'expires_at'=>$b['expires_at'],'redeem_by'=>$b['redeem_by'],
                        'state'=>$terminal?'REVOKE_RECONCILED_EMPTY':($revoked?'REVOKE_ISSUED':($b['expires_at']<=time()?'EXPIRED':'ISSUED')),
                        'can_renew'=>$liveNow&&$room&&!$terminal&&!$revoked&&$subject,
                        'can_revoke'=>$liveNow&&$room&&!$terminal&&!$revoked,
                        'can_reexport'=>$liveNow&&!$terminal&&$b['lease_sha256']===$m['lease_sha256']&&$b['redeem_by']>time()&&($revoked||($subject&&$cap>=$b['expires_at'])),
                        'can_recover'=>$liveNow&&!$terminal];
                }
                // If the bounded issued-history listing is incomplete, don't
                // present potentially already allocated users as new enrollments.
                if($staffPolicy&&!$historyTruncated&&$l['expires_at']>time()){
                    foreach($users as $u){
                        $uid=hex($u['id']);if($uid===$l['user']||isset($already[$uid]))continue;
                        foreach(['CUSTOMER','SUPPLIER'] as $audience){
                            if(!$flags[$audience==='CUSTOMER'?'customers':'suppliers'])continue;
                            try{[, $cap]=self::externalIdentity($db,$org,$branch,$uid,$audience,$l['expires_at']);}
                            catch(Fault){continue;}
                            if($cap>time())$row['eligible'][]=['user'=>$uid,'display_name'=>$u['display_name'],'audience'=>$audience];
                        }
                    }
                }
                $branches[]=$row;
            }
            return ['state'=>'CENTER_EXTERNAL_ACCESS_OPTIONS','org'=>$org,'branches'=>$branches,'truncated'=>$truncated];
        });
    }

    private static function response(array $body,string $wire):array{
        return ['state'=>'EXTERNAL_ACCESS_AUTHORIZED','action'=>$body['action'],'org'=>$body['org'],'branch'=>$body['partition'],
            'node'=>$body['node'],'user'=>$body['user'],'username'=>$body['username'],'audience'=>$body['audience'],'sequence'=>$body['sequence'],
            'redeem_by'=>$body['redeem_by'],'expires_at'=>$body['expires_at'],'sha256'=>hash('sha256',$wire),
            'filename'=>'mrasim-external-'.$body['user'].'-'.$body['sequence'].'.mrasimaccess','wire'=>$wire];
    }
    /** Re-download only the exact latest existing invitation within its
     * redemption window. No new signature, sequence, journal, or authority. */
    public static function reexport(Context $ctx,BranchRuntimeBootstrap $runtime,array $input):array{
        deploymentOwner($ctx);$db=$ctx->db;
        if($runtime!==BranchRuntimeBootstrap::verifiedFor($db)||$runtime->mode()!=='CENTRAL_FENCED'||$db->inManagedTransaction()||$db->pdo->inTransaction())
            self::fail('Verified independent center runtime required.');
        self::fields($input,['node','user','sha256']);
        $node=self::id($input['node']);$user=self::id($input['user']);$sha=self::sha($input['sha256']);
        $id=$runtime->identity();$org=$id->organization();
        if($id->partition()!==$org||hex($ctx->org['id'])!==$org||$node===$id->node())
            self::fail('Center organization scope refused.');
        $e=$id->peers()[$node]??null;$p=$e['profile']??null;$fence=$runtime->centralEvidence()['fenceWire']??null;
        if(!($p instanceof BranchPeerProfile)||$p->sender()!==$node||$p->recipient()!==$id->node()||
            !$id->authority()->permits($node,$p->partition(),$p->epoch())||!is_string($fence))
            self::fail('Verified independent branch peer required.');
        $branch=$p->partition();
        return $db->tx(requireId($org),function()use($db,$id,$org,$branch,$node,$user,$sha,$e,$p,$fence){
            $unit=$db->get('org_units',requireId($branch));$orgRow=$db->get('org_units',requireId($org));
            if(!$unit||$unit['state']!=='ACTIVE'||$unit['org_id']!==requireId($org)||$unit['unit_kind']!=='BRANCH'||
                !$orgRow||$orgRow['state']!=='ACTIVE')self::fail('Current active branch organization required.');
            $chain=BranchOfflineLeaseIssuer::verifiedLeaseChain($db,$org,$branch,$node,$id->rootPublic());
            $latest=$chain[count($chain)-1];$lease=$latest['lease'];$m=$latest['marker'];$now=time();
            if($lease['expires_at']<=$now||$lease['revision']!==$id->authority()->revision()||$lease['epoch']!==$p->epoch()||
                $lease['manifest_sha256']!==hash('sha256',$id->manifestWire())||$lease['profile_sha256']!==($e['wire_sha256']??null)||
                $lease['center_fence_sha256']!==hash('sha256',$fence)||$lease['user']===$user)
                self::fail('Current signed branch lease scope/validity refused.');
            $history=self::history($db,$org,$branch,$node,$user,$id->rootPublic(),$p->peerKey(),$chain);
            $last=$history?end($history):null;
            if(!$last||!empty($last['reconciled_empty'])||!hash_equals($last['sha256'],$sha))self::fail('Exact latest external authorization required.');
            $b=$last['body'];
            if($b['lease_sha256']!==$m['lease_sha256']||$b['redeem_by']<=$now)self::fail('External authorization is expired or bound to a superseded lease.');
            if($b['action']!=='REVOKE'){
                BranchOfflineLeaseIssuer::assertCurrentPolicy($db,$lease,$id->rootPublic(),$m['authorization_sha256'],$m['permission_snapshot_sha256']);
                if(!moduleFlags($orgRow)[$b['audience']==='CUSTOMER'?'customers':'suppliers'])self::fail('External portal module disabled.');
                [$map,$cap]=self::externalIdentity($db,$org,$branch,$user,$b['audience'],$lease['expires_at']);
                if(array_intersect_key($b,$map)!==$map||$b['expires_at']>$cap)self::fail('Current external actor binding/validity changed.');
            }
            if(time()>=$b['redeem_by'])self::fail('External authorization expired before publication.');
            return self::response($b,$last['wire']);
        });
    }

    /** Owner-authorized recovery is based only on an exact current, node-signed
     * local redemption frontier. No account reset or password operation occurs.
     */
    public static function recover(Context $ctx,string $rootSecret,BranchRuntimeBootstrap $runtime,string $proofWire,array $expected):array{
        deploymentOwner($ctx);$db=$ctx->db;
        if($runtime!==BranchRuntimeBootstrap::verifiedFor($db)||$runtime->mode()!=='CENTRAL_FENCED'||$db->inManagedTransaction()||$db->pdo->inTransaction())
            self::fail('Verified independent center runtime required.');
        self::fields($expected,['expected_node','expected_user','expected_prior_issue_sha256']);
        $node=self::id($expected['expected_node']);$user=self::id($expected['expected_user']);$latestSha=self::sha($expected['expected_prior_issue_sha256']);
        $id=$runtime->identity();$org=$id->organization();
        if(strlen($rootSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||!hash_equals(sodium_crypto_sign_publickey_from_secretkey($rootSecret),$id->rootPublic())||
            $id->partition()!==$org||hex($ctx->org['id'])!==$org||$node===$id->node())self::fail('Center root/organization scope refused.');
        $e=$id->peers()[$node]??null;$profile=$e['profile']??null;$fence=$runtime->centralEvidence()['fenceWire']??null;
        if(!($profile instanceof BranchPeerProfile)||$profile->sender()!==$node||$profile->recipient()!==$id->node()||
            !$id->authority()->permits($node,$profile->partition(),$profile->epoch())||!is_string($fence))
            self::fail('Verified independent branch peer required.');
        $branch=$profile->partition();$p=self::proof($proofWire,$profile->peerKey());
        if($p['org']!==$org||$p['partition']!==$branch||$p['node']!==$node||$p['user']!==$user||
            $p['prior_issue_sha256']!==$latestSha||$p['issued_at']>time()||$p['expires_at']<=time())
            self::fail('Exact selected external recovery scope or proof window refused.');
        return $db->tx(requireId($org),function()use($ctx,$db,$id,$rootSecret,$org,$branch,$node,$user,$e,$profile,$fence,$p,$proofWire){
            $unit=$db->get('org_units',requireId($branch));$orgRow=$db->get('org_units',requireId($org));
            if(!$unit||$unit['state']!=='ACTIVE'||$unit['org_id']!==requireId($org)||$unit['unit_kind']!=='BRANCH'||
                !$orgRow||$orgRow['state']!=='ACTIVE')self::fail('Current active branch organization required.');
            $chain=BranchOfflineLeaseIssuer::verifiedLeaseChain($db,$org,$branch,$node,$id->rootPublic());
            $latest=$chain[count($chain)-1];$lease=$latest['lease'];$m=$latest['marker'];$now=time();
            if($lease['expires_at']<=$now||$lease['revision']!==$id->authority()->revision()||$lease['epoch']!==$profile->epoch()||
                $lease['manifest_sha256']!==hash('sha256',$id->manifestWire())||$lease['profile_sha256']!==($e['wire_sha256']??null)||
                $lease['center_fence_sha256']!==hash('sha256',$fence)||$lease['user']===$user||$p['lease_sha256']!==$m['lease_sha256']||
                $p['issued_at']>$now||$p['expires_at']<=$now)self::fail('Current verified branch recovery lease/proof refused.');
            $history=self::history($db,$org,$branch,$node,$user,$id->rootPublic(),$profile->peerKey(),$chain);
            $last=$history?end($history):null;
            if(!$last||!empty($last['reconciled_empty']))self::fail('External recovery history unavailable or terminal.');
            $confirmed=self::confirmedFrontier($db,$org,$branch,$node,$user,$profile->peerKey(),$chain,$history);
            if($p['accepted_sequence']<$confirmed['floor']||self::recoveryChallengeUsed($db,$p))
                self::fail('External recovery proof repeats a challenge or regresses confirmed acceptance.');
            if($p['accepted_sequence']===count($history)){
                // An already-accepted exact latest wire is a status receipt,
                // not an issuance or replacement. Module/user/grant drift
                // cannot erase evidence of an earlier completed acceptance.
                $leaseMap=self::leaseMap($chain);
                if($p['accepted_sequence']<1||$p['accepted_sha256']!==$last['sha256']||
                    $p['prior_issue_sha256']!==$last['sha256']||$last['body']['sequence']!==$p['accepted_sequence']||
                    $last['body']['issued_at']>$p['issued_at']||
                    $leaseMap[$last['body']['lease_sha256']]['rank']>$leaseMap[$p['lease_sha256']]['rank']||
                    $confirmed['count']>=self::MAX_HISTORY)self::fail('Exact latest accepted external authorization required.');
                $at=time();if($at>=$p['expires_at'])self::fail('Acceptance proof expired before confirmation.');
                $cipher=base64_encode(encryptLocal($db->config,$proofWire));
                $details=self::confirmationDetails($p,$proofWire,$cipher,$at);
                audit($db,'DOMAIN_ACTION',requireId($org),requireId($branch),$ctx->actor,$details,
                    ['entity_id'=>requireId($user),'result_code'=>self::CONFIRMED,'dedupe_key'=>self::confirmationKey($p)]);
                $checked=self::confirmedFrontier($db,$org,$branch,$node,$user,$profile->peerKey(),$chain,$history);
                if($checked['floor']!==$p['accepted_sequence']||$checked['count']!==$confirmed['count']+1||time()>=$p['expires_at'])
                    self::fail('External acceptance confirmation verification refused.');
                return ['state'=>'ALREADY_ACCEPTED','org'=>$org,'branch'=>$branch,'node'=>$node,'user'=>$user,
                    'sequence'=>$p['accepted_sequence'],'accepted_sha256'=>$p['accepted_sha256'],
                    'prior_issue_sha256'=>$p['prior_issue_sha256'],'proof_sha256'=>hash('sha256',$proofWire)];
            }
            if(($last['journal_count']??0)>=self::MAX_HISTORY)self::fail('External recovery issuance history exhausted.');
            $plan=self::recoveryPlan($history,$p,self::leaseMap($chain));
            $proofCipher=base64_encode(encryptLocal($db->config,$proofWire));
            if($plan['terminal']){
                $at=time();if($at>=$p['expires_at'])self::fail('Recovery proof expired before reconciliation.');
                $details=self::terminalDetails($p,$proofWire,$proofCipher,$plan['lost'],$at);
                audit($db,'DOMAIN_ACTION',requireId($org),requireId($branch),$ctx->actor,$details,
                    ['entity_id'=>requireId($user),'result_code'=>self::RECOVERED,'dedupe_key'=>self::recoveryKey($p)]);
                $verified=self::history($db,$org,$branch,$node,$user,$id->rootPublic(),$profile->peerKey(),$chain);
                $v=end($verified);
                if(empty($v['reconciled_empty'])||time()>=$p['expires_at'])self::fail('Terminal recovery verification refused.');
                return ['state'=>'NO_LOCAL_ACCOUNT_REVOKED','org'=>$org,'branch'=>$branch,'node'=>$node,'user'=>$user,
                    'sequence'=>0,'prior_issue_sha256'=>$p['prior_issue_sha256'],'proof_sha256'=>hash('sha256',$proofWire)];
            }
            $first=$plan['first'];$action=$plan['action'];$cap=$lease['expires_at'];
            $map=array_intersect_key($first,array_flip(['supplier','role','grant','permission','role_code','seat_no']));
            if($action!=='REVOKE'){
                BranchOfflineLeaseIssuer::assertCurrentPolicy($db,$lease,$id->rootPublic(),$m['authorization_sha256'],$m['permission_snapshot_sha256']);
                if(!moduleFlags($orgRow)[$first['audience']==='CUSTOMER'?'customers':'suppliers'])self::fail('External portal module disabled.');
                [$current,$cap]=self::externalIdentity($db,$org,$branch,$user,$first['audience'],$cap);
                if($current!==$map)self::fail('External recovery cannot change immutable actor binding.');
            }
            $now=time();$seq=$p['accepted_sequence']+1;
            if($cap<=$now||$p['expires_at']<=$now||$seq>self::MAX_HISTORY)self::fail('External recovery validity exhausted.');
            $body=['v'=>1,'purpose'=>self::PURPOSE,'action'=>$action,'org'=>$org,'partition'=>$branch,'node'=>$node,
                'revision'=>$p['revision'],'epoch'=>$p['epoch'],'lease_sha256'=>$m['lease_sha256'],'lease_expires_at'=>$lease['expires_at'],
                'user'=>$user,'username'=>$first['username'],'audience'=>$first['audience']]+$map+
                ['sequence'=>$seq,'previous_sha256'=>$p['accepted_sha256'],'issued_at'=>$now,
                'redeem_by'=>min($now+self::REDEEM_SECONDS,$cap),'expires_at'=>$cap,'invitation'=>hex(newId())];
            if(self::binding($body)!==self::binding($first))self::fail('External recovery scope changed.');
            $raw=packJson($body);$wire=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$rootSecret))]);
            if(self::parse($wire,$id->rootPublic())!==$body)self::fail('Generated external recovery authorization refused.');
            $details=self::details($body,$wire,base64_encode(encryptLocal($db->config,$wire)))+
                self::recoveryFields($p,$proofWire,$proofCipher,$plan['lost'],'REPLACED');
            audit($db,'DOMAIN_ACTION',requireId($org),requireId($branch),$ctx->actor,$details,
                ['entity_id'=>requireId($user),'result_code'=>self::RECOVERED,'dedupe_key'=>self::recoveryKey($p)]);
            $verified=self::history($db,$org,$branch,$node,$user,$id->rootPublic(),$profile->peerKey(),$chain);$v=end($verified);
            if($v['sha256']!==hash('sha256',$wire)||$v['body']!==$body||time()>=$p['expires_at']||time()>=$body['redeem_by'])
                self::fail('External recovery verification or publication window refused.');
            return self::response($body,$wire);
        });
    }
}
