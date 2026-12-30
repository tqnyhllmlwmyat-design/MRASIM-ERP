<?php
declare(strict_types=1);
require_once __DIR__.'/BranchRuntimeIdentity.php';
require_once __DIR__.'/BranchWriteFence.php';
require_once __DIR__.'/../app/Auth.php';

/** Central-only signed, nonce-bound global settings projection. Only the
 * exact enrolled recipient's own unit listing is included. Version 2 adds
 * allowlisted public organization identity only; no credentials, private
 * contact fields, user identities, role definitions or arbitrary rows.
 */
final class BranchGlobalPolicy
{
    public const MAX_WIRE=32768;
    private const TTL=60;
    private const REQUEST='MRASIM_BRANCH_GLOBAL_POLICY_REQUEST_V1';
    private const SNAPSHOT='MRASIM_BRANCH_GLOBAL_POLICY_SNAPSHOT_V1';
    private const BOOKING=['allow_hold_renewal','alternative_minutes','confirm_with_contract','contract_required','deposit_currency',
        'deposit_mode','deposit_percent','deposit_value','hold_minutes','max_days','max_future_days','min_notice_minutes','modules','version'];
    private const APPROVAL=['separate_maker_reviewer_executor','version','finance_closed_through'];
    private static function fail(string $why):never{throw new InvalidArgumentException($why);}
    private static function fields(array $v,array $names):void{
        $keys=array_keys($v);sort($keys);sort($names);if($keys!==$names)self::fail('Unexpected global policy fields.');
    }
    private static function digest(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))self::fail('Invalid policy digest.');return $v;
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))self::fail('Invalid policy identity.');return $v;
    }
    private static function canonical(string $wire):array{
        if(strlen($wire)>self::MAX_WIRE||$wire==='')self::fail('Global policy wire size invalid.');
        try{$v=json_decode($wire,true,16,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Invalid policy JSON.');}
        if(!is_array($v)||packJson($v)!==$wire)self::fail('Noncanonical policy wire.');return $v;
    }
    private static function b64(mixed $s,int $limit):string{
        if(!is_string($s)||strlen($s)>$limit*2||($v=base64_decode($s,true))===false||$v===''||strlen($v)>$limit||base64_encode($v)!==$s)
            self::fail('Invalid policy signature encoding.');
        return $v;
    }
    private static function frame(string $wire):array{
        $f=self::canonical($wire);self::fields($f,['body','sig']);
        $b=self::b64($f['body'],self::MAX_WIRE);$s=self::b64($f['sig'],SODIUM_CRYPTO_SIGN_BYTES);
        if(strlen($s)!==SODIUM_CRYPTO_SIGN_BYTES)self::fail('Invalid policy signature length.');
        return ['body'=>self::canonical($b),'bytes'=>$b,'sig'=>$s];
    }
    private static function verified(string $wire,string $key):array{
        $f=self::frame($wire);if(strlen($key)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||!sodium_crypto_sign_verify_detached($f['sig'],$f['bytes'],$key))
            self::fail('Invalid global policy signature.');return $f['body'];
    }
    private static function sign(array $v,string $key):string{
        $b=packJson($v);$wire=packJson(['body'=>base64_encode($b),'sig'=>base64_encode(sodium_crypto_sign_detached($b,$key))]);
        if(strlen($wire)>self::MAX_WIRE)self::fail('Global policy wire too large.');return $wire;
    }
    private static function scope(BranchRuntimeIdentity $identity,string $node):array{
        $node=self::id($node);$peer=$identity->peers()[$node]??null;$p=$peer['profile']??null;
        if(!$p instanceof BranchPeerProfile||!is_string($peer['wire_sha256']??null)||$p->sender()!==$node||
            $identity->authority()->partitionForNode($node)!==$p->partition()||
            !$identity->authority()->permits($node,$p->partition(),$p->epoch())||
            $identity->authority()->partitionForNode($p->recipient())!==$identity->organization()||
            ($identity->node()!==$node&&$identity->node()!==$p->recipient()))self::fail('Global policy peer not enrolled.');
        return ['org'=>$identity->organization(),'partition'=>$p->partition(),'node'=>$node,'center'=>$p->recipient(),'epoch'=>$p->epoch(),
            'manifest_sha256'=>hash('sha256',$identity->manifestWire()),'profile_sha256'=>self::digest($peer['wire_sha256'])];
    }
    private static function peer(BranchRuntimeIdentity $id,string $node):BranchPeerProfile{
        return $id->peers()[$node]['profile'];
    }
    private static function assertScope(array $v,array $scope):void{
        foreach($scope as $k=>$x)if(($v[$k]??null)!==$x)self::fail('Global policy topology mismatch.');
    }
    private static function fresh(mixed $t):void{
        if(!is_int($t)||$t<time()-self::TTL||$t>time()+self::TTL)self::fail('Stale policy exchange.');
    }
    public static function request(BranchRuntimeIdentity $branch,BranchWriteFence $boundFence,int $version=1):string{
        $scope=self::scope($branch,$branch->node());
        if($branch->partition()===$branch->organization()||
            !$boundFence->isBranchSender($branch->authority(),$scope['node'],$scope['partition'],$scope['epoch']))
            self::fail('Active local branch fence required.');
        $boundFence->assertRequestWindow(9);
        if(!in_array($version,[1,2],true))self::fail('Unsupported policy version.');
        return self::sign(['v'=>$version,'purpose'=>self::REQUEST]+$scope+['nonce'=>hex(newId()),'issued_at'=>time()],$branch->nodeSecret());
    }
    private static function requestBody(string $wire,BranchRuntimeIdentity $identity,bool $center):array{
        $hint=self::frame($wire)['body'];$node=self::id($hint['node']??null);$scope=self::scope($identity,$node);
        if($center?($identity->node()!==$scope['center']):($identity->node()!==$scope['node']))
            self::fail('Global policy direction invalid.');
        $v=self::verified($wire,$center?self::peer($identity,$node)->peerKey():$identity->nodePublic());
        self::fields($v,array_merge(['v','purpose','nonce','issued_at'],array_keys($scope)));self::assertScope($v,$scope);
        if(!in_array($v['v'],[1,2],true)||$v['purpose']!==self::REQUEST)self::fail('Unexpected policy request.');
        self::id($v['nonce']);self::fresh($v['issued_at']);return $v;
    }
    public static function respond(Database $db,BranchRuntimeIdentity $center,BranchAuthorityManifest $boundManifest,
        BranchWriteFence $boundFence,BranchCenterLeaseGate $gate,string $requestWire):string{
        if(!$db->hasBoundBranchFence($boundFence)||!$boundFence->isCentralReceiver($boundManifest,$center->node())||
            !$gate->matches($db,$boundManifest,$center->node())||$center->partition()!==$center->organization()||
            !hash_equals($boundManifest->wireSha256(),hash('sha256',$center->manifestWire())))self::fail('Actual fenced central runtime required.');
        $req=self::requestBody($requestWire,$center,true);$peer=self::peer($center,$req['node']);
        $gate->assertPeer($peer,false);
        return $db->tx(requireId($req['org']),function()use($db,$center,$gate,$req,$peer,$requestWire){
            $gate->assertPeer($peer,true);self::fresh($req['issued_at']);
            [$root,$branch]=self::rows($db,$req['org'],$req['partition']);
            $policy=self::project($root,$branch,$req['v']);
            $body=['v'=>$req['v'],'purpose'=>self::SNAPSHOT]+self::scope($center,$req['node'])+[
                'nonce'=>$req['nonce'],'request_sha256'=>hash('sha256',$requestWire),'issued_at'=>time(),
                'root_version'=>self::rowVersion($root),'branch_version'=>self::rowVersion($branch),
                'policy_sha256'=>hash('sha256',packJson($policy)),'policy'=>$policy];
            // Re-check current signed lease/grant before releasing the lock.
            $gate->assertPeer($peer,true);return self::sign($body,$center->nodeSecret());
        });
    }
    public static function rows(Database $db,string $org,string $partition):array{
        $o=requireId(self::id($org));$p=requireId(self::id($partition));$r=$db->get('org_units',$o);$b=$db->get('org_units',$p);
        if(!$r||!$b||$r['id']!==$o||$r['org_id']!==$o||$r['unit_kind']!=='ORG'||$r['parent_id']!==null||$r['state']!=='ACTIVE'||
            $p===$o||$b['id']!==$p||$b['org_id']!==$o||$b['parent_id']!==$o||$b['unit_kind']!=='BRANCH'||$b['state']!=='ACTIVE')
            self::fail('Exact active organization and matching direct branch required.');
        return [$r,$b];
    }
    private static function rowVersion(array $r):int{return self::dbInt($r['row_version']??null,1,4294967295);}
    private static function dbInt(mixed $v,int $min,int $max):int{
        if(is_string($v)&&preg_match('/\A(?:0|[1-9]\d{0,9})\z/D',$v))$v=(int)$v;
        return self::integer($v,$min,$max);
    }
    private static function integer(mixed $v,int $min,int $max):int{
        if(!is_int($v)||$v<$min||$v>$max)self::fail('Policy integer out of range.');return $v;
    }
    private static function boolean(mixed $v):bool{
        if(!is_bool($v))self::fail('Policy flag must be Boolean.');return $v;
    }
    private static function version(mixed $v):mixed{
        if(is_int($v)&&$v>=1&&$v<=1000)return $v;
        if(is_string($v)&&preg_match('/\A[1-9]\d{0,2}(?:\.\d{1,3})?\z/D',$v))return $v;
        self::fail('Invalid policy format version.');
    }
    private static function amount(mixed $v):mixed{
        if(is_int($v)&&$v>=0&&$v<=999999999999)return $v;
        if(is_string($v)&&preg_match('/\A(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?\z/D',$v))return $v;
        // JSON numeric decimal is accepted only if its actual canonical text
        // is a finite bounded non-exponential decimal; persist exact string.
        if(is_float($v)&&is_finite($v)){
            $text=packJson($v);if(preg_match('/\A(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?\z/D',$text))return $text;
        }
        self::fail('Invalid policy amount.');
    }
    private static function object(mixed $v):array{
        if($v===null||$v==='')return [];
        if(is_string($v)){try{$v=json_decode($v,true,16,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Invalid stored policy JSON.');}}
        if(!is_array($v))self::fail('Policy object required.');
        foreach(array_keys($v) as $k)if(!is_string($k))self::fail('Policy object keys invalid.');return $v;
    }
    private static function modules(mixed $v):array{
        if(!is_array($v))self::fail('Explicit module flags required.');
        self::fields($v,['customers','suppliers']);return ['customers'=>self::boolean($v['customers']),'suppliers'=>self::boolean($v['suppliers'])];
    }
    private static function booking(array $src,bool $strict):array{
        $r=[];foreach($src as $k=>$v){
            if(!in_array($k,self::BOOKING,true)){if($strict)self::fail('Unapproved booking field.');continue;}
            $r[$k]=match($k){
                'allow_hold_renewal','confirm_with_contract','contract_required'=>self::boolean($v),
                'alternative_minutes'=>self::integer($v,1,10080),
                'hold_minutes'=>self::integer($v,1,2880),
                'min_notice_minutes'=>self::integer($v,0,2592000),
                'max_future_days'=>self::integer($v,0,1800),
                'max_days'=>self::integer($v,1,1800),
                'deposit_percent'=>self::integer($v,0,100),
                'deposit_value'=>self::amount($v),
                'deposit_mode'=>is_string($v)&&in_array($v,['NONE','PERCENT','PERCENTAGE','FIXED'],true)?$v:self::fail('Invalid deposit mode.'),
                'deposit_currency'=>is_string($v)&&preg_match('/\A[A-Z][A-Z0-9-]{1,11}\z/D',$v)?$v:self::fail('Invalid deposit currency.'),
                'version'=>self::version($v),'modules'=>self::modules($v),
            };
        }
        if(!isset($r['modules']))self::fail('Missing global module flags.');
        ksort($r);return $r;
    }
    private static function closedThrough(mixed $v):string{
        if(!is_string($v)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v)||!checkdate((int)substr($v,5,2),(int)substr($v,8,2),(int)substr($v,0,4)))
            self::fail('Invalid closed accounting period.');
        return $v;
    }
    private static function approval(array $src,bool $strict):array{
        $r=[];foreach($src as $k=>$v){
            if(!in_array($k,self::APPROVAL,true)){if($strict)self::fail('Unapproved approval field.');continue;}
            $r[$k]=match($k){'version'=>self::version($v),'finance_closed_through'=>self::closedThrough($v),default=>self::boolean($v)};
        }ksort($r);return $r;
    }
    private const PUBLIC_CONTACT=['address','address_text','display_email','display_phone','email','map_url','phone'];
    private static function organization(array $src):array{
        self::fields($src,['display_name','legal_name','timezone_name','default_currency','public_contact']);
        foreach(['display_name'=>180,'legal_name'=>200,'timezone_name'=>64] as $field=>$max){
            $v=$src[$field];
            if(($field==='legal_name'&&$v===null))continue;
            if(!is_string($v)||mb_strlen($v,'UTF-8')>$max||trim($v)==='')self::fail('Invalid organization identity.');
        }
        if(!in_array($src['timezone_name'],DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC),true))self::fail('Invalid organization timezone.');
        if(!in_array($src['default_currency'],['YER-OLD','YER-NEW','SAR','USD'],true))self::fail('Invalid organization currency.');
        $contact=self::object($src['public_contact']);
        foreach($contact as $key=>$value){
            if(!in_array($key,self::PUBLIC_CONTACT,true)||!is_string($value)||mb_strlen($value,'UTF-8')>254)self::fail('Invalid public contact.');
            if($key==='map_url'&&$value!==''&&!str_starts_with($value,'https://'))self::fail('Invalid public map URL.');
        }
        ksort($contact);
        return ['display_name'=>$src['display_name'],'legal_name'=>$src['legal_name'],'timezone_name'=>$src['timezone_name'],'default_currency'=>$src['default_currency'],'public_contact'=>$contact];
    }
    public static function project(array $root,array $branch,int $version=1):array{
        $booking=self::object($root['booking_policy']??null);
        // Legacy stored flags may be absent. Use exactly application's
        // existing moduleFlags defaults, then send explicit booleans.
        $booking['modules']=moduleFlags($root);
        $p=['booking_policy'=>self::booking($booking,false),'approval_policy'=>self::approval(self::object($root['approval_policy']??null),false),
            'hold_minutes'=>self::dbInt($root['hold_minutes']??null,1,2880),
            'root_public_listing'=>self::dbInt($root['public_listing']??null,0,1),'branch_public_listing'=>self::dbInt($branch['public_listing']??null,0,1)];
        if($version===2)$p['organization']=self::organization([
            'display_name'=>$root['display_name'],'legal_name'=>$root['legal_name']??null,'timezone_name'=>$root['timezone_name'],'default_currency'=>$root['default_currency'],
            'public_contact'=>array_intersect_key(self::object($root['public_contact']??null),array_flip(self::PUBLIC_CONTACT))]);
        return $p;
    }
    private static function policy(mixed $v,int $version=1):array{
        if(!is_array($v))self::fail('Invalid policy projection.');
        self::fields($v,array_merge(['booking_policy','approval_policy','hold_minutes','root_public_listing','branch_public_listing'],$version===2?['organization']:[]));
        $p=['booking_policy'=>self::booking(self::object($v['booking_policy']),true),'approval_policy'=>self::approval(self::object($v['approval_policy']),true),
            'hold_minutes'=>self::integer($v['hold_minutes'],1,2880),'root_public_listing'=>self::integer($v['root_public_listing'],0,1),
            'branch_public_listing'=>self::integer($v['branch_public_listing'],0,1)];
        if($version===2)$p['organization']=self::organization(self::object($v['organization']));
        if($v!==$p)self::fail('Noncanonical policy projection.');return $p;
    }
    /** Historical signed verification is used exclusively for previously
     * persisted local anti-rollback evidence, never as apply authorization. */
    public static function verifyHistorical(BranchRuntimeIdentity $branch,string $wire):array{
        $scope=self::scope($branch,$branch->node());
        if($branch->partition()===$branch->organization())self::fail('Branch-only policy receiver required.');
        $v=self::verified($wire,self::peer($branch,$branch->node())->peerKey());
        self::fields($v,array_merge(['v','purpose','nonce','request_sha256','issued_at','root_version','branch_version','policy_sha256','policy'],array_keys($scope)));
        self::assertScope($v,$scope);
        if(!in_array($v['v'],[1,2],true)||$v['purpose']!==self::SNAPSHOT||!is_int($v['issued_at'])||$v['issued_at']<1)self::fail('Invalid global policy snapshot.');
        self::id($v['nonce']);self::digest($v['request_sha256']);self::integer($v['root_version'],1,4294967295);self::integer($v['branch_version'],1,4294967295);
        $p=self::policy($v['policy'],$v['v']);if(!hash_equals(self::digest($v['policy_sha256']),hash('sha256',packJson($p))))self::fail('Policy projection digest mismatch.');
        return $v;
    }
    public static function verifyResponse(BranchRuntimeIdentity $branch,string $request,string $wire):array{
        $r=self::requestBody($request,$branch,false);$v=self::verifyHistorical($branch,$wire);self::fresh($v['issued_at']);
        if($v['v']!==$r['v']||$v['nonce']!==$r['nonce']||!hash_equals($v['request_sha256'],hash('sha256',$request))||$v['issued_at']<$r['issued_at']-self::TTL)
            self::fail('Global policy response not bound to exact request.');
        return $v;
    }
    public static function values(array $policy,array $root):array{
        $p=self::policy($policy,isset($policy['organization'])?2:1);$booking=self::object($root['booking_policy']??null);$approval=self::object($root['approval_policy']??null);
        $localClose=$approval['finance_closed_through']??null;$incomingClose=$p['approval_policy']['finance_closed_through']??null;
        if($localClose!==null&&($incomingClose===null||self::closedThrough($incomingClose)<self::closedThrough($localClose)))
            self::fail('Accounting period cannot regress.');
        foreach(self::BOOKING as $k)unset($booking[$k]);foreach(self::APPROVAL as $k)unset($approval[$k]);
        // Unknown/local settings, including deployment and notification
        // channels, are not copied or removed. Replace only known keys.
        $v=['booking_policy'=>array_replace($booking,$p['booking_policy']),'approval_policy'=>array_replace($approval,$p['approval_policy']),
            'hold_minutes'=>$p['hold_minutes'],'public_listing'=>$p['root_public_listing']];
        if(isset($p['organization'])){
            $identity=$p['organization'];$contact=self::object($root['public_contact']??null);
            foreach(self::PUBLIC_CONTACT as $key)unset($contact[$key]);
            $identity['public_contact']=array_replace($contact,$identity['public_contact']);
            $v+=$identity;
        }
        return $v;
    }
    public static function apply(Database $db,BranchRuntimeIdentity $branch,string $requestWire,string $snapshotWire):array{
        return $db->importBranchGlobalPolicy(BranchGlobalPolicySnapshot::verify($branch,$requestWire,$snapshotWire));
    }
}

/** Immutable verified response token. Database import has no generic SQL or
 * arbitrary callback/values interface; only this verified policy snapshot. */
final class BranchGlobalPolicySnapshot
{
    public const ACTOR='sync-global-policy:v1';
    public const RESULT='BRANCH_GLOBAL_POLICY_APPLIED_V1';
    private function __construct(private readonly BranchRuntimeIdentity $identity,private readonly array $body,private readonly string $wire){}
    public static function verify(BranchRuntimeIdentity $branch,string $request,string $wire):self{
        return new self($branch,BranchGlobalPolicy::verifyResponse($branch,$request,$wire),$wire);
    }
    public function assertFence(BranchWriteFence $f):void{
        if(!$f->isBranchSender($this->identity->authority(),$this->body['node'],$this->body['partition'],$this->body['epoch']))
            throw new InvalidArgumentException('Global policy not bound to active local branch authority.');
        $f->assertLeaseCurrent();
        if(abs(time()-$this->body['issued_at'])>60)throw new InvalidArgumentException('Policy response expired before local apply.');
    }
    public function rawOrg():string{return requireId($this->body['org']);}
    public function rawBranch():string{return requireId($this->body['partition']);}
    public function policy():array{return $this->body['policy'];}
    public function version():int{return $this->body['v'];}
    public function rootVersion():int{return $this->body['root_version'];}
    public function branchVersion():int{return $this->body['branch_version'];}
    public function policyHash():string{return $this->body['policy_sha256'];}
    private static function reason(array $b):string{return sprintf('%010d:%010d',$b['root_version'],$b['branch_version']).($b['v']===2?':2':'');}
    private static function dedupe(array $b):string{return hash('sha256',packJson(['MRASIM:branch-global-policy:v1',$b['org'],$b['partition'],$b['node'],
        $b['epoch'],$b['manifest_sha256'],$b['profile_sha256'],$b['root_version'],$b['branch_version'],...($b['v']===2?[2]:[])]),true);}
    private static function details(array $b,string $wire):array{return ['root_version'=>$b['root_version'],'branch_version'=>$b['branch_version'],
        'policy_sha256'=>$b['policy_sha256'],'snapshot_sha256'=>hash('sha256',$wire),'snapshot_wire'=>$wire];}
    public static function latestFor(Database $db,BranchRuntimeIdentity $identity):?array{
        $r=$db->one("SELECT * FROM audit_events WHERE org_id=? AND result_code=? AND created_actor=? ORDER BY reason_code DESC LIMIT 1",
            [bytes(requireId($identity->organization())),self::RESULT,self::ACTOR]);
        if($r===null)return null;$d=unpackJson($r['event_details']);$wire=$d['snapshot_wire']??null;
        if(!is_string($wire))throw new InvalidArgumentException('Stored global policy proof missing.');
        $old=BranchGlobalPolicy::verifyHistorical($identity,$wire);$expected=self::details($old,$wire);$actual=$d;ksort($actual);$sorted=$expected;ksort($sorted);
        if($actual!==$sorted||$r['org_id']!==requireId($identity->organization())||$r['unit_id']!==requireId($identity->partition())||$r['entity_id']!==requireId($old['node'])||
            $r['created_actor']!==self::ACTOR||$r['event_kind']!=='MIGRATION_EVENT'||$r['result_code']!==self::RESULT||
            $r['reason_code']!==self::reason($old)||$r['dedupe_key']!==self::dedupe($old))
            throw new InvalidArgumentException('Stored global policy marker mismatch.');
        $input=['id'=>$r['id'],'org_id'=>$r['org_id'],'unit_id'=>$r['unit_id'],'event_kind'=>'MIGRATION_EVENT','event_details'=>$expected,
            'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],'entity_id'=>$r['entity_id'],'result_code'=>self::RESULT,
            'reason_code'=>$r['reason_code'],'dedupe_key'=>$r['dedupe_key']];
        foreach($input as $k=>$v)if(is_string($v)&&binaryField($k))$input[$k]=hex($v);ksort($input);
        if(!hash_equals($r['event_digest'],hash('sha256',packJson([self::ACTOR,$input]),true)))throw new InvalidArgumentException('Stored global policy audit integrity rejected.');
        return ['body'=>$old,'applied_at'=>$r['occurred_at']];
    }
    public function latest(Database $db):?array{
        return self::latestFor($db,$this->identity)['body']??null;
    }
    /** Last authenticated applied snapshot, not a connection/liveness claim.
     * No raw signed request, lease, proof or credentials in status. */
    public static function status(Database $db,BranchRuntimeIdentity $identity):array{
        try{
            $last=self::latestFor($db,$identity);
            if($last===null)return ['status'=>'WAITING','root_version'=>null,'branch_version'=>null,'applied_at'=>null];
            $v=$last['body'];[$r,$b]=BranchGlobalPolicy::rows($db,$identity->organization(),$identity->partition());
            if(BranchGlobalPolicy::project($r,$b,$v['v'])!==$v['policy'])throw new InvalidArgumentException('Local policy does not match saved signed snapshot.');
            return ['status'=>'APPLIED','root_version'=>$v['root_version'],'branch_version'=>$v['branch_version'],'applied_at'=>$last['applied_at']];
        }catch(Throwable){return ['status'=>'UNVERIFIED','root_version'=>null,'branch_version'=>null,'applied_at'=>null];}
    }
    public function record(Database $db):void{
        if(!$db->inManagedTransaction())throw new InvalidArgumentException('Policy marker requires managed transaction.');
        [$r,$b]=BranchGlobalPolicy::rows($db,hex($this->rawOrg()),hex($this->rawBranch()));
        if(BranchGlobalPolicy::project($r,$b,$this->version())!==$this->policy())throw new InvalidArgumentException('Cannot record unapplied policy.');
        audit($db,'MIGRATION_EVENT',$this->rawOrg(),$this->rawBranch(),self::ACTOR,self::details($this->body,$this->wire),[
            'entity_id'=>requireId($this->body['node']),'result_code'=>self::RESULT,'reason_code'=>self::reason($this->body),'dedupe_key'=>self::dedupe($this->body)]);
    }
}
