<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchImportedSeedEvidence.php';

/**
 * Durable, immutable STAGED topology input, not a source of write authority.
 *
 * The manifest authenticates the global partition-to-node mapping. A separate
 * organization- AND node-signed binding authenticates the local transport key,
 * this physical MySQL server/database, the exact manifest wire and predecessor.
 * Only public signed envelopes are stored; neither private key is accepted.
 *
 * This module deliberately has no activation/handover/failover API. It cannot
 * prove another machine is fenced or distinguish a duplicated whole disk
 * containing the same MySQL UUID and private node key.
 */
final class BranchAuthorityState
{
    private const RESULT='BRANCH_AUTHORITY_STAGED_V1';
    private const ACTOR='sync-authority-state:v1';
    private const MAX_BINDING=16384;
    private const MAX_HISTORY=1024;

    private readonly string $rawOrg;
    public function __construct(
        private readonly Database $db,
        private readonly string $org,
        private readonly string $pinnedOrganizationKey,
        private readonly string $expectedNode,
        private readonly string $expectedNodeKey,
        private readonly ?string $expectedSeedSha256=null
    ){
        if(!$db->mysql)throw new InvalidArgumentException('Staged authority requires a physical MySQL database identity');
        $this->rawOrg=hex2bin(self::id($org));
        self::id($expectedNode);
        if($expectedSeedSha256!==null)self::digest($expectedSeedSha256);
        if(strlen($pinnedOrganizationKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||
           strlen($expectedNodeKey)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||
           hash_equals($pinnedOrganizationKey,$expectedNodeKey))
            throw new InvalidArgumentException('Distinct pinned organization and node public signing keys required');
    }

    private static function id(mixed $v):string{
        if(!is_string($v)||preg_match('/\A[a-f0-9]{32}\z/D',$v)!==1)
            throw new InvalidArgumentException('Invalid authority identifier');
        return $v;
    }
    private static function digest(mixed $v):string{
        if(!is_string($v)||preg_match('/\A[a-f0-9]{64}\z/D',$v)!==1)
            throw new InvalidArgumentException('Invalid authority digest');
        return $v;
    }
    private static function positive(mixed $v):int{
        if(!is_int($v)||$v<1||$v>2147483647)throw new InvalidArgumentException('Invalid authority revision or epoch');
        return $v;
    }
    private static function fields(array $value,array $names):void{
        $keys=array_keys($value);sort($keys);sort($names);
        if($keys!==$names)throw new InvalidArgumentException('Unexpected staged authority fields');
    }
    private static function decode(string $raw):array{
        try{$value=json_decode($raw,true,12,JSON_THROW_ON_ERROR);}
        catch(JsonException $e){throw new InvalidArgumentException('Invalid staged authority JSON',0,$e);}
        if(!is_array($value)||packJson($value)!==$raw)throw new InvalidArgumentException('Noncanonical staged authority envelope');
        return $value;
    }
    private static function base64(mixed $raw):string{
        if(!is_string($raw)||$raw===''||($value=base64_decode($raw,true))===false||base64_encode($value)!==$raw)
            throw new InvalidArgumentException('Invalid staged authority encoding');
        return $value;
    }
    private static function sameFlat(mixed $actual,array $expected):bool{
        if(!is_array($actual))return false;
        ksort($actual,SORT_STRING);ksort($expected,SORT_STRING);
        return $actual===$expected;
    }

    private function localIdentity():array{
        // Never trust a caller supplied UUID/schema or a DSN string alone.
        $r=$this->db->one('SELECT @@server_uuid AS server_uuid,DATABASE() AS database_name');
        $uuid=$r['server_uuid']??null;$name=$r['database_name']??null;
        if(!is_string($uuid)||preg_match('/\A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\z/D',$uuid)!==1||
           !is_string($name)||preg_match('/\A[a-zA-Z0-9_]{1,64}\z/D',$name)!==1)
            throw new Fault(409,'A verifiable physical MySQL database identity is required.');
        return ['server_uuid'=>$uuid,'database_name'=>$name];
    }
    private function assertLocalOrganization():void{
        // Database::tx(rawOrg, ...) already holds the existing organization
        // lock. If the root row is absent, there is no valid lock or identity.
        $root=$this->db->get('org_units',$this->rawOrg);
        if($this->expectedSeedSha256!==null)
            BranchImportedSeedEvidence::verify($this->db,$this->org,$this->expectedNode,$this->pinnedOrganizationKey,$this->expectedNodeKey,$this->expectedSeedSha256);
        if(!$root||$root['org_id']!==$this->rawOrg||$root['unit_kind']!=='ORG'||
           !in_array($root['state'],$this->expectedSeedSha256===null?['ACTIVE']:['ACTIVE','RESTRICTED'],true))
            throw new Fault(409,'Local organization root is unavailable.');
        if($this->db->one("SELECT id FROM audit_events WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND result_code='AUTHORITY_RETIRED' LIMIT 1",[bytes($this->rawOrg)]))
            throw new Fault(409,'Retired local authority cannot be staged as a replacement.');
    }
    private function assertLocalPartition(string $partition):void{
        if($this->expectedSeedSha256!==null){
            $seed=BranchImportedSeedEvidence::verify($this->db,$this->org,$this->expectedNode,$this->pinnedOrganizationKey,$this->expectedNodeKey,$this->expectedSeedSha256);
            if($partition!==$seed['branch'])throw new Fault(409,'Imported branch staging cannot claim another partition or center.');
        }
        if($partition===$this->org)return;
        $row=$this->db->get('org_units',requireId($partition));
        if(!$row||$row['org_id']!==$this->rawOrg||$row['unit_kind']!=='BRANCH'||!in_array($row['state'],$this->expectedSeedSha256===null?['ACTIVE']:['ACTIVE','RESTRICTED'],true))
            throw new Fault(409,'Local authority branch is unavailable.');
    }
    private function verifyBinding(string $manifestWire,string $bindingWire,array $dbIdentity):array{
        $manifest=BranchAuthorityManifest::verify($manifestWire,$this->pinnedOrganizationKey,$this->org);
        if(strlen($bindingWire)>self::MAX_BINDING)throw new InvalidArgumentException('Staged authority binding is too large');
        $frame=self::decode($bindingWire);self::fields($frame,['body','issuer_sig','node_sig']);
        $body=self::base64($frame['body']);$issuerSig=self::base64($frame['issuer_sig']);$nodeSig=self::base64($frame['node_sig']);
        if(strlen($issuerSig)!==SODIUM_CRYPTO_SIGN_BYTES||
           !sodium_crypto_sign_verify_detached($issuerSig,$body,$this->pinnedOrganizationKey))
            throw new InvalidArgumentException('Organization binding signature rejected');
        if(strlen($nodeSig)!==SODIUM_CRYPTO_SIGN_BYTES||
           !sodium_crypto_sign_verify_detached($nodeSig,$body,$this->expectedNodeKey))
            throw new InvalidArgumentException('Local node proof of possession rejected');
        $v=self::decode($body);self::fields($v,['v','purpose','org','revision','node','partition','epoch','node_public_key',
            'server_uuid','database_name','manifest_sha256','previous_binding_sha256','state','write_authority','replication_enabled']);
        $revision=self::positive($v['revision']);$epoch=self::positive($v['epoch']);
        $partition=self::id($v['partition']);$node=self::id($v['node']);
        $manifestHash=hash('sha256',$manifestWire);$claimedHash=self::digest($v['manifest_sha256']);
        $previous=$v['previous_binding_sha256']===null?null:self::digest($v['previous_binding_sha256']);
        if($v['v']!==1||$v['purpose']!=='MRASIM_BRANCH_AUTHORITY_STAGE'||self::id($v['org'])!==$this->org||
           $revision!==$manifest->revision()||$node!==$this->expectedNode||
           !hash_equals(self::base64($v['node_public_key']),$this->expectedNodeKey)||
           $partition!==$manifest->partitionForNode($node)||!$manifest->permits($node,$partition,$epoch)||
           !hash_equals($claimedHash,$manifestHash)||
           $v['server_uuid']!==$dbIdentity['server_uuid']||$v['database_name']!==$dbIdentity['database_name']||
           $v['state']!=='STAGED'||$v['write_authority']!==false||$v['replication_enabled']!==false)
            throw new InvalidArgumentException('Staged authority does not bind to the expected topology, node or physical database');
        $this->assertLocalPartition($partition);
        $summary=['state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false,'org'=>$this->org,
            'revision'=>$revision,'node'=>$node,'partition'=>$partition,'epoch'=>$epoch,
            'server_uuid'=>$dbIdentity['server_uuid'],'database_name'=>$dbIdentity['database_name'],
            'organization_key_sha256'=>hash('sha256',$this->pinnedOrganizationKey),'node_key_sha256'=>hash('sha256',$this->expectedNodeKey),
            'manifest_sha256'=>$manifestHash,'binding_sha256'=>hash('sha256',$bindingWire),'previous_binding_sha256'=>$previous];
        return ['manifest'=>$manifest,'summary'=>$summary,'manifest_wire'=>$manifestWire,'binding_wire'=>$bindingWire];
    }

    private function key(int $revision):string{
        // One staged chain per organization in this database; deliberately
        // exclude node ID so a second purported local node cannot create a
        // competing sequence in the same organization store.
        return hash('sha256',packJson(['MRASIM:branch-authority-state:v1',$this->org,$revision]),true);
    }
    private function assertSuccessor(array $candidate,?array $old):void{
        $n=$candidate['summary'];
        if($old===null){
            if($n['revision']!==1||$n['previous_binding_sha256']!==null)
                throw new InvalidArgumentException('Initial staging requires revision 1 without an unverified predecessor');
            return;
        }
        $candidate['manifest']->assertSafeSuccessor($old['manifest']);
        if($n['previous_binding_sha256']!==$old['summary']['binding_sha256'])
            throw new InvalidArgumentException('Staged authority predecessor mismatch');
    }
    private function history(array $dbIdentity):?array{
        $rows=$this->db->all("SELECT org_id,unit_id,entity_id,created_actor,result_code,reason_code,dedupe_key,event_details FROM audit_events
            WHERE org_id=? AND event_kind='MIGRATION_EVENT' AND (created_actor=? OR result_code LIKE 'BRANCH_AUTHORITY_%')
            ORDER BY reason_code ASC,id ASC LIMIT ".(self::MAX_HISTORY+1),[bytes($this->rawOrg),self::ACTOR]);
        if(count($rows)>self::MAX_HISTORY)throw new Fault(409,'Staged authority history exceeds supported verification bound.');
        $previous=null;
        try{
            foreach($rows as $row){
                if($row['org_id']!==$this->rawOrg||$row['created_actor']!==self::ACTOR||$row['result_code']!==self::RESULT)
                    throw new InvalidArgumentException('Unknown authority transition in the staged-only journal');
                $d=unpackJson($row['event_details']);self::fields($d,['summary','manifest_wire','binding_wire']);
                if(!is_string($d['manifest_wire'])||!is_string($d['binding_wire']))
                    throw new InvalidArgumentException('Stored signed authority evidence missing');
                $event=$this->verifyBinding($d['manifest_wire'],$d['binding_wire'],$dbIdentity);
                $s=$event['summary'];
                if(!self::sameFlat($d['summary'],$s)||$row['unit_id']!==requireId($s['partition'])||
                   $row['entity_id']!==requireId($s['node'])||$row['reason_code']!==sprintf('%010d',$s['revision'])||
                   !is_string($row['dedupe_key'])||!hash_equals($this->key($s['revision']),$row['dedupe_key']))
                    throw new InvalidArgumentException('Stored authority state does not match signed evidence');
                $this->assertSuccessor($event,$previous);
                $previous=$event;
            }
        }catch(InvalidArgumentException $e){
            throw new Fault(409,'Stored staged authority history failed signature, identity or monotonic verification.');
        }
        return $previous;
    }

    public function current():?array{
        return $this->db->tx($this->rawOrg,function(){
            $this->assertLocalOrganization();$current=$this->history($this->localIdentity());
            return $current===null?null:$current['summary'];
        });
    }

    public function stage(string $manifestWire,string $bindingWire):array{
        return $this->db->tx($this->rawOrg,function()use($manifestWire,$bindingWire){
            $this->assertLocalOrganization();$identity=$this->localIdentity();
            $candidate=$this->verifyBinding($manifestWire,$bindingWire,$identity);
            $old=$this->history($identity);$s=$candidate['summary'];
            if($old!==null&&$s['revision']===$old['summary']['revision']){
                if($manifestWire!==$old['manifest_wire']||$bindingWire!==$old['binding_wire'])
                    throw new Fault(409,'Conflicting staged authority replay.');
                return $old['summary'];
            }
            $this->assertSuccessor($candidate,$old);
            if($s['revision']>self::MAX_HISTORY)throw new Fault(409,'Staged authority history requires an independently verified checkpoint.');
            audit($this->db,'MIGRATION_EVENT',$this->rawOrg,requireId($s['partition']),self::ACTOR,[
                'summary'=>$s,'manifest_wire'=>$manifestWire,'binding_wire'=>$bindingWire,
            ],['entity_id'=>requireId($s['node']),'result_code'=>self::RESULT,
                'reason_code'=>sprintf('%010d',$s['revision']),'dedupe_key'=>$this->key($s['revision'])]);
            return $s;
        });
    }
}
