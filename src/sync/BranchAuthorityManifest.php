<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';

/**
 * Pure signed topology validation. It does not enroll nodes, confer database
 * write authority, transfer a branch, or activate replication yet.
 * A separately persisted and verified fence/handover is mandatory for changes.
 */
final class BranchAuthorityManifest
{
    private const MAX_WIRE=65536;
    private const MAX_BRANCHES=128;
    private function __construct(
        private readonly string $org,
        private readonly int $revision,
        private readonly string $central,
        private readonly array $branches,
        private readonly string $signerHash,
        private readonly string $wireHash
    ){}

    private static function id(mixed $id):string{
        if(!is_string($id)||preg_match('/\A[a-f0-9]{32}\z/D',$id)!==1)
            throw new InvalidArgumentException('Invalid authority identifier');
        return $id;
    }

    private static function positive(mixed $n):int{
        if(!is_int($n)||$n<1||$n>2147483647)throw new InvalidArgumentException('Invalid authority revision or epoch');
        return $n;
    }

    private static function fields(array $value,array $expected):void{
        $actual=array_keys($value);sort($actual);sort($expected);
        if($actual!==$expected)throw new InvalidArgumentException('Unexpected authority fields');
    }

    private static function decode(string $raw):array{
        try{$value=json_decode($raw,true,12,JSON_THROW_ON_ERROR);}
        catch(JsonException $e){throw new InvalidArgumentException('Invalid authority JSON',0,$e);}
        if(!is_array($value)||packJson($value)!==$raw)throw new InvalidArgumentException('Noncanonical authority envelope');
        return $value;
    }

    private static function unbase64(mixed $raw):string{
        if(!is_string($raw)||$raw===''||($value=base64_decode($raw,true))===false||base64_encode($value)!==$raw)
            throw new InvalidArgumentException('Invalid authority encoding');
        return $value;
    }

    public static function verify(string $wire,string $pinnedSigner,string $expectedOrg):self{
        $expectedOrg=self::id($expectedOrg);
        if(strlen($wire)>self::MAX_WIRE||strlen($pinnedSigner)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            throw new InvalidArgumentException('Invalid manifest size or trust root');
        $frame=self::decode($wire);self::fields($frame,['body','sig']);
        $body=self::unbase64($frame['body']);$sig=self::unbase64($frame['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$pinnedSigner))
            throw new InvalidArgumentException('Authority signature rejected');
        $a=self::decode($body);self::fields($a,['v','purpose','org','revision','central_node','branches']);
        if($a['v']!==1||$a['purpose']!=='MRASIM_BRANCH_AUTHORITY'||self::id($a['org'])!==$expectedOrg)
            throw new InvalidArgumentException('Wrong authority purpose, version or organization');
        $r=self::positive($a['revision']);$central=self::id($a['central_node']);
        if(!is_array($a['branches'])||!array_is_list($a['branches'])||count($a['branches'])>self::MAX_BRANCHES)
            throw new InvalidArgumentException('Invalid branch list');
        $map=[];$nodes=[$central=>true];
        foreach($a['branches'] as $entry){
            if(!is_array($entry))throw new InvalidArgumentException('Invalid branch mapping');
            self::fields($entry,['branch','node','epoch']);
            $branch=self::id($entry['branch']);$node=self::id($entry['node']);$epoch=self::positive($entry['epoch']);
            if($branch===$expectedOrg||isset($map[$branch])||isset($nodes[$node]))
                throw new InvalidArgumentException('Duplicate branch or writer');
            $map[$branch]=['node'=>$node,'epoch'=>$epoch];
            $nodes[$node]=true;
        }
        ksort($map,SORT_STRING);
        return new self($expectedOrg,$r,$central,$map,hash('sha256',$pinnedSigner),hash('sha256',$wire));
    }

    public function wireSha256():string{return $this->wireHash;}
    public function revision():int{return $this->revision;}
    public function organization():string{return $this->org;}
    public function partitionForNode(string $node):?string{
        if($node===$this->central)return $this->org;
        foreach($this->branches as $partition=>$mapping)if($mapping['node']===$node)return $partition;
        return null;
    }

    public function writer(string $partition):?string{
        if($partition===$this->org)return $this->central;
        return $this->branches[$partition]['node']??null;
    }

    public function permits(string $node,string $partition,int $epoch):bool{
        if($this->writer($partition)!==$node)return false;
        return $epoch===($partition===$this->org?1:($this->branches[$partition]['epoch']??0));
    }

    public function assertSafeSuccessor(self $old):void{
        if($this->org!==$old->org||$this->signerHash!==$old->signerHash||$this->revision!==$old->revision+1)
            throw new InvalidArgumentException('Authority rollback, gap or trust-root change rejected');
        if($this->central!==$old->central||$this->branches!==$old->branches)
            throw new InvalidArgumentException('Authority topology change requires verified fence and handover');
    }
}
