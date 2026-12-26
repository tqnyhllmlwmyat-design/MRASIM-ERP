<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';

/** Root-signed peer identity and fixed HTTPS configuration. A profile only
 * identifies transport endpoints; it does not activate a writer or grant
 * permission. The runtime must additionally verify persisted activation. */
final class BranchPeerProfile
{
    private function __construct(private readonly array $body,private readonly string $local){}
    private static function fields(array $v,array $expected):void{
        $actual=array_keys($v);sort($actual);sort($expected);
        if($actual!==$expected)throw new InvalidArgumentException('Unexpected peer profile fields');
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))throw new InvalidArgumentException('Invalid peer identity');
        return $v;
    }
    private static function digest(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))throw new InvalidArgumentException('Invalid peer fingerprint');
        return $v;
    }
    private static function base64(mixed $v):string{
        if(!is_string($v)||($b=base64_decode($v,true))===false||base64_encode($b)!==$v)throw new InvalidArgumentException('Invalid peer profile encoding');
        return $b;
    }
    private static function parse(string $raw):array{
        try{$v=json_decode($raw,true,12,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Invalid peer profile JSON',0,$e);}
        if(!is_array($v)||packJson($v)!==$raw)throw new InvalidArgumentException('Noncanonical peer profile');
        return $v;
    }
    private static function url(mixed $url):string{
        if(!is_string($url)||strlen($url)>1024)throw new InvalidArgumentException('Invalid peer endpoint');
        $p=parse_url($url);
        if(!$p||($p['scheme']??null)!=='https'||!is_string($p['host']??null)||$p['host']===''||
            isset($p['user'])||isset($p['pass'])||isset($p['fragment'])||isset($p['query'])||
            !str_ends_with($p['path']??'','/branch-sync.php')||str_contains($p['path']??'','..')||
            preg_match('/[\x00-\x20\\\\%]/',$url))throw new InvalidArgumentException('Peer requires fixed HTTPS branch endpoint');
        return $url;
    }
    public static function verify(string $wire,string $manifestWire,string $rootPublic,string $org,string $localNode,string $localKey):self{
        self::id($org);self::id($localNode);
        if(strlen($wire)>16384||strlen($rootPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($localKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            throw new InvalidArgumentException('Invalid peer profile size or local trust key');
        $m=BranchAuthorityManifest::verify($manifestWire,$rootPublic,$org);
        $f=self::parse($wire);self::fields($f,['body','sig']);
        $body=self::base64($f['body']);$sig=self::base64($f['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$rootPublic))
            throw new InvalidArgumentException('Peer profile issuer signature rejected');
        $v=self::parse($body);self::fields($v,['v','purpose','org','manifest_sha256','revision','sender','recipient','partition','epoch',
            'sender_public_key','recipient_public_key','endpoint','certificate_sha256','ca_sha256']);
        foreach(['org','sender','recipient','partition'] as $k)self::id($v[$k]);
        $spk=self::base64($v['sender_public_key']);$rpk=self::base64($v['recipient_public_key']);
        if(strlen($spk)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($rpk)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||hash_equals($spk,$rpk))
            throw new InvalidArgumentException('Peer signing keys invalid');
        if($v['v']!==1||$v['purpose']!=='MRASIM_BRANCH_PEER_PROFILE'||$v['org']!==$org||
            !hash_equals(self::digest($v['manifest_sha256']),hash('sha256',$manifestWire))||$v['revision']!==$m->revision()||
            !is_int($v['epoch'])||$v['epoch']<1||$v['partition']===$org||
            !$m->permits($v['sender'],$v['partition'],$v['epoch'])||$m->partitionForNode($v['recipient'])!==$org||
            $v['sender']===$v['recipient'])
            throw new InvalidArgumentException('Peer profile topology or authority mismatch');
        $expected=$localNode===$v['sender']?$spk:($localNode===$v['recipient']?$rpk:null);
        if($expected===null||!hash_equals($expected,$localKey))throw new InvalidArgumentException('Peer profile local signing identity mismatch');
        self::url($v['endpoint']);self::digest($v['certificate_sha256']);
        if($v['ca_sha256']!==null)self::digest($v['ca_sha256']);
        return new self($v,$localNode);
    }
    /** Receiver-only use of the exact verified profile for the active manifest. */
    public function isReceiverFor(BranchAuthorityManifest $m,string $local,string $localKey):bool{
        return $this->local===$local&&$this->recipient()===$local&&$this->body['org']===$m->organization()&&
            $this->body['revision']===$m->revision()&&hash_equals($m->wireSha256(),$this->body['manifest_sha256'])&&
            $m->partitionForNode($local)===$m->organization()&&$m->permits($this->sender(),$this->partition(),$this->epoch())&&
            hash_equals(self::base64($this->body['recipient_public_key']),$localKey);
    }
    public function endpoint():string{return $this->body['endpoint'];}
    public function certificatePin():string{return $this->body['certificate_sha256'];}
    public function sender():string{return $this->body['sender'];}
    public function recipient():string{return $this->body['recipient'];}
    public function partition():string{return $this->body['partition'];}
    public function epoch():int{return $this->body['epoch'];}
    public function peerKey():string{return self::base64($this->body[$this->local===$this->sender()?'recipient_public_key':'sender_public_key']);}
    /** Fixed sibling of the signed batch endpoint, never supplied by request. */
    public function policyEndpoint():string{return substr($this->endpoint(),0,-strlen('/branch-sync.php')).'/branch-policy.php';}
    public function attachmentEndpoint():string{
        return substr($this->endpoint(),0,-strlen('/branch-sync.php')).'/branch-attachment';
    }
    /** Attachment client uses SPKI pinning. Derive it only from the exact
     * leaf certificate authenticated by the root-signed SHA-256 profile. */
    public function attachmentSpkiPin(string $leafPem):string{
        if(strlen($leafPem)>1048576)throw new InvalidArgumentException('Peer certificate too large');
        $leaf=@openssl_x509_read($leafPem);
        if($leaf===false||!hash_equals($this->certificatePin(),(string)openssl_x509_fingerprint($leaf,'sha256')))
            throw new InvalidArgumentException('Attachment certificate does not match signed TLS profile');
        $public=openssl_pkey_get_public($leaf);$details=$public!==false?openssl_pkey_get_details($public):false;
        $pem=is_array($details)?($details['key']??null):null;
        if(!is_string($pem)||!preg_match('~\A-----BEGIN PUBLIC KEY-----\s+([A-Za-z0-9+/=\r\n]+)\s+-----END PUBLIC KEY-----\s*\z~D',$pem,$match))
            throw new InvalidArgumentException('Peer subject public key unavailable');
        $der=base64_decode(preg_replace('/\s+/','',$match[1]),true);
        if($der===false||$der==='')throw new InvalidArgumentException('Invalid peer subject public key');
        return 'sha256//'.base64_encode(hash('sha256',$der,true));
    }
    public function verifyCa(?string $bytes):void{
        $digest=$this->body['ca_sha256'];
        if(($digest===null)!==($bytes===null)||($bytes!==null&&(strlen($bytes)>1048576||!hash_equals($digest,hash('sha256',$bytes)))))
            throw new InvalidArgumentException('Configured peer CA does not match signed profile');
    }
}
