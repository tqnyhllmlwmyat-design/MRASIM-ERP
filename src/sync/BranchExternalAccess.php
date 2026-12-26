<?php
declare(strict_types=1);

/** Root-authorized, branch-bound external identity; never a general replication
 * or credential-write capability. Local enrollment only, no central secret. */
final class BranchExternalAccess
{
    public const ACTOR='sync-external-access:v1';
    private const CODE='BRANCH_EXTERNAL_ACCESS_ACCEPTED_V1';
    private const LIMIT=2048;
    private const FIELDS=['v','purpose','action','org','partition','node','revision','epoch','lease_sha256','lease_expires_at','user','username','audience','supplier','role','grant','permission','role_code','seat_no','sequence','previous_sha256','issued_at','redeem_by','expires_at','invitation'];
    private function __construct(private readonly string $wire,private readonly array $body){}
    private static function fail():never{throw new Fault(403,'تفويض الحساب المحلي غير صالح أو غير متاح.');}
    private static function hex(mixed $v,int $n=32):bool{return is_string($v)&&strlen($v)===$n&&ctype_xdigit($v)&&strtolower($v)===$v;}
    private static function frame(string $wire,string $key):array{
        if(strlen($wire)>16384||strlen($wire)<32)self::fail();
        try{$frame=json_decode($wire,true,16,JSON_THROW_ON_ERROR);
            if(!is_array($frame)||array_keys($frame)!==['body','sig']||!is_string($frame['body'])||!is_string($frame['sig'])||packJson($frame)!==$wire)self::fail();
            $raw=base64_decode($frame['body'],true);$sig=base64_decode($frame['sig'],true);
            if(!is_string($raw)||!is_string($sig)||base64_encode($raw)!==$frame['body']||base64_encode($sig)!==$frame['sig']||
               strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$raw,$key))self::fail();
            $b=json_decode($raw,true,16,JSON_THROW_ON_ERROR);
            if(!is_array($b)||packJson($b)!==$raw)self::fail();return $b;
        }catch(Throwable $e){self::fail();}
    }
    public static function signed(string $wire,BranchRuntimeIdentity $id):self{
        $b=self::frame($wire,$id->rootPublic());
        if(array_keys($b)!==self::FIELDS||$b['v']!==1||$b['purpose']!=='MRASIM_BRANCH_EXTERNAL_ACCESS'||
           !in_array($b['action'],['ENROLL','RENEW','REVOKE'],true)||$b['org']!==$id->organization()||
           $b['partition']!==$id->partition()||$b['node']!==$id->node()||$b['org']===$b['partition']||
           !is_int($b['revision'])||$b['revision']!==$id->authority()->revision()||!is_int($b['epoch'])||
           !$id->authority()->permits($b['node'],$b['partition'],$b['epoch'])||
           !self::hex($b['lease_sha256'],64)||!self::hex($b['user'])||!self::hex($b['invitation'])||
           !is_string($b['username'])||!preg_match('/\A[a-z0-9][a-z0-9_.-]{2,63}\z/D',$b['username'])||
           !in_array($b['audience'],['CUSTOMER','SUPPLIER'],true)||!is_int($b['sequence'])||$b['sequence']<1||$b['sequence']>1024||
           ($b['action']==='ENROLL'?($b['sequence']!==1||$b['previous_sha256']!==null):($b['sequence']<2||!self::hex($b['previous_sha256'],64)))||
           !is_int($b['issued_at'])||!is_int($b['redeem_by'])||!is_int($b['expires_at'])||!is_int($b['lease_expires_at'])||
           $b['issued_at']<1||$b['issued_at']>=$b['redeem_by']||$b['redeem_by']>$b['issued_at']+600||$b['redeem_by']>$b['expires_at']||$b['redeem_by']>$b['lease_expires_at']||
           $b['expires_at']<=$b['issued_at']||$b['expires_at']>$b['lease_expires_at'])self::fail();
        foreach(['supplier','role','grant','permission','role_code','seat_no'] as $f){
            if($b['audience']==='CUSTOMER'&&$b[$f]!==null)self::fail();
        }
        if($b['audience']==='SUPPLIER'){
            foreach(['supplier','role','grant','permission'] as $f)if(!self::hex($b[$f]))self::fail();
            if(!is_string($b['role_code'])||!preg_match('/\A[A-Z][A-Z0-9_-]{0,47}\z/D',$b['role_code'])||$b['seat_no']!==null||$b['role_code']==='OWNER')self::fail();
        }
        return new self($wire,$b);
    }
    public function body():array{return $this->body;}
    private function key():string{$b=$this->body;return hash('sha256',packJson(['MRASIM:branch-external-access:v1',$b['org'],$b['partition'],$b['node'],$b['user'],$b['sequence']]),true);}
    private static function equalBinding(array $a,array $b):bool{
        foreach(['org','partition','node','revision','epoch','user','username','audience','supplier','role','grant','permission','role_code','seat_no'] as $k)if($a[$k]!==$b[$k])return false;
        return true;
    }
    /** Verify all durable extra identities, including expired/revoked history.
     * Does not grant authority; current lease/time/policy checked separately. */
    public static function stored(Database $db,BranchRuntimeIdentity $id):array{return self::readHistory($db,$id);}
    private static function readHistory(Database $db,BranchRuntimeIdentity $id,?string $missing=null,bool $partial=false,bool $discover=false):array{
        $rows=$db->all("SELECT * FROM audit_events WHERE created_actor=? OR result_code=? ORDER BY occurred_at,id LIMIT ".(self::LIMIT+1),[self::ACTOR,self::CODE]);
        if(count($rows)>self::LIMIT)self::fail();$chains=[];$anchors=[];
        foreach($rows as $r){
            $d=unpackJson($r['event_details']);
            if(count($d)!==2||!is_string($d['ciphertext']??null)||!self::hex($d['sha256']??null,64)||strlen($d['ciphertext'])>48000)self::fail();
            $cipher=base64_decode($d['ciphertext'],true);
            if(!is_string($cipher)||base64_encode($cipher)!==$d['ciphertext'])self::fail();
            try{$raw=decryptLocal($db->config,$cipher);$secret=json_decode($raw,true,16,JSON_THROW_ON_ERROR);}catch(Throwable $e){self::fail();}
            if(!is_array($secret)||array_keys($secret)!==['wire','receipt']||!is_string($secret['wire'])||!is_string($secret['receipt'])||packJson($secret)!==$raw||!hash_equals($d['sha256'],hash('sha256',$secret['wire'])))self::fail();
            $cap=self::signed($secret['wire'],$id);$b=$cap->body;
            $p=self::frame($secret['receipt'],$id->nodePublic());
            if(array_keys($p)!==['wire_sha256','credential','credential_sha256','accepted_at']||
               $p['wire_sha256']!==$d['sha256']||!self::hex($p['credential'])||!self::hex($p['credential_sha256'],64)||
               !is_int($p['accepted_at'])||$p['accepted_at']<$b['issued_at']||$p['accepted_at']>$b['redeem_by']||
               $p['accepted_at']>=$b['expires_at']||$p['accepted_at']>time()||
               $r['created_actor']!==self::ACTOR||$r['result_code']!==self::CODE||$r['event_kind']!=='DOMAIN_ACTION'||
               $r['org_id']!==requireId($b['org'])||$r['unit_id']!==requireId($b['partition'])||$r['entity_id']!==requireId($b['user'])||
               !hash_equals($r['dedupe_key']??'',$cap->key()))self::fail();
            $event=['id'=>$r['id'],'org_id'=>$r['org_id'],'unit_id'=>$r['unit_id'],'event_kind'=>'DOMAIN_ACTION',
                'event_details'=>['ciphertext'=>$d['ciphertext'],'sha256'=>$d['sha256']],'trace_id'=>$r['trace_id'],'occurred_at'=>$r['occurred_at'],
                'dedupe_key'=>$cap->key(),'result_code'=>self::CODE,'entity_id'=>$r['entity_id']];
            foreach($event as $k=>$v)if(is_string($v)&&binaryField($k))$event[$k]=hex($v);
            ksort($event);if(!hash_equals($r['event_digest'],hash('sha256',packJson([self::ACTOR,$event]),true)))self::fail();
            if(isset($chains[$b['user']][$b['sequence']]))self::fail();
            $chains[$b['user']][$b['sequence']]=['body'=>$b,'sha'=>$p['wire_sha256'],'receipt'=>$p];
            $anchors[self::anchorName($b['user'],$b['sequence'])]=hash('sha256',$secret['receipt']);
        }
        $users=[];$roles=[];$grants=[];$invitations=[];
        foreach($chains as $u=>$chain){
            ksort($chain,SORT_NUMERIC);$prior=null;$i=0;
            foreach($chain as $e){
                $b=$e['body'];$p=$e['receipt'];$i++;
                if($b['sequence']!==$i||isset($invitations[$b['invitation']])||
                   ($prior===null?$b['action']!=='ENROLL':($b['action']==='ENROLL'||$prior['body']['action']==='REVOKE'||
                    !self::equalBinding($b,$prior['body'])||$b['previous_sha256']!==$prior['sha']||$b['issued_at']<$prior['body']['issued_at']||
                    $p['credential']!==$prior['receipt']['credential']||$p['credential_sha256']!==$prior['receipt']['credential_sha256'])))self::fail();
                $invitations[$b['invitation']]=true;$prior=$e;
            }
            $b=$prior['body'];$p=$prior['receipt'];$revoked=$b['action']==='REVOKE';
            $row=$db->get('users',requireId($u));$credential=$db->get('auth_records',requireId($p['credential']));
            if(!$row||$row['created_actor']!==self::ACTOR||$row['email_normalized']!==authNormalizedEmail($b['username'])||
               $row['state']!==($revoked?'SUSPENDED':'ACTIVE')||$row['phone_e164']!==null||!$credential||
               $credential['created_actor']!==self::ACTOR||$credential['user_id']!==$row['id']||$credential['issuer_key']!=='LOCAL'||
               $credential['credential_kind']!=='PASSWORD'||$credential['state']!=='ACTIVE'||
               !is_string($credential['secret_digest'])||!hash_equals($p['credential_sha256'],hash('sha256',$credential['secret_digest']))||
               count($db->all("SELECT id FROM auth_records WHERE user_id=? AND credential_kind<>'SESSION' LIMIT 2",[bytes($row['id'])]))!==1)self::fail();
            $users[$u]=$prior;
            if($b['audience']==='SUPPLIER'){
                $role=$db->get('roles',requireId($b['role']));$grant=$db->get('role_grants',requireId($b['grant']));$perm=$db->get('role_permissions',requireId($b['permission']));
                if(!$role||$role['created_actor']!==self::ACTOR||$role['org_id']!==requireId($b['org'])||$role['role_code']!==$b['role_code']||
                   $role['audience']!=='SUPPLIER'||$role['scope_allowed']!=='UNIT_ONLY'||$role['unit_kind_allowed']!=='BRANCH'||$role['state']!=='ACTIVE'||
                   (int)$role['is_protected']!==0||$role['seat_limit']!==null||!$perm||$perm['created_actor']!==self::ACTOR||
                   $perm['role_id']!==$role['id']||$perm['org_id']!==$role['org_id']||$perm['permission_code']!=='portal'||$perm['state']!=='ENABLED'||
                   count($db->all("SELECT id FROM role_permissions WHERE role_id=? LIMIT 2",[bytes($role['id'])]))!==1||
                   !$grant||$grant['created_actor']!==self::ACTOR||$grant['org_id']!==$role['org_id']||$grant['unit_id']!==requireId($b['partition'])||
                   $grant['user_id']!==$row['id']||$grant['role_id']!==$role['id']||$grant['audience']!=='SUPPLIER'||$grant['scope_mode']!=='UNIT'||
                   $grant['supplier_id']!==requireId($b['supplier'])||$grant['parent_grant_id']!==null||$grant['seat_no']!==null||
                   $grant['state']!==($revoked?'REVOKED':'ACTIVE')||strtotime($grant['valid_to'].' UTC')!==$b['expires_at']||
                   isset($grants[$b['grant']]))self::fail();
                $roles[$b['role']]=true;$grants[$b['grant']]=$revoked?'REVOKED':'ACTIVE';
            }
            $expected=$b['audience']==='CUSTOMER'?0:1;
            if(count($db->all("SELECT id FROM role_grants WHERE user_id=? LIMIT 2",[bytes($row['id'])]))!==$expected)self::fail();
        }
        $candidate=self::assertAnchors($db,$anchors,$missing,$partial,$discover);$repairCandidate=null;
        if($candidate!==null){
            $u=substr($candidate,0,32);$seq=(int)substr($candidate,33,4);
            if(($users[$u]['body']['sequence']??null)!==$seq)self::fail();
            $repairCandidate=['user'=>$u,'sequence'=>$seq,'anchor_sha256'=>$anchors[$candidate]];
        }
        return ['users'=>$users,'roles'=>$roles,'grants'=>$grants,'invitations'=>$invitations,'anchors'=>$anchors,'repair_candidate'=>$repairCandidate];
    }
    /** Private append-only acceptance evidence; protects against DB-only
     * suffix rollback. Whole-disk rollback is outside this filesystem boundary.
     * Anchor stores only digest of the already node-signed receipt, never PII. */
    private static function anchorName(string $user,int $seq):string{
        if(!self::hex($user)||$seq<1||$seq>1024)self::fail();
        return $user.'-'.sprintf('%04d',$seq).'.sha256';
    }
    private static function anchorDir(Database $db,bool $create):?string{
        $storage=$db->config['storage']??null;$base=is_string($storage)?realpath($storage):false;
        if($base===false||!is_dir($base)||is_link($storage))self::fail();
        $dir=$base.DIRECTORY_SEPARATOR.'branch-external-acceptance-v1';
        if(!file_exists($dir)&&!is_link($dir)){
            if(!$create)return null;$old=umask(0077);
            try{if(!@mkdir($dir,0700)&&!is_dir($dir))self::fail();}finally{umask($old);}
        }
        if(is_link($dir)||!is_dir($dir)||realpath($dir)===false||
           (PHP_OS_FAMILY!=='Windows'&&((fileperms($dir)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($dir)!==posix_geteuid()))))self::fail();
        return $dir;
    }
    private static function anchorBytes(string $file):string{
        clearstatcache(true,$file);
        if(is_link($file)||!is_file($file)||!is_readable($file)||filesize($file)>65||
           (PHP_OS_FAMILY!=='Windows'&&((fileperms($file)&0077)!==0||(function_exists('posix_geteuid')&&fileowner($file)!==posix_geteuid()))))self::fail();
        $data=file_get_contents($file,false,null,0,66);
        if(!is_string($data)||strlen($data)>65)self::fail();return $data;
    }
    private static function assertAnchors(Database $db,array $expected,?string $missing,bool $partial,bool $discover):?string{
        $dir=self::anchorDir($db,false);$seen=[];$gaps=[];
        if($dir!==null){
            $files=scandir($dir);
            if(!is_array($files)||count($files)>self::LIMIT+2)self::fail();
            foreach($files as $name){
                if($name==='.'||$name==='..')continue;
                if(!preg_match('/\A[a-f0-9]{32}-[0-9]{4}\.sha256\z/D',$name)||!isset($expected[$name]))self::fail();
                $seen[$name]=true;$actual=self::anchorBytes($dir.DIRECTORY_SEPARATOR.$name);$want=$expected[$name]."\n";
                if(!hash_equals($want,$actual)){
                    if($discover&&str_starts_with($want,$actual))$gaps[$name]=true;
                    elseif(!($partial&&$missing===$name&&str_starts_with($want,$actual)))self::fail();
                }
            }
        }
        foreach($expected as $name=>$digest)if(!isset($seen[$name])){if($discover)$gaps[$name]=true;elseif($name!==$missing)self::fail();}
        if($discover){if(count($gaps)!==1)self::fail();return array_key_first($gaps);}
        return null;
    }
    private static function publishAnchor(Database $db,string $name,string $digest,bool $repair):void{
        if(!self::hex($digest,64)||!preg_match('/\A[a-f0-9]{32}-[0-9]{4}\.sha256\z/D',$name))self::fail();
        $dir=self::anchorDir($db,true);$file=$dir.DIRECTORY_SEPARATOR.$name;$want=$digest."\n";
        $exists=file_exists($file)||is_link($file);$old=umask(0077);$h=null;
        try{
            if($exists){
                if(!$repair||!str_starts_with($want,self::anchorBytes($file)))self::fail();
                $h=@fopen($file,'r+b');
            }else $h=@fopen($file,'x+b');
            if(!is_resource($h)||(PHP_OS_FAMILY!=='Windows'&&!chmod($file,0600))||!flock($h,LOCK_EX))self::fail();
            rewind($h);$prefix=stream_get_contents($h,66);
            if(!is_string($prefix)||!str_starts_with($want,$prefix)||(!$exists&&$prefix!=='')||fseek($h,0,SEEK_END)!==0)self::fail();
            $at=strlen($prefix);
            while($at<strlen($want)){$n=fwrite($h,substr($want,$at));if($n===false||$n===0)self::fail();$at+=$n;}
            if(!fflush($h)||(function_exists('fsync')&&!fsync($h)))self::fail();
        }finally{if(is_resource($h))fclose($h);umask($old);}
        if(!hash_equals($want,self::anchorBytes($file)))self::fail();
    }
    /** Only exact just-committed signed event; no arbitrary path/digest supplied. */
    public function publishAfterCommit(Database $db,BranchRuntimeBootstrap $runtime):void{
        if($runtime!==BranchRuntimeBootstrap::verifiedFor($db)||$db->inManagedTransaction()||$db->pdo->inTransaction())self::fail();
        $b=$this->body;$name=self::anchorName($b['user'],$b['sequence']);
        $h=self::readHistory($db,$runtime->identity(),$name);$entry=$h['users'][$b['user']]??null;
        if(!$entry||$entry['body']['sequence']!==$b['sequence']||$entry['sha']!==hash('sha256',$this->wire)||!isset($h['anchors'][$name]))self::fail();
        self::publishAnchor($db,$name,$h['anchors'][$name],false);self::stored($db,$runtime->identity());
    }
    /** Only native maintenance after exact existing activation/lease history
     * verification. Allows one latest missing/partial receipt, no orphan. */
    public static function historyForRepair(Database $db,BranchRuntimeIdentity $id,string $user,int $seq):array{
        if(PHP_SAPI!=='cli')self::fail();$name=self::anchorName($user,$seq);$h=self::readHistory($db,$id,$name,true);
        $entry=$h['users'][$user]??null;
        if(!$entry||$entry['body']['sequence']!==$seq||!isset($h['anchors'][$name]))self::fail();
        $dir=self::anchorDir($db,false);$file=$dir===null?null:$dir.DIRECTORY_SEPARATOR.$name;
        if($file!==null&&(file_exists($file)||is_link($file))&&hash_equals($h['anchors'][$name]."\n",self::anchorBytes($file)))self::fail();
        return $h;
    }
    public static function discoverHistoryForRepair(Database $db,BranchRuntimeIdentity $id):array{
        if(PHP_SAPI!=='cli')self::fail();return self::readHistory($db,$id,null,false,true);
    }
    public static function repairEvidence(Database $db,BranchRuntimeIdentity $id,string $user,int $seq):string{
        $name=self::anchorName($user,$seq);return self::historyForRepair($db,$id,$user,$seq)['anchors'][$name];
    }
    public static function publishRepair(Database $db,BranchRuntimeIdentity $id,string $user,int $seq,string $digest):void{
        if(PHP_SAPI!=='cli'||$db->inManagedTransaction()||$db->pdo->inTransaction()||!hash_equals(self::repairEvidence($db,$id,$user,$seq),$digest))self::fail();
        self::publishAnchor($db,self::anchorName($user,$seq),$digest,true);self::stored($db,$id);
    }

    public static function permitted(Database $db,array $row):bool{
        $runtime=BranchRuntimeBootstrap::verifiedFor($db);
        if($runtime?->mode()!=='BRANCH_ACTIVE')return $row['created_actor']!==self::ACTOR;
        if($row['created_actor']!==self::ACTOR)return true;
        try{$id=$runtime->identity();$e=self::stored($db,$id)['users'][hex($row['id'])]??null;
            if(!$e)return false;$b=$e['body'];
            if($b['action']==='REVOKE'||$b['lease_sha256']!==$runtime->leaseDigest()||$b['expires_at']<=time()||($runtime->leaseExpiry()??0)<=time())return false;
            if($b['audience']==='SUPPLIER'){
                $supplier=$db->get('suppliers',requireId($b['supplier']));
                if(!$supplier||$supplier['state']!=='ACTIVE'||$supplier['org_id']!==requireId($b['org'])||$supplier['managing_unit_id']!==requireId($b['partition']))return false;
            }
            $org=$db->get('org_units',requireId($b['org']));
            return $org&&moduleFlags($org)[$b['audience']==='CUSTOMER'?'customers':'suppliers'];
        }catch(Throwable $e){return false;}
    }
    public static function sessionExpiry(Database $db,array $row,int $requested):int{
        if(($row['created_actor']??null)!==self::ACTOR)return $requested;
        $rt=BranchRuntimeBootstrap::verifiedFor($db);
        if(!$rt||!self::permitted($db,$row))self::fail();
        $e=self::stored($db,$rt->identity())['users'][hex($row['id'])]??null;
        if(!$e)self::fail();
        $expiry=min($requested,$e['body']['expires_at'],$rt->leaseExpiry()??0);
        if($expiry<=time())self::fail();return $expiry;
    }
    public static function issuerBranches(Context $ctx):array{
        $rt=BranchRuntimeBootstrap::verifiedFor($ctx->db);
        if($rt?->mode()!=='CENTRAL_FENCED'||$ctx->user===null||$ctx->mustChangePassword()||!$ctx->can('*',$ctx->org['id']))return [];
        $id=$rt->identity();$out=[];
        foreach($id->peers() as $node=>$entry){
            $p=$entry['profile']??null;
            if($p instanceof BranchPeerProfile&&$p->sender()===$node&&$p->recipient()===$id->node()&&$id->authority()->permits($node,$p->partition(),$p->epoch()))$out[$p->partition()]=true;
        }
        return array_keys($out);
    }
    public static function canPrepareRecovery(Context $ctx):bool{
        $rt=BranchRuntimeBootstrap::verifiedFor($ctx->db);
        if($rt?->mode()!=='BRANCH_ACTIVE'||$ctx->user===null||$ctx->mustChangePassword())return false;
        $partition=requireId($rt->identity()->partition());
        foreach($ctx->grants as $g)if($g['audience']==='STAFF'&&$g['unit_id']===$partition&&$g['scope_mode']==='UNIT')return true;
        return false;
    }
    /** Branch operator signs only actual accepted status, not arbitrary supplied
     * sequence, identity or credentials. Center separately verifies proof/scope. */
    public static function recoveryProof(Context $ctx,array $data):array{
        $ctx->signedIn();
        if(!self::canPrepareRecovery($ctx)||count($data)!==2||!self::hex($data['user']??null)||!self::hex($data['prior_issue_sha256']??null,64))self::fail();
        $rt=BranchRuntimeBootstrap::verifiedFor($ctx->db);$id=$rt->identity();$db=$ctx->db;$user=$data['user'];
        return $db->tx(requireId($id->organization()),function()use($ctx,$data,$rt,$id,$db,$user){
            if(!self::canPrepareRecovery($ctx)||$rt!==BranchRuntimeBootstrap::verifiedFor($db)||($rt->leaseExpiry()??0)<=time()||!self::hex($rt->leaseDigest(),64))self::fail();
            $h=self::stored($db,$id);$e=$h['users'][$user]??null;
            if($e===null&&$db->get('users',requireId($user))!==null)self::fail();
            $now=time();$expiry=min($now+120,$rt->leaseExpiry());if($expiry<=$now)self::fail();
            $epoch=$id->peers()[$id->node()]['profile']->epoch();
            $b=['v'=>1,'purpose'=>'MRASIM_BRANCH_EXTERNAL_RECOVERY_PROOF','org'=>$id->organization(),'partition'=>$id->partition(),'node'=>$id->node(),
                'revision'=>$id->authority()->revision(),'epoch'=>$epoch,'lease_sha256'=>$rt->leaseDigest(),'lease_expires_at'=>$rt->leaseExpiry(),
                'user'=>$user,'accepted_sequence'=>$e['body']['sequence']??0,'accepted_sha256'=>$e['sha']??null,'prior_issue_sha256'=>$data['prior_issue_sha256'],
                'issued_at'=>$now,'expires_at'=>$expiry,'challenge'=>hex(newId())];
            $raw=packJson($b);$wire=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$id->nodeSecret()))]);
            return ['state'=>'EXTERNAL_RECOVERY_PROOF','wire'=>$wire,'sha256'=>hash('sha256',$wire),'filename'=>'mrasim-external-recovery-'.$b['challenge'].'.mrasimrecovery','expires_at'=>$expiry];
        });
    }

    public static function redeem(Context $ctx,array $data):array{
        if(array_diff(array_keys($data),['wire','password'])||!is_string($data['wire']??null))self::fail();
        $runtime=BranchRuntimeBootstrap::verifiedFor($ctx->db);
        if($runtime?->mode()!=='BRANCH_ACTIVE')self::fail();
        return $ctx->db->importBranchExternalAccess(self::signed($data['wire'],$runtime->identity()),$data['password']??null);
    }
    /** Caller is the specific guarded DB importer, never a route-supplied plan.
     * Returns only exact verified mapping and prior credential, not arbitrary SQL. */
    public function plan(Database $db,BranchRuntimeBootstrap $runtime,mixed $password):array{
        $b=$this->body;$now=time();$id=$runtime->identity();
        if($runtime!==BranchRuntimeBootstrap::verifiedFor($db)||$runtime->mode()!=='BRANCH_ACTIVE'||
           $b['lease_sha256']!==$runtime->leaseDigest()||$b['lease_expires_at']!==$runtime->leaseExpiry()||
           $now<$b['issued_at']||$now>$b['redeem_by']||$now>=$b['expires_at']||$now>=$b['lease_expires_at'])self::fail();
        self::signed($this->wire,$id);
        $stored=self::stored($db,$id);$old=$stored['users'][$b['user']]??null;
        if(isset($stored['invitations'][$b['invitation']]))self::fail();
        if($b['action']==='ENROLL'){
            if($old||$db->get('users',requireId($b['user']))||$db->one('SELECT id FROM users WHERE email_normalized=?',[authNormalizedEmail($b['username'])]))self::fail();
            $digest=password_hash(authNewPassword($password),defined('PASSWORD_ARGON2ID')?PASSWORD_ARGON2ID:PASSWORD_DEFAULT);
            $credential=hex(newId());
        }else{
            if($password!==null||!$old||$old['body']['action']==='REVOKE'||!self::equalBinding($b,$old['body'])||
               $b['sequence']!==$old['body']['sequence']+1||$b['previous_sha256']!==$old['sha']||$b['issued_at']<$old['body']['issued_at'])self::fail();
            $credential=$old['receipt']['credential'];$digest=$db->get('auth_records',requireId($credential))['secret_digest'];
        }
        if($b['action']!=='REVOKE'){
            $root=$db->get('org_units',requireId($b['org']));
            if(!$root||!moduleFlags($root)[$b['audience']==='CUSTOMER'?'customers':'suppliers'])self::fail();
            if($b['audience']==='SUPPLIER'){
                $s=$db->get('suppliers',requireId($b['supplier']));
                if(!$s||$s['state']!=='ACTIVE'||$s['org_id']!==requireId($b['org'])||$s['managing_unit_id']!==requireId($b['partition']))self::fail();
                if($b['action']==='ENROLL'){
                    if($db->get('role_grants',requireId($b['grant'])))self::fail();
                    if(isset($stored['roles'][$b['role']])){
                        $r=$db->get('roles',requireId($b['role']));$p=$db->get('role_permissions',requireId($b['permission']));
                        if(!$r||$r['role_code']!==$b['role_code']||!$p||$p['role_id']!==$r['id'])self::fail();
                    }elseif($db->get('roles',requireId($b['role']))||$db->get('role_permissions',requireId($b['permission']))||
                       $db->one('SELECT id FROM roles WHERE org_id=? AND role_code=?',[bytes(requireId($b['org'])),$b['role_code']]))self::fail();
                }
            }
        }
        return ['body'=>$b,'credential'=>$credential,'digest'=>$digest,'existing_role'=>isset($stored['roles'][$b['role']??''])];
    }
    public function record(Database $db,BranchRuntimeBootstrap $runtime,array $plan):array{
        $b=$this->body;$id=$runtime->identity();
        $now=time();if($now>$b['redeem_by']||$now>=$b['expires_at'])self::fail();
        $p=['wire_sha256'=>hash('sha256',$this->wire),'credential'=>$plan['credential'],'credential_sha256'=>hash('sha256',$plan['digest']),'accepted_at'=>$now];
        $raw=packJson($p);$receipt=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$id->nodeSecret()))]);
        $cipher=base64_encode(encryptLocal($db->config,packJson(['wire'=>$this->wire,'receipt'=>$receipt])));
        audit($db,'DOMAIN_ACTION',requireId($b['org']),requireId($b['partition']),self::ACTOR,
            ['ciphertext'=>$cipher,'sha256'=>$p['wire_sha256']],['dedupe_key'=>$this->key(),'result_code'=>self::CODE,'entity_id'=>requireId($b['user'])]);
        self::readHistory($db,$id,self::anchorName($b['user'],$b['sequence'])); // exact signed shape before commit; anchor published immediately after
        return ['state'=>match($b['action']){'ENROLL'=>'ENROLLED','RENEW'=>'RENEWED','REVOKE'=>'REVOKED'},'audience'=>$b['audience'],'alias'=>$b['username'],'expires_at'=>$b['expires_at']];
    }
}
