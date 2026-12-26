<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';

/** Typed authenticated branch booking intent exchange. No DB or authority grant.
 * Only exact enrolled runtime services call these fixed-purpose signatures. */
final class BranchIntentCodec
{
    public const MAX_WIRE=32768; // existing policy ingress: pull and receipt only
    public const MAX_INTENT=65536;
    public const MAX_REPLY=131072;
    private const MAX_SEALED=36000;
    public const LIVE_TTL=30;
    public const PENDING_TTL=86400;
    public const HEARTBEAT_FRESH=45;
    public const MODE_STOP='STOP_WHEN_UNVERIFIED';
    public const MODE_PENDING='PENDING_REQUEST';
    private const SCOPE=['org','partition','node','center','epoch','manifest_sha256','profile_sha256'];
    private const REQUEST=['unit_id','resource_id','resource_ids','start','end','expected_guests','event_type','package_id','extras','requirements','note','customer_name','phone','email'];
    private static function fail(string $m):never{throw new InvalidArgumentException($m);}
    private static function fields(array $v,array $keys):void{
        $a=array_keys($v);sort($a);sort($keys);if($a!==$keys)self::fail('Invalid intent fields.');
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))self::fail('Invalid intent identity.');
        return $v;
    }
    public static function digest(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))self::fail('Invalid intent digest.');
        return $v;
    }
    public static function mode(mixed $v):string{
        if(!is_string($v)||!in_array($v,[self::MODE_STOP,self::MODE_PENDING],true))self::fail('Invalid intent mode.');
        return $v;
    }
    private static function integer(mixed $v,int $min,int $max):int{
        if(!is_int($v)||$v<$min||$v>$max)self::fail('Invalid intent integer.');
        return $v;
    }
    private static function timestamp(mixed $v):int{return self::integer($v,1,253402300799);}
    private static function fresh(mixed $v,int $now):void{
        $v=self::timestamp($v);if(abs($v-$now)>60)self::fail('Stale intent exchange.');
    }
    private static function b64(mixed $v,int $max):string{
        if(!is_string($v)||strlen($v)>4*(int)ceil($max/3)||($raw=base64_decode($v,true))===false||
            strlen($raw)>$max||base64_encode($raw)!==$v)self::fail('Invalid intent encoding.');
        return $raw;
    }
    private static function object(string $raw,int $max=self::MAX_WIRE):array{
        if($raw===''||strlen($raw)>$max)self::fail('Invalid intent wire size.');
        try{$v=json_decode($raw,true,24,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Invalid intent JSON.');}
        if(!is_array($v)||packJson($v)!==$raw)self::fail('Noncanonical intent JSON.');
        return $v;
    }
    private static function frame(string $wire,int $max=self::MAX_WIRE):array{
        $frame=self::object($wire,$max);self::fields($frame,['body','sig']);
        $raw=self::b64($frame['body'],$max);$sig=self::b64($frame['sig'],SODIUM_CRYPTO_SIGN_BYTES);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES)self::fail('Invalid intent signature.');
        return [self::object($raw,$max),$raw,$sig];
    }
    private static function sign(array $v,string $secret,int $max=self::MAX_WIRE):string{
        if(strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)self::fail('Invalid signing identity.');
        $body=packJson($v);
        $wire=packJson(['body'=>base64_encode($body),'sig'=>base64_encode(sodium_crypto_sign_detached($body,$secret))]);
        if(strlen($wire)>$max)self::fail('Intent wire too large.');
        return $wire;
    }
    private static function verify(string $wire,string $key,int $max=self::MAX_WIRE):array{
        if(strlen($key)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)self::fail('Invalid peer identity.');
        [$v,$raw,$sig]=self::frame($wire,$max);
        if(!sodium_crypto_sign_verify_detached($sig,$raw,$key))self::fail('Intent signature rejected.');
        return $v;
    }
    public static function scope(array $s):array{
        self::fields($s,self::SCOPE);
        $r=[];foreach(['org','partition','node','center'] as $k)$r[$k]=self::id($s[$k]);
        if($r['org']===$r['partition']||$r['node']===$r['center'])self::fail('Invalid independent intent scope.');
        $r['epoch']=self::integer($s['epoch'],1,2147483647);
        foreach(['manifest_sha256','profile_sha256'] as $k)$r[$k]=self::digest($s[$k]);
        return $r;
    }
    private static function sameScope(array $v,array $s):void{
        foreach(self::scope($s) as $k=>$x)if(($v[$k]??null)!==$x)self::fail('Intent authority scope mismatch.');
    }
    public static function runtimeScope(BranchRuntimeIdentity $identity,string $node):array{
        $node=self::id($node);$peer=$identity->peers()[$node]??null;$p=$peer['profile']??null;
        if(!$p instanceof BranchPeerProfile||!is_string($peer['wire_sha256']??null)||$p->sender()!==$node||
            $identity->authority()->partitionForNode($node)!==$p->partition()||
            !$identity->authority()->permits($node,$p->partition(),$p->epoch())||
            $identity->authority()->partitionForNode($p->recipient())!==$identity->organization()||
            ($identity->node()!==$node&&$identity->node()!==$p->recipient()))self::fail('Intent peer not enrolled.');
        return self::scope(['org'=>$identity->organization(),'partition'=>$p->partition(),'node'=>$node,'center'=>$p->recipient(),'epoch'=>$p->epoch(),
            'manifest_sha256'=>hash('sha256',$identity->manifestWire()),'profile_sha256'=>$peer['wire_sha256']]);
    }
    public static function hint(string $wire):?array{
        try{[$v]=self::frame($wire);return ($v['purpose']??null)==='MRASIM_BRANCH_INTENT_PULL_V1'?$v:null;}
        catch(Throwable){return null;}
    }
    private static function text(mixed $v,int $n):string{
        if(!is_string($v)||strlen($v)>$n*4||preg_match('//u',$v)!==1)self::fail('Invalid intent text.');
        if((function_exists('mb_strlen')?mb_strlen($v,'UTF-8'):preg_match_all('/./us',$v))>$n||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$v))self::fail('Invalid intent text length.');
        return $v;
    }
    private static function date(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\z/D',$v))self::fail('Invalid intent date.');
        $d=DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z',$v,new DateTimeZone('UTC'));
        if(!$d||$d->format('Y-m-d\TH:i:s\Z')!==$v)self::fail('Invalid intent date.');
        return $v;
    }
    public static function request(array $v,array $s):array{
        self::fields($v,self::REQUEST);$s=self::scope($s);
        $unit=self::id($v['unit_id']);if($unit!==$s['partition'])self::fail('Intent unit mismatch.');
        $resource=self::id($v['resource_id']);$ids=$v['resource_ids'];
        if(!is_array($ids)||!array_is_list($ids)||count($ids)<1||count($ids)>16||$ids!==array_values(array_unique($ids))||$ids[0]!==$resource)
            self::fail('Invalid intent resources.');
        foreach($ids as $id)self::id($id);
        $from=self::date($v['start']);$to=self::date($v['end']);if($to<=$from)self::fail('Invalid intent interval.');
        $guests=$v['expected_guests']===null?null:self::integer($v['expected_guests'],1,1000000);
        $kind=$v['event_type'];if(!is_string($kind)||!preg_match('/\A[A-Z0-9_]{1,40}\z/D',$kind))self::fail('Invalid event type.');
        $package=$v['package_id']===null?null:self::id($v['package_id']);
        $extras=$v['extras'];if(!is_array($extras)||!array_is_list($extras)||count($extras)>30)self::fail('Invalid extras.');
        $seen=[];foreach($extras as $extra){
            if(!is_array($extra))self::fail('Invalid extra.');self::fields($extra,['item_id','quantity']);
            $id=self::id($extra['item_id']);if(isset($seen[$id]))self::fail('Duplicate extra.');$seen[$id]=true;
            $q=$extra['quantity'];if(!is_string($q)||!preg_match('/\A(?:[0-9]{1,9})(?:\.[0-9]{1,3})?\z/D',$q)||
                preg_match('/\A0+(?:\.0+)?\z/D',$q))self::fail('Invalid extra quantity.');
        }
        $requirements=self::text($v['requirements'],3000);$lines=preg_split('/\R/u',$requirements);if(count($lines)>80)self::fail('Too many requirements.');foreach($lines as $line)self::text($line,500);
        $note=self::text($v['note'],4000);$name=self::text($v['customer_name'],160);$phone=self::text($v['phone'],48);$email=self::text($v['email'],254);
        if(trim($name)===''||(trim($phone)===''&&trim($email)==='')||($email!==''&&!filter_var($email,FILTER_VALIDATE_EMAIL)))
            self::fail('Guest contact required.');
        return ['unit_id'=>$unit,'resource_id'=>$resource,'resource_ids'=>$ids,'start'=>$from,'end'=>$to,'expected_guests'=>$guests,
            'event_type'=>$kind,'package_id'=>$package,'extras'=>$extras,'requirements'=>$requirements,'note'=>$note,
            'customer_name'=>$name,'phone'=>$phone,'email'=>$email];
    }
    private static function summary(array $r):array{
        return array_intersect_key($r,array_flip(['unit_id','resource_id','resource_ids','start','end','expected_guests','event_type']));
    }
    private static function validSummary(mixed $v,array $s):array{
        if(!is_array($v))self::fail('Invalid intent summary.');
        self::fields($v,['unit_id','resource_id','resource_ids','start','end','expected_guests','event_type']);
        $r=self::request($v+['package_id'=>null,'extras'=>[],'requirements'=>'','note'=>'','customer_name'=>'synthetic','phone'=>'1','email'=>''],$s);
        return self::summary($r);
    }
    public static function makeIntent(array $s,string $id,string $mode,int $rev,int $issued,int $expires,array $request,string $centerSecret,string $branchPub):string{
        $s=self::scope($s);$id=self::id($id);$mode=self::mode($mode);self::integer($rev,1,4294967295);
        self::times($mode,$issued,$expires);
        if(strlen($branchPub)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)self::fail('Invalid intent recipient.');
        $r=self::request($request,$s);
        $payload=packJson(['v'=>1,'purpose'=>'MRASIM_BRANCH_INTENT_SECRET_V1']+$s+['id'=>$id,'request'=>$r]);
        try{$box=sodium_crypto_box_seal($payload,sodium_crypto_sign_ed25519_pk_to_curve25519($branchPub));}
        finally{sodium_memzero($payload);}
        if(strlen($box)>self::MAX_SEALED)self::fail('Sealed intent payload exceeds bounded packet size.');
        return self::sign(['v'=>1,'purpose'=>'MRASIM_BRANCH_BOOKING_INTENT_V1']+$s+['id'=>$id,'mode'=>$mode,'mode_version'=>$rev,
            'issued_at'=>$issued,'expires_at'=>$expires,'summary'=>self::summary($r),'sealed_request'=>base64_encode($box)],$centerSecret,self::MAX_INTENT);
    }
    private static function times(string $mode,int $issued,int $expires):void{
        self::timestamp($issued);self::timestamp($expires);
        if($expires<=$issued||$expires-$issued>($mode===self::MODE_STOP?self::LIVE_TTL:self::PENDING_TTL))self::fail('Intent TTL exceeds mode.');
    }
    public static function intent(string $wire,array $s,string $centerPub):array{
        $v=self::verify($wire,$centerPub,self::MAX_INTENT);self::sameScope($v,$s);
        self::fields($v,array_merge(['v','purpose','id','mode','mode_version','issued_at','expires_at','summary','sealed_request'],self::SCOPE));
        if($v['v']!==1||$v['purpose']!=='MRASIM_BRANCH_BOOKING_INTENT_V1')self::fail('Wrong intent type.');
        self::id($v['id']);$mode=self::mode($v['mode']);self::integer($v['mode_version'],1,4294967295);
        self::times($mode,self::timestamp($v['issued_at']),self::timestamp($v['expires_at']));
        if(self::validSummary($v['summary'],$s)!==$v['summary'])self::fail('Noncanonical intent summary.');
        $box=self::b64($v['sealed_request'],self::MAX_SEALED);if(strlen($box)<=SODIUM_CRYPTO_BOX_SEALBYTES)self::fail('Invalid sealed request.');
        return $v;
    }
    public static function assertDispatch(array $v,int $now,string $mode,int $revision):void{
        if($v['mode']!==self::mode($mode)||$v['mode_version']!==$revision||$v['issued_at']>$now+5||$now>=$v['expires_at'])
            self::fail('Intent expired or branch mode changed.');
    }
    public static function openIntent(string $wire,array $s,string $centerPub,string $branchSecret):array{
        $v=self::intent($wire,$s,$centerPub);
        if(strlen($branchSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)self::fail('Invalid intent receiver.');
        $private=$pair=$plain=null;
        try{
            $private=sodium_crypto_sign_ed25519_sk_to_curve25519($branchSecret);
            $public=sodium_crypto_sign_ed25519_pk_to_curve25519(sodium_crypto_sign_publickey_from_secretkey($branchSecret));
            $pair=sodium_crypto_box_keypair_from_secretkey_and_publickey($private,$public);
            $plain=sodium_crypto_box_seal_open(self::b64($v['sealed_request'],self::MAX_SEALED),$pair);
            if(!is_string($plain))self::fail('Sealed request wrong recipient.');
            $p=self::object($plain,self::MAX_SEALED);self::fields($p,array_merge(['v','purpose','id','request'],self::SCOPE));self::sameScope($p,$s);
            if($p['v']!==1||$p['purpose']!=='MRASIM_BRANCH_INTENT_SECRET_V1'||$p['id']!==$v['id']||!is_array($p['request']))
                self::fail('Sealed request scope mismatch.');
            $r=self::request($p['request'],$s);
            if(self::summary($r)!==$v['summary'])self::fail('Sealed request summary mismatch.');
            return $r;
        }catch(Throwable){self::fail('Intent request could not be authenticated.');}
        finally{foreach(['private','pair','plain'] as $k)if(is_string($$k))sodium_memzero($$k);}
    }
    public static function makeReceipt(array $s,string $id,string $sha,string $state,int $issued,?int $review,?string $booking,string $reason,string $sk):string{
        $v=['v'=>1,'purpose'=>'MRASIM_BRANCH_BOOKING_INTENT_RECEIPT_V1']+self::scope($s)+['id'=>$id,'intent_sha256'=>$sha,'state'=>$state,'issued_at'=>$issued,
            'review_expires_at'=>$review,'booking_id'=>$booking,'reason'=>$reason];self::receiptBody($v,$s);
        return self::sign($v,$sk);
    }
    private static function receiptBody(array $v,array $s):void{
        self::fields($v,array_merge(['v','purpose','id','intent_sha256','state','issued_at','review_expires_at','booking_id','reason'],self::SCOPE));self::sameScope($v,$s);
        if($v['v']!==1||$v['purpose']!=='MRASIM_BRANCH_BOOKING_INTENT_RECEIPT_V1')self::fail('Wrong receipt type.');
        self::id($v['id']);self::digest($v['intent_sha256']);$issued=self::timestamp($v['issued_at']);
        $states=['RECEIVED_UNCONFIRMED'=>['SLOT_CHECKED'],'UNDER_REVIEW'=>['STAFF_ACCEPTED'],'REJECTED'=>['SLOT_UNAVAILABLE','STAFF_REJECTED','POLICY_CHANGED','EXPIRED']];
        if(!is_string($v['state'])||!isset($states[$v['state']])||!in_array($v['reason'],$states[$v['state']],true))self::fail('Illegal intent receipt state.');
        if($v['state']==='REJECTED'){
            if($v['review_expires_at']!==null||$v['booking_id']!==null)self::fail('Invalid rejected receipt.');
        }else{
            $review=self::timestamp($v['review_expires_at']);if($review<=$issued||$review-$issued>self::PENDING_TTL)self::fail('Invalid review deadline.');
            if($v['state']==='UNDER_REVIEW')self::id($v['booking_id']);
            elseif($v['booking_id']!==null)self::fail('Contact receipt cannot claim booking.');
        }
    }
    public static function receipt(string $wire,array $s,string $branchPub):array{
        $v=self::verify($wire,$branchPub);self::receiptBody($v,$s);return $v;
    }
    private static function wireList(mixed $v,int $max,int $maxWire=self::MAX_WIRE):array{
        if(!is_array($v)||!array_is_list($v)||count($v)>$max)self::fail('Invalid intent wire list.');
        foreach($v as $w)if(!is_string($w)||strlen($w)>$maxWire||$w==='')self::fail('Invalid nested intent wire.');
        if(count(array_unique($v))!==count($v))self::fail('Duplicate nested wire.');
        return $v;
    }
    private static function digestList(mixed $v,int $max):array{
        if(!is_array($v)||!array_is_list($v)||count($v)>$max)self::fail('Invalid digest list.');
        foreach($v as $d)self::digest($d);if(count(array_unique($v))!==count($v))self::fail('Duplicate receipt digest.');return $v;
    }
    public static function makePull(array $s,string $nonce,int $issued,array $receipts,string $sk):string{
        return self::sign(['v'=>1,'purpose'=>'MRASIM_BRANCH_INTENT_PULL_V1']+self::scope($s)+['nonce'=>self::id($nonce),'issued_at'=>self::timestamp($issued),
            'receipts'=>self::wireList($receipts,4)],$sk);
    }
    public static function pull(string $wire,array $s,string $pk,int $now):array{
        $v=self::verify($wire,$pk);self::sameScope($v,$s);
        self::fields($v,array_merge(['v','purpose','nonce','issued_at','receipts'],self::SCOPE));
        if($v['v']!==1||$v['purpose']!=='MRASIM_BRANCH_INTENT_PULL_V1')self::fail('Wrong intent pull type.');
        self::id($v['nonce']);self::fresh($v['issued_at'],$now);self::wireList($v['receipts'],4);return $v;
    }
    public static function makeReply(array $s,string $nonce,string $requestSha,int $issued,string $mode,int $version,array $intents,array $acks,string $sk):string{
        return self::sign(['v'=>1,'purpose'=>'MRASIM_BRANCH_INTENT_REPLY_V1']+self::scope($s)+['nonce'=>self::id($nonce),'request_sha256'=>self::digest($requestSha),
            'issued_at'=>self::timestamp($issued),'mode'=>self::mode($mode),'mode_version'=>self::integer($version,1,4294967295),
            'intents'=>self::wireList($intents,1,self::MAX_INTENT),'ack_receipts'=>self::digestList($acks,4)],$sk,self::MAX_REPLY);
    }
    public static function reply(string $wire,array $s,string $pk,string $nonce,string $sha,int $now):array{
        $v=self::verify($wire,$pk,self::MAX_REPLY);self::sameScope($v,$s);
        self::fields($v,array_merge(['v','purpose','nonce','request_sha256','issued_at','mode','mode_version','intents','ack_receipts'],self::SCOPE));
        if($v['v']!==1||$v['purpose']!=='MRASIM_BRANCH_INTENT_REPLY_V1'||self::id($v['nonce'])!==self::id($nonce)||
            self::digest($v['request_sha256'])!==self::digest($sha))self::fail('Intent reply not bound to request.');
        self::fresh($v['issued_at'],$now);self::mode($v['mode']);self::integer($v['mode_version'],1,4294967295);
        self::wireList($v['intents'],1,self::MAX_INTENT);self::digestList($v['ack_receipts'],4);return $v;
    }
}
