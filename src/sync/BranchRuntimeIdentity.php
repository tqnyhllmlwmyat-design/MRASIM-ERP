<?php
declare(strict_types=1);
require_once __DIR__.'/BranchPeerProfile.php';

/**
 * Private, immutable and authenticated runtime inputs. This is NOT an
 * authority activation marker. The durable DB fence/activation receipt must
 * independently authenticate the same root, node, physical store and manifest.
 */
final class BranchRuntimeIdentity
{
    private const NAME='branch-runtime.json';
    private const MAX_BYTES=12_000_000;
    private const AAD='MRASIM:branch-runtime:v1';
    private function __construct(
        private readonly string $org, private readonly string $node,
        private readonly string $root, private readonly string $secret,
        private readonly string $manifestWire, private readonly BranchAuthorityManifest $authority,
        private readonly array $peers
    ){}
    private static function fields(array $a,array $keys):void{
        $actual=array_keys($a);sort($actual);sort($keys);
        if($actual!==$keys)throw new InvalidArgumentException('Unexpected runtime identity fields');
    }
    private static function decode(string $s):array{
        try{$a=json_decode($s,true,16,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Invalid runtime identity JSON',0,$e);}
        if(!is_array($a)||packJson($a)!==$s)throw new InvalidArgumentException('Noncanonical runtime identity');
        return $a;
    }
    private static function b64(mixed $s,int $max):string{
        if(!is_string($s)||strlen($s)>4*(int)ceil($max/3)||($b=base64_decode($s,true))===false||
            $b===''||strlen($b)>$max||base64_encode($b)!==$s)throw new InvalidArgumentException('Runtime binary input rejected');
        return $b;
    }
    private static function id(mixed $s):string{
        if(!is_string($s)||!preg_match('/\A[a-f0-9]{32}\z/D',$s))throw new InvalidArgumentException('Runtime identifier rejected');
        return $s;
    }
    public static function validate(array $a):self{
        self::fields($a,['v','org','node','root_public','node_secret','manifest','peers']);
        if($a['v']!==1||!is_string($a['manifest'])||!is_array($a['peers'])||!array_is_list($a['peers'])||count($a['peers'])>128)
            throw new InvalidArgumentException('Runtime identity format rejected');
        $org=self::id($a['org']);$node=self::id($a['node']);
        $root=self::b64($a['root_public'],SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES);
        $secret=self::b64($a['node_secret'],SODIUM_CRYPTO_SIGN_SECRETKEYBYTES);
        if(strlen($root)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)
            throw new InvalidArgumentException('Runtime key length rejected');
        $public=sodium_crypto_sign_publickey_from_secretkey($secret);
        $challenge=random_bytes(32);
        if(hash_equals($public,$root)||!sodium_crypto_sign_verify_detached(sodium_crypto_sign_detached($challenge,$secret),$challenge,$public))
            throw new InvalidArgumentException('Local signing key possession rejected');
        $m=BranchAuthorityManifest::verify($a['manifest'],$root,$org);
        $partition=$m->partitionForNode($node);
        if($partition===null)throw new InvalidArgumentException('Node is not a manifest writer');
        // The manifest is already signed and canonical. Read its exact
        // branch set here to ensure profiles cannot be silently omitted.
        $f=self::decode($a['manifest']);$body=self::decode(self::b64($f['body'],65536));
        $expected=[];
        foreach($body['branches'] as $branch)if($partition===$org||$branch['branch']===$partition)$expected[$branch['node']]=$branch['branch'];
        if(!$expected||count($expected)!==count($a['peers']))throw new InvalidArgumentException('Incomplete or unexpected peer set');
        $peers=[];$keyHashes=[hash('sha256',$public)=>true,hash('sha256',$root)=>true];$endpoint=null;
        foreach($a['peers'] as $entry){
            if(!is_array($entry))throw new InvalidArgumentException('Invalid peer entry');
            self::fields($entry,['wire','ca','leaf']);
            if(!is_string($entry['wire']))throw new InvalidArgumentException('Missing signed peer profile');
            $p=BranchPeerProfile::verify($entry['wire'],$a['manifest'],$root,$org,$node,$public);
            if(($expected[$p->sender()]??null)!==$p->partition()||isset($peers[$p->sender()]))
                throw new InvalidArgumentException('Unexpected or duplicate peer');
            $peerHash=hash('sha256',$p->peerKey());
            if(isset($keyHashes[$peerHash]))throw new InvalidArgumentException('Peer signing key reused');
            $keyHashes[$peerHash]=true;
            // Initial independent topology requires explicit pinned CA and
            // leaf cert even when the platform system CA might trust it.
            $ca=self::b64($entry['ca'],1048576);$leaf=self::b64($entry['leaf'],1048576);
            $p->verifyCa($ca);$spki=$p->attachmentSpkiPin($leaf);
            $trust=[$p->endpoint(),$p->certificatePin(),hash('sha256',$ca),$spki];
            if($endpoint!==null&&$endpoint!==$trust)throw new InvalidArgumentException('Inconsistent central endpoint identity');
            $endpoint=$trust;
            $peers[$p->sender()]=['profile'=>$p,'ca'=>$ca,'leaf'=>$leaf,'spki'=>$spki,'wire_sha256'=>hash('sha256',$entry['wire'])];
        }
        return new self($org,$node,$root,$secret,$a['manifest'],$m,$peers);
    }
    private static function directory(array $config):string{
        $dir=$config['storage']??null;
        if(!is_string($dir)||is_link($dir)||!is_dir($dir)||!is_string($actual=realpath($dir)))throw new InvalidArgumentException('Private runtime storage unavailable');
        $norm=static function(string $p):string{$p=rtrim(str_replace('\\','/',$p),'/');return PHP_OS_FAMILY==='Windows'?strtolower($p):$p;};
        if($norm($dir)!==$norm($actual))throw new InvalidArgumentException('Redirected runtime storage');
        $public=realpath(__DIR__.'/../public');
        if($public&&($norm($actual)===$norm($public)||str_starts_with($norm($actual),$norm($public).'/')))
            throw new InvalidArgumentException('Runtime storage is public');
        if(PHP_OS_FAMILY!=='Windows'&&((fileperms($actual)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($actual)!==posix_geteuid())))
            throw new InvalidArgumentException('Runtime storage permissions unsafe');
        return $actual;
    }
    private static function key(array $config):string{
        $secret=$config['secret']??null;
        if(!is_string($secret)||strlen($secret)<32||strlen($secret)>4096)throw new InvalidArgumentException('Independent local application key required');
        return hash_hmac('sha256',self::AAD,$secret,true);
    }
    public static function stage(array $config,array $value):self{
        $identity=self::validate($value);
        $dir=self::directory($config);$path=$dir.'/'.self::NAME;$key=self::key($config);
        if(file_exists($path)||is_link($path))throw new InvalidArgumentException('Runtime identity already exists; refusing replacement');
        $raw=packJson($value);
        if(strlen($raw)>self::MAX_BYTES/2)throw new InvalidArgumentException('Runtime inputs exceed size bound');
        $nonce=random_bytes(SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES);
        $cipher=sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($raw,self::AAD,$nonce,$key);
        sodium_memzero($key);
        $frame=packJson(['v'=>1,'nonce'=>base64_encode($nonce),'ciphertext'=>base64_encode($cipher)]);
        // Exclusive file creation: a partial write is quarantined rather than
        // silently replaced; durable marker is created only after verified load.
        $old=umask(0077);$out=null;
        try{
            $out=@fopen($path,'xb');
            if(!$out)throw new InvalidArgumentException('Unable to create immutable runtime identity');
            if(PHP_OS_FAMILY!=='Windows'&&!chmod($path,0600))throw new RuntimeException('Cannot secure runtime identity file');
            if(fwrite($out,$frame)!==strlen($frame)||!fflush($out)||(function_exists('fsync')&&!fsync($out)))
                throw new RuntimeException('Incomplete runtime identity write; safe recovery required');
        }finally{if(is_resource($out))fclose($out);umask($old);}
        return self::load($config)??throw new RuntimeException('Runtime identity publication failed');
    }
    public static function exists(array $config):bool{
        $dir=$config['storage']??'';
        if(!is_string($dir)||$dir==='')return false;
        $p=$dir.'/'.self::NAME;
        return file_exists($p)||is_link($p);
    }
    public static function load(array $config):?self{
        if(!self::exists($config))return null;
        $dir=self::directory($config);$p=$dir.'/'.self::NAME;
        if(is_link($p)||!is_file($p)||!is_readable($p)||filesize($p)>self::MAX_BYTES||
            (PHP_OS_FAMILY!=='Windows'&&((fileperms($p)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($p)!==posix_geteuid()))))
            throw new InvalidArgumentException('Unsafe runtime identity file');
        $raw=file_get_contents($p,false,null,0,self::MAX_BYTES+1);
        if(!is_string($raw)||strlen($raw)>self::MAX_BYTES)throw new InvalidArgumentException('Runtime identity unreadable');
        $f=self::decode($raw);self::fields($f,['v','nonce','ciphertext']);
        $nonce=self::b64($f['nonce'],SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES);
        if($f['v']!==1||strlen($nonce)!==SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES)
            throw new InvalidArgumentException('Runtime identity encryption format rejected');
        $key=self::key($config);
        $plain=sodium_crypto_aead_xchacha20poly1305_ietf_decrypt(self::b64($f['ciphertext'],self::MAX_BYTES),self::AAD,$nonce,$key);
        sodium_memzero($key);
        if($plain===false)throw new InvalidArgumentException('Runtime identity authentication rejected');
        return self::validate(self::decode($plain));
    }
    public function organization():string{return $this->org;}
    public function node():string{return $this->node;}
    public function rootPublic():string{return $this->root;}
    public function nodeSecret():string{return $this->secret;}
    public function nodePublic():string{return sodium_crypto_sign_publickey_from_secretkey($this->secret);}
    public function manifestWire():string{return $this->manifestWire;}
    public function authority():BranchAuthorityManifest{return $this->authority;}
    public function partition():string{return $this->authority->partitionForNode($this->node)??throw new LogicException('Runtime writer missing');}
    public function peers():array{return $this->peers;}
}
