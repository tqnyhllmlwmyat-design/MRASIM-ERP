<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';
require_once __DIR__.'/BranchInitialInstallMarker.php';

/**
 * INTERNAL fresh-only branch metadata seed. Not a migration, trust enrollment,
 * credential provisioning, activation, or write-authority decision.
 * Requires maintenance connections, quiesced source topology and isolated blank
 * recipient database. No web handler or setup wizard calls this pilot.
 */
final class BranchFreshSeed
{
    private const PURPOSE='MRASIM_BRANCH_FRESH_SEED';
    private const MAX_WIRE=524288;
    private const MAX_PLAIN=196608;
    private const TTL=900;
    private const MAX_ROWS=128;
    private const MAX_PERMISSIONS=512;
    private const BUSINESS=['suppliers','catalog_items','bookings','calendar_blocks','documents','document_lines','work_orders','work_order_lines','approvals','financial_accounts','financial_operations','ledger_entries','attachments','notifications'];
    // Explicit projection, never SELECT * or serialized source rows; JSON, contacts,
    // historical actors, auth epoch, private reasons, secrets and policies excluded.
    private const FIELDS=[
        'org_units'=>['id','org_id','parent_id','unit_kind','unit_code','display_name','legal_name','timezone_name','default_currency','hold_minutes'],
        'users'=>['id','display_name','locale'],
        'roles'=>['id','org_id','role_code','label','audience','scope_allowed','unit_kind_allowed','seat_limit','is_protected'],
        'role_permissions'=>['id','org_id','role_id','permission_code','state'],
        'role_grants'=>['id','org_id','unit_id','user_id','role_id','audience','scope_mode','seat_no','valid_from','valid_to'],
    ];
    private const ID_FIELDS=['id','org_id','parent_id','unit_id','user_id','role_id'];
    private const INT_FIELDS=['hold_minutes','seat_limit','seat_no','is_protected'];
    private const TABLES=['org_units','users','roles','role_permissions','role_grants'];
    private static function fail(string $message):never{throw new InvalidArgumentException($message);}
    private static function fields(array $v,array $expected):void{
        $actual=array_keys($v);sort($actual);sort($expected);
        if($actual!==$expected)self::fail('Unexpected fresh seed fields.');
    }
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))self::fail('Invalid seed identifier.');
        return $v;
    }
    private static function digest(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{64}\z/D',$v))self::fail('Invalid seed digest.');
        return $v;
    }
    private static function decode(string $s):array{
        try{$v=json_decode($s,true,12,JSON_THROW_ON_ERROR);}catch(JsonException){self::fail('Invalid seed JSON.');}
        if(!is_array($v)||packJson($v)!==$s)self::fail('Noncanonical seed JSON.');
        return $v;
    }
    private static function b64(mixed $v,int $max):string{
        if(!is_string($v)||strlen($v)>$max*2||($d=base64_decode($v,true))===false||$d===''||strlen($d)>$max||base64_encode($d)!==$v)
            self::fail('Invalid seed encoding.');
        return $d;
    }
    private static function context(string $org,string $branch,string $node):array{
        $ids=['org'=>self::id($org),'branch'=>self::id($branch),'recipient_node'=>self::id($node)];
        if($org===$branch||$org===$node||$branch===$node)self::fail('Seed identities must be distinct.');
        return $ids;
    }
    private static function text(mixed $v,int $limit,bool $ascii=false,bool $nullable=false):?string{
        if($nullable&&$v===null)return null;
        if(!is_string($v)||$v===''||!preg_match('//u',$v)||strlen($v)>$limit*4||preg_match('/[\x00-\x1f\x7f]/',$v))self::fail('Invalid seed text.');
        if($ascii){if(strlen($v)>$limit||!preg_match('/\A[\x20-\x7e]+\z/D',$v))self::fail('Invalid seed ASCII.');}
        elseif(preg_match_all('/./us',$v)>$limit)self::fail('Seed label too long.');
        return $v;
    }
    private static function small(mixed $v,bool $nullable=true):?int{
        if($nullable&&$v===null)return null;
        if(!is_int($v)||$v<1||$v>65535)self::fail('Invalid seed number.');
        return $v;
    }
    private static function datetime(mixed $v,bool $nullable=false):?string{
        if($nullable&&$v===null)return null;
        if(!is_string($v)||!preg_match('/\A[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}\z/D',$v))self::fail('Invalid seed time.');
        $d=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s.u',$v,new DateTimeZone('UTC'));
        if(!$d||$d->format('Y-m-d H:i:s.u')!==$v)self::fail('Invalid seed time.');
        return $v;
    }
    private static function schema(Database $db):void{
        if(!$db->mysql||$db->inManagedTransaction()||$db->pdo->inTransaction())self::fail('Fresh seed requires independent MySQL maintenance connection.');
        $session=$db->one('SELECT VERSION() AS version, @@SESSION.foreign_key_checks AS fk, @@SESSION.unique_checks AS uq, @@SESSION.sql_mode AS sql_mode');
        $v=$session['version']??'';
        if((int)($session['fk']??0)!==1||(int)($session['uq']??0)!==1||!preg_match('/(?:^|,)STRICT_(?:TRANS_TABLES|ALL_TABLES)(?:,|$)/',(string)($session['sql_mode']??'')))
            self::fail('Fresh seed requires enabled relational integrity and strict SQL mode.');
        if(!is_string($v)||!preg_match('/\A8\.4\./',$v))self::fail('Fresh seed requires MySQL 8.4.');
        $rows=$db->all('SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.tables WHERE table_schema=DATABASE()');
        $actual=array_column($rows,'name');$expected=array_keys(MRASIM_ENTITIES);sort($actual);sort($expected);
        if($actual!==$expected)self::fail('Expected exact installed 21-table schema.');
        foreach($rows as $r)if($r['engine']!=='InnoDB')self::fail('Fresh seed requires transactional tables.');
    }
    private static function readRows(Database $db,string $table,string $where,array $params,int $limit):array{
        if(!isset(self::FIELDS[$table])||$limit<1||$limit>self::MAX_PERMISSIONS)self::fail('Unsupported seed projection.');
        $fields=implode(',',array_map(fn($v)=>"`$v`",self::FIELDS[$table]));
        $rows=$db->all("SELECT $fields FROM `$table` WHERE $where ORDER BY id LIMIT ".($limit+1),$params);
        if(count($rows)>$limit)self::fail('Seed row limit exceeded.');
        foreach($rows as &$row)foreach($row as $k=>&$v){
            if($v===null)continue;
            if(in_array($k,self::ID_FIELDS,true))$v=hex($v);
            elseif(in_array($k,self::INT_FIELDS,true))$v=(int)$v;
        }unset($row,$v);
        return $rows;
    }
    private static function validateRows(array $rows,array $ctx):void{
        self::fields($rows,self::TABLES);
        $maps=[];
        foreach(self::TABLES as $table){
            $list=$rows[$table];$limit=$table==='role_permissions'?self::MAX_PERMISSIONS:self::MAX_ROWS;
            if(!is_array($list)||!array_is_list($list)||count($list)>$limit)self::fail('Invalid seed row list.');
            $maps[$table]=[];
            foreach($list as $r){
                if(!is_array($r))self::fail('Invalid seed row.');
                self::fields($r,self::FIELDS[$table]);$id=self::id($r['id']);
                if(isset($maps[$table][$id]))self::fail('Duplicate seed identity.');
                foreach(self::ID_FIELDS as $f)if(array_key_exists($f,$r)&&($r[$f]!==null||$f!=='parent_id'))self::id($r[$f]);
                if(isset($r['org_id'])&&$r['org_id']!==$ctx['org'])self::fail('Out-of-scope seed row.');
                $maps[$table][$id]=$r;
                switch($table){
                    case 'org_units':
                        self::text($r['unit_code'],32,true);self::text($r['display_name'],180);self::text($r['legal_name'],200,false,true);
                        self::text($r['timezone_name'],64,true,true);self::text($r['default_currency'],12,true,true);self::small($r['hold_minutes']);
                        if($r['timezone_name']!==null&&!in_array($r['timezone_name'],DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC),true))self::fail('Unknown time zone.');
                        if($r['default_currency']!==null&&!preg_match('/\A[A-Z0-9_-]{1,12}\z/D',$r['default_currency']))self::fail('Invalid seed currency.');
                        break;
                    case 'users':
                        self::text($r['display_name'],160);self::text($r['locale'],12,true);
                        break;
                    case 'roles':
                        self::text($r['role_code'],48,true);self::text($r['label'],120);self::small($r['seat_limit']);
                        if($r['audience']!=='STAFF'||$r['scope_allowed']!=='UNIT_ONLY'||$r['unit_kind_allowed']!=='BRANCH'||!in_array($r['is_protected'],[0,1],true))
                            self::fail('Only branch-only STAFF roles permitted.');
                        break;
                    case 'role_permissions':
                        if(!in_array($r['permission_code'],MRASIM_PERMISSIONS,true)||!in_array($r['state'],['ENABLED','REVOKED'],true))self::fail('Unknown permission metadata.');
                        break;
                    case 'role_grants':
                        if($r['unit_id']!==$ctx['branch']||$r['audience']!=='STAFF'||$r['scope_mode']!=='UNIT')self::fail('Only selected branch-local STAFF grants permitted.');
                        self::small($r['seat_no']);self::datetime($r['valid_from']);self::datetime($r['valid_to'],true);
                        if($r['valid_to']!==null&&$r['valid_to']<=$r['valid_from'])self::fail('Invalid seed grant duration.');
                        break;
                }
            }
        }
        $org=$maps['org_units'][$ctx['org']]??null;$branch=$maps['org_units'][$ctx['branch']]??null;
        if(count($maps['org_units'])!==2||$rows['org_units'][0]['id']!==$ctx['org']||!$org||!$branch||$org['unit_kind']!=='ORG'||$org['parent_id']!==null||$org['timezone_name']===null||$org['default_currency']===null||$org['hold_minutes']===null||$branch['unit_kind']!=='BRANCH'||$branch['parent_id']!==$ctx['org'])
            self::fail('Only exact root and direct branch hierarchy permitted.');
        $usedRoles=[];$usedUsers=[];
        foreach($maps['role_grants'] as $r){
            if(!isset($maps['users'][$r['user_id']],$maps['roles'][$r['role_id']]))self::fail('Unbound seed grant.');
            $usedUsers[$r['user_id']]=true;$usedRoles[$r['role_id']]=true;
        }
        if(count($usedUsers)!==count($maps['users'])||count($usedRoles)!==count($maps['roles']))self::fail('Unscoped seed role or user.');
        foreach($maps['role_permissions'] as $r)if(!isset($usedRoles[$r['role_id']]))self::fail('Unscoped seed permission.');
    }
    /** Public-safe commitments bind central staff selections to the exact sealed seed. */
    public static function credentialGrantBinding(array $r):string{
        foreach(['id','user_id','role_id','unit_id'] as $k)self::id($r[$k]??null);
        self::datetime($r['valid_from']??null);self::datetime($r['valid_to']??null,true);
        $seat=$r['seat_no']??null;if($seat!==null)self::small($seat);
        return hash('sha256',packJson(['MRASIM:branch-seed-grant-binding:v1',$r['id'],$r['user_id'],$r['role_id'],$r['unit_id'],$r['valid_from'],$r['valid_to']??null,$seat]));
    }
    public static function credentialRoleBinding(string $role,array $rows):string{
        self::id($role);$pairs=[];
        foreach($rows as $r){
            $p=$r['permission_code']??null;$state=$r['state']??null;
            if(!in_array($p,MRASIM_PERMISSIONS,true)||!in_array($state,['ENABLED','REVOKED'],true)||isset($pairs[$p]))self::fail('Invalid role permission commitment.');
            $pairs[$p]=[$p,$state];
        }
        ksort($pairs,SORT_STRING);
        return hash('sha256',packJson(['MRASIM:branch-seed-role-permissions:v1',$role,array_values($pairs)]));
    }
    private static function credentialSelection(array $rows):array{
        $grants=[];$roles=[];
        foreach($rows['role_grants'] as $r)$grants[]=self::credentialGrantBinding($r);
        foreach($rows['roles'] as $r)$roles[]=self::credentialRoleBinding($r['id'],array_values(array_filter($rows['role_permissions'],fn($p)=>$p['role_id']===$r['id'])));
        sort($grants,SORT_STRING);sort($roles,SORT_STRING);
        return ['grant_bindings'=>$grants,'role_bindings'=>$roles];
    }
    public static function export(Database $db,string $org,string $branch,string $recipientNode,string $recipientPublic,string $rootSecret,int $expiresAt,?array &$credentialSelection=null):string{
        $ctx=self::context($org,$branch,$recipientNode);$issued=time();
        if($expiresAt<=$issued||$expiresAt>$issued+self::TTL||strlen($recipientPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($rootSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)self::fail('Invalid seed keys or expiry.');
        self::schema($db);
        // Serializable range reads prevent a concurrent business row or grant
        // from appearing between the freshness check and selected projection.
        $db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $rows=$db->tx(hex2bin($org),function()use($db,$ctx){
            $orgBytes=bytes(hex2bin($ctx['org']));$branchBytes=bytes(hex2bin($ctx['branch']));
            foreach(self::BUSINESS as $table)if($db->one("SELECT id FROM `$table` WHERE org_id=? LIMIT 1",[$orgBytes])!==null)
                self::fail('Existing organization business records require migration.');
            $initial=BranchInitialInstallMarker::verifiedId($db,hex2bin($ctx['org']));
            $initialFilter=$initial===null?'':' AND id<>?';
            $historyArgs=[$orgBytes];if($initial!==null)$historyArgs[]=bytes($initial);
            if($db->one("SELECT id FROM audit_events WHERE org_id=? AND (entity_code IN ('T07','T08','T09','T10','T11','T12','T13','T14','T15','T16','T17','T18','T19','T20') OR event_kind='COMMAND_INTAKE' OR (event_kind='MIGRATION_EVENT' AND COALESCE(result_code,'')<>'BRANCH_NODE_STAGED'".$initialFilter.") OR (event_kind='COMMAND_RESULT' AND (COALESCE(result_code,'')<>'SUCCESS' OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(event_details,'$.action')),'') NOT IN ('org.update','settings.setup','branch.save','branch.move','role.save','grant.save','grant.revoke','user.state','settings.branchNode')))) LIMIT 1",$historyArgs)!==null)
                self::fail('Historical business or sync records require migration.');
            if($db->one('SELECT id FROM org_units WHERE org_id=? AND parent_id=? LIMIT 1',[$orgBytes,$branchBytes])!==null)self::fail('Nested branch seed requires migration.');
            // A direct non-delegated STAFF grant is the only supported seed membership.
            if($db->one("SELECT id FROM role_grants WHERE org_id=? AND unit_id=? AND state IN ('ACTIVE','PENDING') AND (audience<>'STAFF' OR scope_mode<>'UNIT' OR supplier_id IS NOT NULL OR parent_grant_id IS NOT NULL) LIMIT 1",[$orgBytes,$branchBytes])!==null)
                self::fail('Delegated, supplier or subtree grant requires separate review.');
            $out=[];
            $out['org_units']=array_merge(self::readRows($db,'org_units','id=? AND org_id=?',[$orgBytes,$orgBytes],1),self::readRows($db,'org_units','id=? AND org_id=?',[$branchBytes,$orgBytes],1));
            $out['role_grants']=self::readRows($db,'role_grants',"org_id=? AND unit_id=? AND state IN ('ACTIVE','PENDING')",[$orgBytes,$branchBytes],self::MAX_ROWS);
            $out['users']=[];$out['roles']=[];$out['role_permissions']=[];$users=[];$roles=[];
            foreach($out['role_grants'] as $r){$users[$r['user_id']]=true;$roles[$r['role_id']]=true;}
            foreach(array_keys($users) as $id)$out['users']=array_merge($out['users'],self::readRows($db,'users','id=?',[bytes(hex2bin($id))],1));
            foreach(array_keys($roles) as $id){
                $idBytes=bytes(hex2bin($id));
                $out['roles']=array_merge($out['roles'],self::readRows($db,'roles','id=? AND org_id=?',[$idBytes,$orgBytes],1));
                $out['role_permissions']=array_merge($out['role_permissions'],self::readRows($db,'role_permissions','role_id=? AND org_id=?',[$idBytes,$orgBytes],self::MAX_PERMISSIONS));
                if(count($out['role_permissions'])>self::MAX_PERMISSIONS)self::fail('Permission limit exceeded.');
            }
            self::validateRows($out,$ctx);return $out;
        });
        $plain=null;
        try{
            $meta=['v'=>1,'purpose'=>self::PURPOSE,'context'=>$ctx,'recipient_key_sha256'=>hash('sha256',$recipientPublic),'issued_at'=>$issued,'expires_at'=>$expiresAt];
            $plain=packJson(['meta'=>$meta,'rows'=>$rows]);
            if(strlen($plain)>self::MAX_PLAIN)self::fail('Seed too large.');
            $cipher=sodium_crypto_box_seal($plain,sodium_crypto_sign_ed25519_pk_to_curve25519($recipientPublic));
            $signed=packJson(['meta'=>$meta,'cipher_sha256'=>hash('sha256',$cipher),'cipher'=>base64_encode($cipher)]);
            $wire=packJson(['body'=>base64_encode($signed),'sig'=>base64_encode(sodium_crypto_sign_detached($signed,$rootSecret))]);
            if(strlen($wire)>self::MAX_WIRE)self::fail('Seed too large.');
            $credentialSelection=self::credentialSelection($rows);
            return $wire;
        }finally{if(is_string($plain))sodium_memzero($plain);}
    }
    private static function verified(string $wire,string $expectedDigest,string $org,string $branch,string $recipientNode,string $recipientSecret,string $rootPublic):array{
        $ctx=self::context($org,$branch,$recipientNode);
        if(strlen($wire)>self::MAX_WIRE||!hash_equals(self::digest($expectedDigest),hash('sha256',$wire))||strlen($recipientSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES||strlen($rootPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)
            self::fail('Seed digest, size or key rejected.');
        $frame=self::decode($wire);self::fields($frame,['body','sig']);
        $signed=self::b64($frame['body'],self::MAX_WIRE);$sig=self::b64($frame['sig'],SODIUM_CRYPTO_SIGN_BYTES);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$signed,$rootPublic))self::fail('Seed root signature rejected.');
        $body=self::decode($signed);self::fields($body,['meta','cipher_sha256','cipher']);
        $meta=$body['meta'];if(!is_array($meta))self::fail('Invalid seed metadata.');
        self::fields($meta,['v','purpose','context','recipient_key_sha256','issued_at','expires_at']);
        $recipientPublic=sodium_crypto_sign_publickey_from_secretkey($recipientSecret);$now=time();
        if($meta['v']!==1||$meta['purpose']!==self::PURPOSE||$meta['context']!==$ctx||!hash_equals(self::digest($meta['recipient_key_sha256']),hash('sha256',$recipientPublic))||!is_int($meta['issued_at'])||!is_int($meta['expires_at'])||$meta['issued_at']>$now||$meta['expires_at']<=$now||$meta['expires_at']<=$meta['issued_at']||$meta['expires_at']-$meta['issued_at']>self::TTL)
            self::fail('Seed context or expiry rejected.');
        $cipher=self::b64($body['cipher'],self::MAX_PLAIN+SODIUM_CRYPTO_BOX_SEALBYTES);
        if(!hash_equals(self::digest($body['cipher_sha256']),hash('sha256',$cipher)))self::fail('Seed ciphertext digest rejected.');
        $sk=null;$pair=null;$plain=null;
        try{
            $sk=sodium_crypto_sign_ed25519_sk_to_curve25519($recipientSecret);
            $pair=sodium_crypto_box_keypair_from_secretkey_and_publickey($sk,sodium_crypto_sign_ed25519_pk_to_curve25519($recipientPublic));
            $plain=sodium_crypto_box_seal_open($cipher,$pair);
            if(!is_string($plain)||strlen($plain)>self::MAX_PLAIN)self::fail('Seed recipient seal rejected.');
            $v=self::decode($plain);self::fields($v,['meta','rows']);
            if($v['meta']!==$meta||!is_array($v['rows']))self::fail('Seed sealed context rejected.');
            $rows=$v['rows'];self::validateRows($rows,$ctx);
        }finally{foreach(['sk','pair','plain'] as $k)if(is_string($$k))sodium_memzero($$k);}
        return ['rows'=>$rows,'meta'=>$meta];
    }
    /** Pure preflight for a future native setup flow. Never returns seed rows, private material or creates any database. */
    public static function preflight(string $wire,string $expectedDigest,string $org,string $branch,string $recipientNode,string $recipientSecret,string $rootPublic):array{
        $v=self::verified($wire,$expectedDigest,$org,$branch,$recipientNode,$recipientSecret,$rootPublic);
        $counts=[];foreach(self::TABLES as $table)$counts[$table]=count($v['rows'][$table]);
        return self::context($org,$branch,$recipientNode)+['expires_at'=>$v['meta']['expires_at'],'sha256'=>$expectedDigest,'counts'=>$counts];
    }
    /** Bind provenance to the actual local MySQL store; never disclose its identity. */
    public static function storeDigest(Database $db):string{
        if(!$db->mysql)self::fail('Seed provenance requires MySQL.');
        $r=$db->one('SELECT @@server_uuid AS u,DATABASE() AS n');
        $u=$r['u']??null;$n=$r['n']??null;
        if(!is_string($u)||!preg_match('/\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\z/D',$u)||!is_string($n)||!preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',$n))self::fail('Seed store identity unavailable.');
        return hash('sha256',packJson([$u,$n]));
    }
    public static function import(Database $db,string $wire,string $expectedDigest,string $org,string $branch,string $recipientNode,string $recipientSecret,string $rootPublic):void{
        // Preflight cannot authorize a later import: repeat all verification.
        $v=self::verified($wire,$expectedDigest,$org,$branch,$recipientNode,$recipientSecret,$rootPublic);
        $rows=$v['rows'];$meta=$v['meta'];
        self::schema($db);$db->execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
        $db->tx(null,function()use($db,$rows,$meta,$expectedDigest,$rootPublic){
            if($meta['expires_at']<=time())self::fail('Seed expired before commit.');
            // Lock every empty primary index range before any mutation. InnoDB
            // concurrent insertion either waits or deadlocks; no overwrite.
            foreach(array_keys(MRASIM_ENTITIES) as $table)if($db->one("SELECT id FROM `$table` ORDER BY id LIMIT 1 FOR UPDATE")!==null)
                self::fail('Target database is not empty.');
            foreach(self::TABLES as $table)foreach($rows[$table] as $row){
                foreach(self::ID_FIELDS as $f)if(isset($row[$f]))$row[$f]=hex2bin($row[$f]);
                // Deliberately disabled metadata, independent local credentials
                // and explicit authority provisioning remain separate gates.
                $row+=match($table){
                    'org_units'=>['state'=>'RESTRICTED','public_listing'=>0],
                    'users'=>['state'=>'SUSPENDED','auth_epoch'=>1],
                    'roles'=>['state'=>'DISABLED'],
                    'role_grants'=>['state'=>'PENDING'],
                    default=>[],
                };
                // The signed seed intentionally contains no global policy.
                // An unverified independent root must not inherit the legacy
                // standalone default of enabling the supplier portal.
                if($table==='org_units'&&$row['unit_kind']==='ORG')
                    $row['booking_policy']=['modules'=>['customers'=>false,'suppliers'=>false]];
                $db->insert($table,$row,'system:fresh-seed');
            }
            if($meta['expires_at']<=time())self::fail('Seed expired before commit.');
            $c=$meta['context'];
            $evidence=['v'=>1,'org'=>$c['org'],'branch'=>$c['branch'],'node'=>$c['recipient_node'],
                'seed_sha256'=>$expectedDigest,'root_key_sha256'=>hash('sha256',$rootPublic),
                'node_key_sha256'=>$meta['recipient_key_sha256'],'store_sha256'=>self::storeDigest($db),
                'state'=>'IMPORTED_RESTRICTED'];
            audit($db,'MIGRATION_EVENT',requireId($c['org']),requireId($c['branch']),'system:fresh-seed',$evidence,
                ['entity_id'=>requireId($c['recipient_node']),'result_code'=>'BRANCH_FRESH_SEED_IMPORTED_V1',
                'dedupe_key'=>hash('sha256',packJson(['MRASIM:branch-fresh-seed-import:v1',$c['org'],$c['branch'],$c['recipient_node']]),true)]);
            if($meta['expires_at']<=time())self::fail('Seed expired before commit.');
        });
    }
}
