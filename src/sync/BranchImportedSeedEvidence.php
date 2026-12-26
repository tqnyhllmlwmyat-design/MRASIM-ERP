<?php
declare(strict_types=1);
require_once __DIR__.'/BranchFreshSeed.php';

/** Read-only exact local import provenance; never confers authority. */
final class BranchImportedSeedEvidence
{
    public static function verify(Database $db,string $org,string $node,string $rootPublic,string $nodePublic,string $seed,bool $restricted=false):array{
        foreach([$org,$node] as $id)if(preg_match('/\A[a-f0-9]{32}\z/D',$id)!==1)throw new InvalidArgumentException('Invalid imported seed identity');
        if(!$db->mysql||strlen($rootPublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||strlen($nodePublic)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||
           hash_equals($rootPublic,$nodePublic)||preg_match('/\A[a-f0-9]{64}\z/D',$seed)!==1)
            throw new InvalidArgumentException('Pinned imported seed evidence required');
        $rows=$db->all("SELECT id,org_id,unit_id,entity_id,event_kind,created_actor,result_code,dedupe_key,event_details FROM audit_events
                       WHERE result_code LIKE 'BRANCH_FRESH_SEED_IMPORTED%' LIMIT 2");
        if(count($rows)!==1)throw new InvalidArgumentException('Exactly one imported seed marker required');
        $r=$rows[0];$d=unpackJson($r['event_details']);$branch=$d['branch']??null;
        if(!is_string($branch)||preg_match('/\A[a-f0-9]{32}\z/D',$branch)!==1||$branch===$org||$node===$org||$branch===$node)
            throw new InvalidArgumentException('Imported branch identity rejected');
        $expected=['v'=>1,'org'=>$org,'branch'=>$branch,'node'=>$node,'seed_sha256'=>$seed,
                   'root_key_sha256'=>hash('sha256',$rootPublic),'node_key_sha256'=>hash('sha256',$nodePublic),
                   'store_sha256'=>BranchFreshSeed::storeDigest($db),'state'=>'IMPORTED_RESTRICTED'];
        $actual=$d;ksort($actual,SORT_STRING);$sorted=$expected;ksort($sorted,SORT_STRING);
        if($actual!==$sorted||$r['org_id']!==requireId($org)||$r['unit_id']!==requireId($branch)||$r['entity_id']!==requireId($node)||
           $r['event_kind']!=='MIGRATION_EVENT'||$r['created_actor']!=='system:fresh-seed'||$r['result_code']!=='BRANCH_FRESH_SEED_IMPORTED_V1'||
           !is_string($r['dedupe_key'])||!hash_equals(hash('sha256',packJson(['MRASIM:branch-fresh-seed-import:v1',$org,$branch,$node]),true),$r['dedupe_key']))
            throw new InvalidArgumentException('Local imported seed marker does not match pinned physical context');
        $root=$db->get('org_units',requireId($org));$unit=$db->get('org_units',requireId($branch));
        $valid=$restricted?['RESTRICTED']:['RESTRICTED','ACTIVE'];
        if(!$root||!$unit||$root['org_id']!==requireId($org)||$root['unit_kind']!=='ORG'||$root['parent_id']!==null||
           $unit['org_id']!==requireId($org)||$unit['parent_id']!==requireId($org)||$unit['unit_kind']!=='BRANCH'||
           !in_array($root['state'],$valid,true)||!in_array($unit['state'],$valid,true)||
           $db->one('SELECT id FROM org_units WHERE id NOT IN (?,?) LIMIT 1',[bytes(requireId($org)),bytes(requireId($branch))]))
            throw new InvalidArgumentException('Imported physical branch topology no longer matches');
        $expected['marker_sha256']=hash('sha256',packJson([hex($r['id']),hex($r['dedupe_key']),$sorted]));
        return $expected;
    }
}
