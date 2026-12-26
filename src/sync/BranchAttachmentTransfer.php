<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchOwnership.php';

/** Internal private-store operations. Each path must be canonical and must not
 * traverse symbolic links. Publishing via a hard link is atomic and cannot
 * overwrite a conflicting destination. Unsupported filesystems fail closed. */
final class BranchAttachmentFiles
{
    private static function normalized(string $p):string{
        $p=rtrim(str_replace('\\','/',$p),'/');
        return PHP_OS_FAMILY==='Windows'?strtolower($p):$p;
    }
    public static function canonicalDir(string $p):string{
        $actual=realpath($p);
        if($actual===false||!is_dir($p)||is_link($p)||self::normalized($p)!==self::normalized($actual))
            throw new InvalidArgumentException('Unsafe attachment storage directory');
        return rtrim($actual,'/\\');
    }
    public static function subdir(string $parent,string $name,bool $create=false):string{
        if(!preg_match('/\A[a-z0-9-]+\z/D',$name))throw new InvalidArgumentException('Unsafe attachment directory name');
        $parent=self::canonicalDir($parent);$dir=$parent.'/'.$name;
        if($create&&!file_exists($dir)&&!is_link($dir)&&!@mkdir($dir,0700)&&!is_dir($dir))
            throw new RuntimeException('Attachment staging directory unavailable');
        return self::canonicalDir($dir);
    }
    private static function safeFilename(string $name):void{
        if(!preg_match('/\A[a-z0-9.-]+\z/D',$name)||$name==='.'||$name==='..')
            throw new InvalidArgumentException('Unsafe attachment filename');
    }
    public static function exists(string $dir,string $name):bool{
        self::safeFilename($name);$dir=self::canonicalDir($dir);$p=$dir.'/'.$name;clearstatcache(true,$p);
        return file_exists($p)||is_link($p);
    }
    public static function read(string $dir,string $name,int $limit):string{
        self::safeFilename($name);$dir=self::canonicalDir($dir);$p=$dir.'/'.$name;clearstatcache(true,$p);
        $real=realpath($p);$before=@lstat($p);
        if($real===false||self::normalized($real)!==self::normalized($p)||!is_file($p)||is_link($p)||
            !$before||($before['nlink']??0)!==1||$before['size']<1||$before['size']>$limit)
            throw new InvalidArgumentException('Unsafe or oversized attachment file');
        $h=@fopen($p,'rb');if(!$h)throw new RuntimeException('Attachment file unavailable');
        try{
            if(!flock($h,LOCK_SH))throw new RuntimeException('Attachment file lock unavailable');
            $open=fstat($h);
            if(!$open||$open['dev']!==$before['dev']||$open['ino']!==$before['ino']||$open['size']!==$before['size'])
                throw new InvalidArgumentException('Attachment file changed during open');
            $data=stream_get_contents($h,$limit+1);
            clearstatcache(true,$p);$after=@lstat($p);$actual=realpath($p);
            if(!is_string($data)||strlen($data)!==$open['size']||!$after||$actual===false||
                self::normalized($actual)!==self::normalized($p)||is_link($p)||$after['nlink']!==1||
                $after['dev']!==$open['dev']||$after['ino']!==$open['ino']||$after['size']!==$open['size']||
                $after['mtime']!==$open['mtime']||$after['ctime']!==$open['ctime'])
                throw new InvalidArgumentException('Attachment file changed during read');
            return $data;
        }finally{fclose($h);}
    }
    /** Returns false when a destination already existed. Caller then verifies its
     * exact contents. Neither rename nor fopen(w) is used on a destination. */
    public static function put(string $dir,string $name,string $data):bool{
        self::safeFilename($name);$dir=self::canonicalDir($dir);$path=$dir.'/'.$name;
        if(self::exists($dir,$name))return false;
        $tmp=$dir.'/stage-'.bin2hex(random_bytes(16));$h=@fopen($tmp,'xb');
        if(!$h)throw new RuntimeException('Unable to create private attachment staging file');
        try{
            @chmod($tmp,0600);
            try{
                $len=strlen($data);$done=0;
                while($done<$len){$n=fwrite($h,substr($data,$done));if($n===false||$n===0)throw new RuntimeException('Incomplete attachment staging write');$done+=$n;}
                if(!fflush($h)||(function_exists('fsync')&&!fsync($h)))throw new RuntimeException('Attachment staging flush failed');
            }finally{fclose($h);}
            self::canonicalDir($dir);
            if(@link($tmp,$path))return true;
            if(self::exists($dir,$name))return false;
            throw new RuntimeException('Atomic no-overwrite attachment publication unavailable');
        }finally{if(is_file($tmp)&&!is_link($tmp))@unlink($tmp);}
    }
}

/** Signed wire metadata and per-recipient protected material. No raw storage
 * key or file bytes is emitted in a wire envelope or a failure message. */
final class BranchAttachmentWire
{
    public const MAX_FILE=8000000;
    public const CHUNK=262144;
    public const MAX_PACKET=1048576;
    public const META=['org','sender','recipient','partition','epoch','attachment_id','version','size','sha256','mime','storage_key_sha256','chunk_size','chunk_hashes'];
    public static function fields(array $v,array $names):void{$k=array_keys($v);sort($k);sort($names);if($k!==$names)throw new InvalidArgumentException('Unexpected attachment transfer fields');}
    public static function id(mixed $v,int $length=32):string{
        if(!is_string($v)||strlen($v)!==$length||!preg_match('/\A[a-f0-9]+\z/D',$v))throw new InvalidArgumentException('Invalid attachment transfer identity');
        return $v;
    }
    public static function number(mixed $n,int $max=2147483647,int $min=1):int{
        if(!is_int($n)||$n<$min||$n>$max)throw new InvalidArgumentException('Invalid attachment transfer size or version');return $n;
    }
    public static function dbNumber(mixed $n,int $max):int{
        if(is_string($n)&&ctype_digit($n)&&strlen($n)<=10)$n=(int)$n;
        return self::number($n,$max);
    }
    private static function decode(string $raw):array{
        try{$v=json_decode($raw,true,32,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Invalid attachment packet');}
        if(!is_array($v)||packJson($v)!==$raw)throw new InvalidArgumentException('Noncanonical attachment packet');return $v;
    }
    public static function base64(mixed $s,int $max):string{
        if(!is_string($s)||strlen($s)>$max||($v=base64_decode($s,true))===false||base64_encode($v)!==$s)
            throw new InvalidArgumentException('Invalid attachment envelope');return $v;
    }
    public static function sign(array $body,string $secret):string{
        if(strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new InvalidArgumentException('Invalid attachment signer');
        $raw=packJson($body);$wire=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$secret))]);
        if(strlen($wire)>self::MAX_PACKET)throw new InvalidArgumentException('Attachment packet too large');return $wire;
    }
    public static function verify(string $wire,string $pinnedSender):array{
        if(strlen($wire)>self::MAX_PACKET||strlen($pinnedSender)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Invalid attachment packet or sender key');
        $env=self::decode($wire);self::fields($env,['body','sig']);
        $raw=self::base64($env['body'],self::MAX_PACKET);$sig=self::base64($env['sig'],128);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$raw,$pinnedSender))
            throw new InvalidArgumentException('Attachment packet signature rejected');
        return self::decode($raw);
    }
    public static function seal(array $body,string $recipientKey):string{
        if(strlen($recipientKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Invalid attachment recipient key');
        $raw=packJson($body);
        try{return base64_encode(sodium_crypto_box_seal($raw,sodium_crypto_sign_ed25519_pk_to_curve25519($recipientKey)));}
        catch(Throwable $e){throw new InvalidArgumentException('Attachment payload could not be sealed');}
        finally{sodium_memzero($raw);}
    }
    public static function open(mixed $box,string $recipientSecret):array{
        if(strlen($recipientSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new InvalidArgumentException('Invalid attachment recipient identity');
        $private=null;$pair=null;$raw=null;
        try{
            $cipher=self::base64($box,self::MAX_PACKET);
            $private=sodium_crypto_sign_ed25519_sk_to_curve25519($recipientSecret);
            $public=sodium_crypto_sign_ed25519_pk_to_curve25519(sodium_crypto_sign_publickey_from_secretkey($recipientSecret));
            $pair=sodium_crypto_box_keypair_from_secretkey_and_publickey($private,$public);
            $raw=sodium_crypto_box_seal_open($cipher,$pair);
            if(!is_string($raw))throw new InvalidArgumentException('Attachment payload rejected');
            return self::decode($raw);
        }catch(Throwable $e){throw new InvalidArgumentException('Attachment payload could not be authenticated');}
        finally{foreach(['private','pair','raw'] as $k)if(is_string($$k))sodium_memzero($$k);}
    }
    public static function mime(string $data,string $expected):void{
        if(!in_array($expected,['application/pdf','image/jpeg','image/png','image/webp'],true)||
            (new finfo(FILEINFO_MIME_TYPE))->buffer($data)!==$expected)
            throw new InvalidArgumentException('Attachment MIME verification failed');
        if(str_starts_with($expected,'image/')){
            $size=@getimagesizefromstring($data);
            if(!$size||$size[0]>12000||$size[1]>12000)throw new InvalidArgumentException('Attachment image validation failed');
        }
    }
    public static function meta(array $m,BranchAuthorityManifest $a,string $sender,string $recipient):array{
        self::fields($m,self::META);$out=[];foreach(self::META as $k)$out[$k]=$m[$k];
        foreach(['org','sender','recipient','partition','attachment_id'] as $k)self::id($out[$k]);
        foreach(['sha256','storage_key_sha256'] as $k)self::id($out[$k],64);
        self::number($out['epoch']);self::number($out['version']);self::number($out['size'],self::MAX_FILE);
        if($out['org']!==$a->organization()||$out['sender']!==$sender||$out['recipient']!==$recipient||
            $out['partition']===$out['org']||$sender===$recipient||$a->partitionForNode($recipient)!==$out['org']||
            !$a->permits($sender,$out['partition'],$out['epoch'])||$out['chunk_size']!==self::CHUNK||
            !in_array($out['mime'],['application/pdf','image/jpeg','image/png','image/webp'],true)||
            !is_array($out['chunk_hashes'])||!array_is_list($out['chunk_hashes'])||
            count($out['chunk_hashes'])!==intdiv($out['size']+self::CHUNK-1,self::CHUNK))
            throw new InvalidArgumentException('Wrong attachment authority or chunk plan');
        foreach($out['chunk_hashes'] as $h)self::id($h,64);
        return $out;
    }
}

/** Preparation only. Uses the actual owned CLEAN attachment and its
 * verified private file; no arbitrary path nor caller-provided file bytes. */
final class BranchAttachmentTransfer
{
    public static function prepare(Database $db,BranchAuthorityManifest $authority,string $sender,string $recipient,int $epoch,string $senderSecret,string $recipientKey,string $attachmentId):array{
        BranchAttachmentWire::id($attachmentId);
        $partition=$authority->partitionForNode($sender);$org=$authority->organization();
        if($partition===null||$partition===$org||!$authority->permits($sender,$partition,$epoch)||
            $authority->partitionForNode($recipient)!==$org||strlen($senderSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)
            throw new InvalidArgumentException('Attachment sender or recipient unavailable');
        $row=$db->get('attachments',requireId($attachmentId));
        $ownership=new BranchOwnership(requireId($org),fn($t,$id)=>$db->get($t,$id));
        if(!$row||$row['state']!=='CLEAN'||$row['encryption_key_ref']!==null||$ownership->partition('attachments',$row)!==$partition)
            throw new InvalidArgumentException('Attachment ownership or state unavailable');
        $key=BranchAttachmentWire::id($row['storage_key'],48);$size=BranchAttachmentWire::dbNumber($row['size_bytes'],BranchAttachmentWire::MAX_FILE);
        $version=BranchAttachmentWire::dbNumber($row['row_version'],2147483647);
        if(!is_string($row['sha256_digest'])||strlen($row['sha256_digest'])!==32)
            throw new InvalidArgumentException('Attachment digest unavailable');
        $files=BranchAttachmentFiles::subdir($db->config['storage'],'files');
        $data=BranchAttachmentFiles::read($files,$key,BranchAttachmentWire::MAX_FILE);
        $sha=hash('sha256',$data);
        if(strlen($data)!==$size||!hash_equals(hex($row['sha256_digest']),$sha))
            throw new InvalidArgumentException('Source attachment integrity failed');
        BranchAttachmentWire::mime($data,$row['verified_mime']);
        if($row['file_purpose']==='HALL_MEDIA'&&!str_starts_with($row['verified_mime'],'image/'))
            throw new InvalidArgumentException('Hall media must contain verified image');
        $targets=['target_item_id','target_booking_id','target_document_id','target_work_order_id','target_work_line_id','target_approval_id','target_operation_id'];
        if(count(array_filter($targets,fn($f)=>$row[$f]!==null))!==1)throw new InvalidArgumentException('Attachment target identity invalid');
        $parts=str_split($data,BranchAttachmentWire::CHUNK);
        $meta=BranchAttachmentWire::meta(['org'=>$org,'sender'=>$sender,'recipient'=>$recipient,'partition'=>$partition,
            'epoch'=>$epoch,'attachment_id'=>$attachmentId,'version'=>$version,'size'=>$size,'sha256'=>$sha,'mime'=>$row['verified_mime'],
            'storage_key_sha256'=>hash('sha256',$key),'chunk_size'=>BranchAttachmentWire::CHUNK,
            'chunk_hashes'=>array_map(fn($p)=>hash('sha256',$p),$parts)],$authority,$sender,$recipient);
        $id=hash('sha256',packJson($meta));
        $keyBox=BranchAttachmentWire::seal(['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_STORAGE_KEY','transfer_id'=>$id,'storage_key'=>$key],$recipientKey);
        $manifest=BranchAttachmentWire::sign(['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_MANIFEST','transfer_id'=>$id,'metadata'=>$meta,'key_box'=>$keyBox],$senderSecret);
        $packets=[];
        foreach($parts as $i=>$part){
            $payload=BranchAttachmentWire::seal(['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_CHUNK_DATA','transfer_id'=>$id,'index'=>$i,'data'=>base64_encode($part)],$recipientKey);
            $packets[]=BranchAttachmentWire::sign(['v'=>1,'purpose'=>'MRASIM_ATTACHMENT_CHUNK','transfer_id'=>$id,'sender'=>$sender,'recipient'=>$recipient,'index'=>$i,'payload_box'=>$payload],$senderSecret);
        }
        if($db->get('attachments',requireId($attachmentId))!==$row)throw new InvalidArgumentException('Attachment changed during transfer preparation');
        return ['transfer_id'=>$id,'manifest'=>$manifest,'chunks'=>$packets];
    }
}

/** Receiver bound to one pinned sender and one central recipient; public
 * metadata and protected chunks persist in the private local store. Blob
 * publication is not a database acknowledgement. The eventual replica applier
 * must bind the exact file using verifiedKey and commit through signed inbox. */
final class BranchAttachmentReceiver
{
    private readonly string $stage;
    private readonly string $files;
    public function __construct(string $storage,private readonly BranchAuthorityManifest $authority,private readonly string $recipient,
        private readonly string $recipientSecret,private readonly string $sender,private readonly string $senderKey){
        $p=$authority->partitionForNode($sender);
        if($p===null||$p===$authority->organization()||$authority->partitionForNode($recipient)!==$authority->organization()||
            strlen($recipientSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||strlen($senderKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            throw new InvalidArgumentException('Attachment receiver identity unavailable');
        $this->files=BranchAttachmentFiles::subdir($storage,'files',true);
        $this->stage=BranchAttachmentFiles::subdir($storage,'attachment-receive-v1',true);
    }
    private function manifest(string $wire):array{
        $v=BranchAttachmentWire::verify($wire,$this->senderKey);
        BranchAttachmentWire::fields($v,['v','purpose','transfer_id','metadata','key_box']);
        if($v['v']!==1||$v['purpose']!=='MRASIM_ATTACHMENT_MANIFEST'||!is_array($v['metadata']))
            throw new InvalidArgumentException('Invalid attachment manifest');
        $meta=BranchAttachmentWire::meta($v['metadata'],$this->authority,$this->sender,$this->recipient);
        $id=hash('sha256',packJson($meta));
        if(!hash_equals($id,BranchAttachmentWire::id($v['transfer_id'],64)))throw new InvalidArgumentException('Attachment manifest identity mismatch');
        $box=BranchAttachmentWire::open($v['key_box'],$this->recipientSecret);
        BranchAttachmentWire::fields($box,['v','purpose','transfer_id','storage_key']);
        $key=BranchAttachmentWire::id($box['storage_key'],48);
        if($box['v']!==1||$box['purpose']!=='MRASIM_ATTACHMENT_STORAGE_KEY'||$box['transfer_id']!==$id||
            !hash_equals($meta['storage_key_sha256'],hash('sha256',$key)))throw new InvalidArgumentException('Attachment storage key context mismatch');
        return [$id,$meta,$key];
    }
    private function directory(string $id,bool $create=false):string{return BranchAttachmentFiles::subdir($this->stage,BranchAttachmentWire::id($id,64),$create);}
    private function load(string $id):array{
        $dir=$this->directory($id);
        [$actual,$meta,$key]=$this->manifest(BranchAttachmentFiles::read($dir,'manifest.json',BranchAttachmentWire::MAX_PACKET));
        if($actual!==$id)throw new InvalidArgumentException('Staged attachment identity mismatch');
        return [$dir,$meta,$key];
    }
    public function begin(string $wire):string{
        [$id,$meta,$key]=$this->manifest($wire);
        $dir=$this->directory($id,true);
        if(!BranchAttachmentFiles::put($dir,'manifest.json',$wire)){
            [, $old,$oldKey]=$this->load($id);
            if($old!==$meta||!hash_equals($oldKey,$key))throw new InvalidArgumentException('Conflicting attachment manifest');
        }
        return $id;
    }
    private function verifyPart(array $meta,int $i,string $part):void{
        $expected=min(BranchAttachmentWire::CHUNK,$meta['size']-$i*BranchAttachmentWire::CHUNK);
        if($expected<1||strlen($part)!==$expected||!hash_equals($meta['chunk_hashes'][$i],hash('sha256',$part)))
            throw new InvalidArgumentException('Attachment chunk integrity failed');
    }
    private function partName(int $i):string{return sprintf('part-%03d',$i);}
    public function receiveChunk(string $id,string $wire):void{
        [$dir,$meta]=$this->load($id);
        $v=BranchAttachmentWire::verify($wire,$this->senderKey);
        BranchAttachmentWire::fields($v,['v','purpose','transfer_id','sender','recipient','index','payload_box']);
        $i=BranchAttachmentWire::number($v['index'],count($meta['chunk_hashes'])-1,0);
        if($v['v']!==1||$v['purpose']!=='MRASIM_ATTACHMENT_CHUNK'||$v['transfer_id']!==$id||$v['sender']!==$this->sender||$v['recipient']!==$this->recipient)
            throw new InvalidArgumentException('Attachment chunk scope mismatch');
        $box=BranchAttachmentWire::open($v['payload_box'],$this->recipientSecret);
        BranchAttachmentWire::fields($box,['v','purpose','transfer_id','index','data']);
        if($box['v']!==1||$box['purpose']!=='MRASIM_ATTACHMENT_CHUNK_DATA'||$box['transfer_id']!==$id||$box['index']!==$i)
            throw new InvalidArgumentException('Protected attachment chunk scope mismatch');
        $part=BranchAttachmentWire::base64($box['data'],4*(int)ceil(BranchAttachmentWire::CHUNK/3));
        $this->verifyPart($meta,$i,$part);$name=$this->partName($i);
        if(!BranchAttachmentFiles::put($dir,$name,$part)){
            $old=BranchAttachmentFiles::read($dir,$name,BranchAttachmentWire::CHUNK);
            $this->verifyPart($meta,$i,$old);
            if(!hash_equals($old,$part))throw new InvalidArgumentException('Conflicting duplicate attachment chunk');
        }
    }
    private function verifyBlob(string $data,array $meta):void{
        if(strlen($data)!==$meta['size']||!hash_equals($meta['sha256'],hash('sha256',$data)))
            throw new InvalidArgumentException('Materialized attachment integrity failed');
        BranchAttachmentWire::mime($data,$meta['mime']);
    }
    public function publish(string $id):array{
        [$dir,$meta,$key]=$this->load($id);$data='';
        foreach($meta['chunk_hashes'] as $i=>$hash){
            $part=BranchAttachmentFiles::read($dir,$this->partName($i),BranchAttachmentWire::CHUNK);
            $this->verifyPart($meta,$i,$part);$data.=$part;
        }
        $this->verifyBlob($data,$meta);
        // A file may be left privately materialized when a later DB transaction
        // fails. No attachment row/receipt is created here; retry is exact,
        // conflicting files are never overwritten, and stage is retained.
        BranchAttachmentFiles::put($this->files,$key,$data);
        $this->verifyBlob(BranchAttachmentFiles::read($this->files,$key,BranchAttachmentWire::MAX_FILE),$meta);
        return ['transfer_id'=>$id,'attachment_id'=>$meta['attachment_id'],'version'=>$meta['version'],
            'size'=>$meta['size'],'sha256'=>$meta['sha256'],'mime'=>$meta['mime']];
    }
    /** Trusted internal replica binding. Returns the private local key only
     * after matching the signed manifest to the exact incoming row and re-
     * verifying a fully materialized file. No network download/receipt here. */
    public function verifiedKey(string $id,array $expected):string{
        [, $meta,$key]=$this->load($id);
        $fields=['org','sender','recipient','partition','epoch','attachment_id','version','size','sha256','mime'];
        BranchAttachmentWire::fields($expected,$fields);
        foreach($fields as $f)if($expected[$f]!==$meta[$f])throw new InvalidArgumentException('Attachment row/materialization context mismatch');
        $this->verifyBlob(BranchAttachmentFiles::read($this->files,$key,BranchAttachmentWire::MAX_FILE),$meta);
        return $key;
    }
}
