<?php
declare(strict_types=1);
require_once __DIR__.'/BranchIntentCodec.php';

/** Dedicated technical journal; deliberately outside the 21 business tables.
 * Only fixed parameterized writes inside a managed transaction. The caller
 * validates the enrolled node and signed wire before handing a typed record in.
 * DDL is additive outside a transaction; malformed existing tables fail closed. */
final class BranchIntentStore
{
    private const I='mrasim_booking_intents_v1';
    private const R='mrasim_booking_intent_receipts_v1';
    private const H='mrasim_booking_peer_heartbeat_v1';
    private const S=[
      self::I=>['org_id','intent_id','unit_id','node_id','scope_sha256','owner_id','request_digest','wire_sha256','wire','mode','mode_version','state','reason','issued_at','submit_expires_at','review_expires_at','updated_at','booking_id'],
      self::R=>['org_id','intent_id','unit_id','scope_sha256','receipt_sha256','wire','state','issued_at','local_flag','ack_at'],
      self::H=>['org_id','unit_id','node_id','scope_sha256','request_sha256','pull_wire','reply_wire','issued_at','seen_at'],
    ];
    private const PK=[self::I=>['org_id','intent_id'],self::R=>['org_id','intent_id','receipt_sha256'],self::H=>['org_id','unit_id','node_id']];
    private const INDEXES=[self::I=>['intent_owner'=>['org_id','owner_id','updated_at'],'intent_queue'=>['org_id','unit_id','node_id','state','submit_expires_at']],self::R=>['receipt_queue'=>['org_id','unit_id','scope_sha256','local_flag','ack_at','issued_at']],self::H=>[]];
    private const CHECKS=[self::I=>["modein'PENDING_REQUEST','STOP_WHEN_UNVERIFIED'","statein'PENDING','CONTACTING','RECEIVED_UNCONFIRMED','UNDER_REVIEW','REJECTED','EXPIRED'"],self::R=>['local_flagin0,1'],self::H=>[]];
    private static function schemaSql():array{
        return [
          self::I=>"CREATE TABLE IF NOT EXISTS mrasim_booking_intents_v1 (
            org_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            intent_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            unit_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            node_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            scope_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            owner_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
            request_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
            wire_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            wire MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            mode VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            mode_version INT UNSIGNED NOT NULL,
            state VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            reason VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
            issued_at BIGINT UNSIGNED NOT NULL,
            submit_expires_at BIGINT UNSIGNED NOT NULL,
            review_expires_at BIGINT UNSIGNED NULL,
            updated_at BIGINT UNSIGNED NOT NULL,
            booking_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
            PRIMARY KEY(org_id,intent_id),
            KEY intent_queue(org_id,unit_id,node_id,state,submit_expires_at),
            KEY intent_owner(org_id,owner_id,updated_at),
            CHECK(mode IN ('PENDING_REQUEST','STOP_WHEN_UNVERIFIED')),
            CHECK(state IN ('PENDING','CONTACTING','RECEIVED_UNCONFIRMED','UNDER_REVIEW','REJECTED','EXPIRED'))
          ) ENGINE=InnoDB",
          self::R=>"CREATE TABLE IF NOT EXISTS mrasim_booking_intent_receipts_v1 (
            org_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            intent_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            unit_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            scope_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            receipt_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            wire MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            state VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            issued_at BIGINT UNSIGNED NOT NULL,
            local_flag TINYINT UNSIGNED NOT NULL,
            ack_at BIGINT UNSIGNED NULL,
            PRIMARY KEY(org_id,intent_id,receipt_sha256),
            KEY receipt_queue(org_id,unit_id,scope_sha256,local_flag,ack_at,issued_at),
            CHECK(local_flag IN (0,1))
          ) ENGINE=InnoDB",
          self::H=>"CREATE TABLE IF NOT EXISTS mrasim_booking_peer_heartbeat_v1 (
            org_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            unit_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            node_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            scope_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            request_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            pull_wire MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            reply_wire MEDIUMTEXT CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            issued_at BIGINT UNSIGNED NOT NULL,
            seen_at BIGINT UNSIGNED NOT NULL,
            PRIMARY KEY(org_id,unit_id,node_id)
          ) ENGINE=InnoDB"
        ];
    }
    public static function tableNames():array{return array_keys(self::S);}
    /** Read-only exact known technical schema assertion; no DDL. */
    public static function installed(Database $db):bool{return $db->mysql&&self::schemaValid($db);}
    public static function existingShapeValid(Database $db):bool{return $db->mysql&&self::schemaValid($db,true);}
    private static function checkShape(string $clause):string{
        // MySQL adds identifier quotes, character introducers and parentheses
        // when reporting the exact CHECK expression; literal values remain exact.
        // MySQL 8.4 CHECK_CONSTRAINTS reports quoted strings as backslash-escaped delimiters.
        $clause=str_replace("\\'","'",$clause);
        $parts=preg_split("/('[^']*')/",$clause,-1,PREG_SPLIT_DELIM_CAPTURE);
        foreach($parts as &$part)if($part===''||$part[0]!=="'"){
            $part=str_replace(['_ascii','_utf8mb4'],'',strtolower($part));
            $part=preg_replace('/[`\\s()]/','',$part);
        }
        unset($part);return implode('',$parts);
    }
    private static function schemaValid(Database $db,bool $missingAllowed=false):bool{
        foreach(self::S as $table=>$columns){
            $engine=$db->one('SELECT ENGINE e FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?',[$table]);
            if(!$engine){if($missingAllowed)continue;return false;}
            if(strcasecmp((string)$engine['e'],'InnoDB')!==0)return false;
            $rows=$db->all('SELECT COLUMN_NAME n,COLUMN_TYPE t,IS_NULLABLE nullable,CHARACTER_SET_NAME cs,COLLATION_NAME coll,COLUMN_DEFAULT def,EXTRA extra,GENERATION_EXPRESSION gen FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ORDINAL_POSITION',[$table]);
            if(array_column($rows,'n')!==$columns)return false;
            foreach($rows as $r){
                $n=$r['n'];$expected=match(true){
                    in_array($n,['org_id','intent_id','unit_id','node_id','owner_id','booking_id'],true)=>'char(32)',
                    in_array($n,['scope_sha256','request_digest','wire_sha256','receipt_sha256','request_sha256'],true)=>'char(64)',
                    in_array($n,['mode','state','reason'],true)=>'varchar(32)',
                    in_array($n,['wire','pull_wire','reply_wire'],true)=>'mediumtext',
                    $n==='mode_version'=>'int unsigned',$n==='local_flag'=>'tinyint unsigned',
                    default=>'bigint unsigned',
                };
                $nullable=in_array($n,['owner_id','request_digest','reason','review_expires_at','booking_id','ack_at'],true);
                $text=str_starts_with($expected,'char(')||str_starts_with($expected,'varchar(')||$expected==='mediumtext';
                if(strtolower($r['t'])!==$expected||($r['nullable']==='YES')!==$nullable||$r['def']!==null||$r['extra']!==''||($r['gen']??'')!==''||
                   ($text?($r['cs']!=='ascii'||$r['coll']!=='ascii_bin'):($r['cs']!==null||$r['coll']!==null)))return false;
            }
            $indexes=$db->all('SELECT INDEX_NAME name,COLUMN_NAME n,NON_UNIQUE u,COLLATION dir,SUB_PART part,INDEX_TYPE typ,IS_VISIBLE visible,EXPRESSION expr FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? ORDER BY INDEX_NAME,SEQ_IN_INDEX',[$table]);
            $actual=[];foreach($indexes as $r){
                if(($r['u']===null)||(int)$r['u']!==($r['name']==='PRIMARY'?0:1)||$r['dir']!=='A'||$r['part']!==null||$r['typ']!=='BTREE'||$r['visible']!=='YES'||$r['expr']!==null||!is_string($r['n']))return false;
                $actual[$r['name']][]=$r['n'];
            }
            $declared=['PRIMARY'=>self::PK[$table]]+self::INDEXES[$table];ksort($actual);ksort($declared);if($actual!==$declared)return false;
            $constraints=$db->all('SELECT tc.CONSTRAINT_TYPE typ,tc.ENFORCED enforced,cc.CHECK_CLAUSE clause FROM information_schema.TABLE_CONSTRAINTS tc LEFT JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME WHERE tc.TABLE_SCHEMA=DATABASE() AND tc.TABLE_NAME=?',[$table]);
            $checks=[];$primary=0;foreach($constraints as $r){
                if($r['enforced']!=='YES')return false;
                if($r['typ']==='PRIMARY KEY'&&$r['clause']===null)$primary++;
                elseif($r['typ']==='CHECK'&&is_string($r['clause']))$checks[]=self::checkShape($r['clause']);
                else return false;
            }
            $expectedChecks=self::CHECKS[$table];sort($checks);sort($expectedChecks);if($primary!==1||$checks!==$expectedChecks)return false;
            if((int)$db->one('SELECT COUNT(*) n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE=?',[$table])['n']!==0)return false;
        }
        return true;
    }
    public static function ensure(Database $db):void{
        if(!$db->mysql||$db->inManagedTransaction()||$db->pdo->inTransaction())throw new Fault(409,'Technical intent schema requires independent MySQL outside a transaction.');
        if(self::schemaValid($db))return;
        if(!self::existingShapeValid($db))throw new Fault(503,'Existing technical intent schema shape invalid; no changes applied.');
        // Never alter or replace a present table; complete only missing
        // additive tables, then require the whole exact shape. Old stores stay intact.
        foreach(self::schemaSql() as $name=>$sql){
            if(!$db->one('SELECT TABLE_NAME n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?',[$name]))
                $db->pdo->exec($sql);
        }
        if(!self::schemaValid($db))throw new Fault(503,'Technical intent schema unavailable.');
    }
    public function __construct(private readonly Database $db){
        if(!$db->mysql||!self::schemaValid($db))throw new Fault(503,'Verified intent journal unavailable.');
    }
    private function tx():void{
        if(!$this->db->inManagedTransaction()||!$this->db->pdo->inTransaction())throw new Fault(409,'Managed intent transaction required.');
    }
    private function write(string $sql,array $params):int{
        $this->tx();$q=$this->db->pdo->prepare($sql);$q->execute($params);return $q->rowCount();
    }
    private static function id(string $id):string{
        if(!preg_match('/\A[a-f0-9]{32}\z/D',$id))throw new InvalidArgumentException('Invalid technical intent id.');return $id;
    }
    public static function scopeHash(array $s):string{return hash('sha256',packJson(BranchIntentCodec::scope($s)));}
    private static function exactBody(array $v,string $wire,array $s):void{
        foreach(BranchIntentCodec::scope($s) as $k=>$x)if(($v[$k]??null)!==$x)throw new InvalidArgumentException('Technical intent scope mismatch.');
        $max=($v['purpose']??null)==='MRASIM_BRANCH_BOOKING_INTENT_V1'?BranchIntentCodec::MAX_INTENT:BranchIntentCodec::MAX_WIRE;
        if(strlen($wire)>$max)throw new InvalidArgumentException('Technical intent wire too large.');
        $f=unpackJson($wire);
        if(packJson($f)!==$wire||!is_string($f['body']??null)||!is_string($f['sig']??null)||
            ($raw=base64_decode($f['body'],true))===false||packJson($v)!==$raw)
            throw new InvalidArgumentException('Technical intent wire/body differ.');
    }
    public function get(array $s,string $id):?array{
        $s=BranchIntentCodec::scope($s);return $this->db->one('SELECT * FROM mrasim_booking_intents_v1 WHERE org_id=? AND intent_id=? AND unit_id=? AND node_id=? AND scope_sha256=?',
            [$s['org'],self::id($id),$s['partition'],$s['node'],self::scopeHash($s)]);
    }
    private function insert(array $s,array $v,string $wire,?string $owner,?string $requestDigest):array{
        $this->tx();$s=BranchIntentCodec::scope($s);self::exactBody($v,$wire,$s);
        if(($v['purpose']??null)!=='MRASIM_BRANCH_BOOKING_INTENT_V1')throw new InvalidArgumentException('Only typed booking intent may enter journal.');
        $id=self::id($v['id']);$mode=BranchIntentCodec::mode($v['mode']);$sha=hash('sha256',$wire);
        $prior=$this->get($s,$id);
        if($prior!==null){
            if($prior['wire_sha256']!==$sha||$prior['wire']!==$wire||$prior['owner_id']!==$owner||$prior['request_digest']!==$requestDigest)
                throw new Fault(409,'Intent id reused with different payload.');
            return $prior;
        }
        $count=(int)$this->db->one("SELECT COUNT(*) n FROM mrasim_booking_intents_v1 WHERE org_id=? AND unit_id=? AND state IN ('PENDING','CONTACTING','RECEIVED_UNCONFIRMED') AND GREATEST(submit_expires_at,COALESCE(review_expires_at,0))>?",[$s['org'],$s['partition'],time()])['n'];
        if($count>=1000)throw new Fault(429,'Intent review queue full.');
        $initial=$mode===BranchIntentCodec::MODE_STOP?'CONTACTING':'PENDING';
        $n=$this->write('INSERT INTO mrasim_booking_intents_v1(org_id,intent_id,unit_id,node_id,scope_sha256,owner_id,request_digest,wire_sha256,wire,mode,mode_version,state,issued_at,submit_expires_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [$s['org'],$id,$s['partition'],$s['node'],self::scopeHash($s),$owner,$requestDigest,$sha,$wire,$mode,$v['mode_version'],$initial,$v['issued_at'],$v['expires_at'],time()]);
        if($n!==1||!($r=$this->get($s,$id)))throw new Fault(409,'Intent not persisted.');
        return $r;
    }
    public function create(array $s,array $v,string $wire,string $owner,string $requestDigest):array{
        return $this->insert($s,$v,$wire,self::id($owner),BranchIntentCodec::digest($requestDigest));
    }
    public function receive(array $s,array $v,string $wire):array{return $this->insert($s,$v,$wire,null,null);}
    public function effective(array $r,int $now):string{
        $state=$r['state'];
        if(in_array($state,['PENDING','CONTACTING'],true)&&$now>=(int)$r['submit_expires_at'])return 'EXPIRED';
        if($state==='RECEIVED_UNCONFIRMED'&&($r['review_expires_at']===null||$now>=(int)$r['review_expires_at']))return 'EXPIRED';
        return $state;
    }
    public function pending(array $s,int $now,string $mode,int $version):array{
        $s=BranchIntentCodec::scope($s);$mode=BranchIntentCodec::mode($mode);
        $rows=$this->db->all("SELECT wire FROM mrasim_booking_intents_v1 WHERE org_id=? AND unit_id=? AND node_id=? AND scope_sha256=? AND owner_id IS NOT NULL AND mode=? AND mode_version=? AND state IN ('PENDING','CONTACTING') AND submit_expires_at>? ORDER BY issued_at,intent_id LIMIT 1",
            [$s['org'],$s['partition'],$s['node'],self::scopeHash($s),$mode,$version,$now]);
        return array_column($rows,'wire');
    }
    public function appendReceipt(array $s,array $v,string $wire,bool $local):array{
        $this->tx();$s=BranchIntentCodec::scope($s);self::exactBody($v,$wire,$s);
        if(($v['purpose']??null)!=='MRASIM_BRANCH_BOOKING_INTENT_RECEIPT_V1')throw new InvalidArgumentException('Only typed intent receipt allowed.');
        $id=self::id($v['id']);$r=$this->get($s,$id);$receiptSha=hash('sha256',$wire);
        if(!$r||$r['wire_sha256']!==BranchIntentCodec::digest($v['intent_sha256'])||($r['owner_id']===null)!==$local)
            throw new Fault(403,'Receipt does not match this intent owner/scope.');
        $old=$this->db->one('SELECT * FROM mrasim_booking_intent_receipts_v1 WHERE org_id=? AND intent_id=? AND receipt_sha256=?',[$s['org'],$id,$receiptSha]);
        if($old){
            if($old['wire']!==$wire||(bool)$old['local_flag']!==$local)throw new Fault(409,'Receipt digest conflict.');
            return $r;
        }
        $state=$v['state'];$issued=$v['issued_at'];$current=$r['state'];$review=$v['review_expires_at'];$booking=$v['booking_id'];
        if(!is_int($issued)||$issued<(int)$r['issued_at']-5||$issued>time()+60)throw new Fault(409,'Invalid receipt time.');
        if(in_array($current,['CONTACTING','PENDING'],true)){
            if(!in_array($state,['RECEIVED_UNCONFIRMED','REJECTED'],true)||$issued>=(int)$r['submit_expires_at'])
                throw new Fault(409,'Late or illegal initial intent receipt.');
            if($state==='RECEIVED_UNCONFIRMED'&&
                (!is_int($review)||$review<=$issued||($r['mode']===BranchIntentCodec::MODE_PENDING&&$review>(int)$r['submit_expires_at'])))
                throw new Fault(409,'Invalid review deadline.');
        }elseif($current==='RECEIVED_UNCONFIRMED'){
            if(!in_array($state,['UNDER_REVIEW','REJECTED'],true)||$issued>=(int)$r['review_expires_at']||
                ($state==='UNDER_REVIEW'&&(int)$review!==(int)$r['review_expires_at']))
                throw new Fault(409,'Late or illegal review receipt.');
            if($state==='UNDER_REVIEW'&&$local){
                $br=$this->db->get('bookings',requireId((string)$booking));
                if(!$br||hex($br['org_id'])!==$s['org']||hex($br['unit_id'])!==$s['partition']||$br['state']!=='UNDER_REVIEW')
                    throw new Fault(403,'Local staff receipt requires actual authoritative under-review booking.');
            }
        }else throw new Fault(409,'Terminal intent cannot transition.');
        $n=$this->write('INSERT INTO mrasim_booking_intent_receipts_v1(org_id,intent_id,unit_id,scope_sha256,receipt_sha256,wire,state,issued_at,local_flag) VALUES(?,?,?,?,?,?,?,?,?)',
            [$s['org'],$id,$s['partition'],self::scopeHash($s),$receiptSha,$wire,$state,$issued,$local?1:0]);
        if($n!==1)throw new Fault(409,'Receipt not persisted.');
        if($this->write('UPDATE mrasim_booking_intents_v1 SET state=?,reason=?,review_expires_at=?,booking_id=?,updated_at=? WHERE org_id=? AND intent_id=? AND state=? AND wire_sha256=?',
            [$state,$v['reason'],$state==='REJECTED'?$r['review_expires_at']:$review,$booking,time(),$s['org'],$id,$current,$r['wire_sha256']])!==1)
            throw new Fault(409,'Intent changed during receipt commit.');
        return $this->get($s,$id)??throw new Fault(409,'Intent missing after receipt.');
    }
    public function unsentReceipts(array $s):array{
        $s=BranchIntentCodec::scope($s);return array_column($this->db->all("SELECT wire FROM mrasim_booking_intent_receipts_v1 WHERE org_id=? AND unit_id=? AND scope_sha256=? AND local_flag=1 AND ack_at IS NULL ORDER BY issued_at, CASE WHEN state='RECEIVED_UNCONFIRMED' THEN 0 ELSE 1 END,receipt_sha256 LIMIT 4",[$s['org'],$s['partition'],self::scopeHash($s)]),'wire');
    }
    public function ackReceipt(array $s,string $sha,int $now):void{
        $this->tx();$s=BranchIntentCodec::scope($s);$sha=BranchIntentCodec::digest($sha);
        $r=$this->db->one('SELECT receipt_sha256 FROM mrasim_booking_intent_receipts_v1 WHERE org_id=? AND unit_id=? AND scope_sha256=? AND local_flag=1 AND receipt_sha256=?',[$s['org'],$s['partition'],self::scopeHash($s),$sha]);
        if(!$r)throw new Fault(403,'Unknown local receipt acknowledgment.');
        $this->write('UPDATE mrasim_booking_intent_receipts_v1 SET ack_at=? WHERE org_id=? AND unit_id=? AND scope_sha256=? AND local_flag=1 AND receipt_sha256=? AND ack_at IS NULL',[$now,$s['org'],$s['partition'],self::scopeHash($s),$sha]);
    }
    public function receiptAcked(array $s,string $id):bool{
        $s=BranchIntentCodec::scope($s);return $this->db->one("SELECT receipt_sha256 FROM mrasim_booking_intent_receipts_v1 WHERE org_id=? AND intent_id=? AND unit_id=? AND scope_sha256=? AND state='RECEIVED_UNCONFIRMED' AND local_flag=1 AND ack_at IS NOT NULL",[$s['org'],self::id($id),$s['partition'],self::scopeHash($s)])!==null;
    }
    public function countRows(array $s,?string $owner):int{
        $s=BranchIntentCodec::scope($s);$params=[$s['org'],$s['partition'],self::scopeHash($s)];
        $sql='SELECT COUNT(*) n FROM mrasim_booking_intents_v1 WHERE org_id=? AND unit_id=? AND scope_sha256=? AND owner_id '.($owner===null?'IS NULL':'=?');
        if($owner!==null)$params[]=self::id($owner);return (int)$this->db->one($sql,$params)['n'];
    }
    public function rows(array $s,?string $owner):array{
        $s=BranchIntentCodec::scope($s);
        $params=[$s['org'],$s['partition'],self::scopeHash($s)];
        $sql='SELECT * FROM mrasim_booking_intents_v1 WHERE org_id=? AND unit_id=? AND scope_sha256=? AND owner_id '.($owner===null?'IS NULL':'=?');
        if($owner!==null)$params[]=self::id($owner);
        return $this->db->all($sql.' ORDER BY updated_at DESC,intent_id LIMIT 100',$params);
    }
    public function heartbeat(array $s):?array{
        $s=BranchIntentCodec::scope($s);return $this->db->one('SELECT * FROM mrasim_booking_peer_heartbeat_v1 WHERE org_id=? AND unit_id=? AND node_id=? AND scope_sha256=?',
            [$s['org'],$s['partition'],$s['node'],self::scopeHash($s)]);
    }
    public function writeHeartbeat(array $s,string $pull,string $reply,int $issued,int $seen):void{
        $this->tx();$s=BranchIntentCodec::scope($s);$sha=hash('sha256',$pull);
        if(strlen($pull)>BranchIntentCodec::MAX_WIRE||strlen($reply)>BranchIntentCodec::MAX_REPLY||abs($issued-$seen)>60)
            throw new InvalidArgumentException('Invalid heartbeat record.');
        $old=$this->heartbeat($s);
        if($old){
            if($old['request_sha256']===$sha&&$old['pull_wire']===$pull)return; // exact replay never refreshes liveness
            if($issued<=(int)$old['issued_at'])throw new Fault(409,'Old/conflicting heartbeat.');
            $this->write('UPDATE mrasim_booking_peer_heartbeat_v1 SET request_sha256=?,pull_wire=?,reply_wire=?,issued_at=?,seen_at=? WHERE org_id=? AND unit_id=? AND node_id=? AND scope_sha256=?',
                [$sha,$pull,$reply,$issued,$seen,$s['org'],$s['partition'],$s['node'],self::scopeHash($s)]);return;
        }
        $this->write('INSERT INTO mrasim_booking_peer_heartbeat_v1(org_id,unit_id,node_id,scope_sha256,request_sha256,pull_wire,reply_wire,issued_at,seen_at) VALUES(?,?,?,?,?,?,?,?,?)',
            [$s['org'],$s['partition'],$s['node'],self::scopeHash($s),$sha,$pull,$reply,$issued,$seen]);
    }
}
