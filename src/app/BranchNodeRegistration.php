<?php
declare(strict_types=1);
require_once __DIR__.'/Enrollment.php';

/**
 * Stages the identity of an independent branch server. A node registration
 * is deliberately NOT an authority grant or a replication implementation.
 */
final class BranchNodeRegistration {
    private static function id(mixed $v):string{
        if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))throw new Fault(422,'Invalid node identity');
        return $v;
    }
    private static function publicKey(mixed $v):string{
        if(!is_string($v)||strlen($v)>64)throw new Fault(422,'Invalid public key');
        $k=base64_decode($v,true);
        if($k===false||strlen($k)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES||base64_encode($k)!==$v)throw new Fault(422,'Invalid public key');
        return $k;
    }
    private static function unique(string $org,string $node):string{return hash('sha256','MRASIM:branch-node:v1:'.$org.':'.$node,true);}
    public static function challenge(string $org,string $branch,string $node,string $public):string{
        return packJson(['v'=>1,'purpose'=>'BRANCH_NODE_REGISTRATION','org'=>self::id($org),'branch'=>self::id($branch),'node'=>self::id($node),'public_key'=>base64_encode(self::publicKey($public))]);
    }
    public static function stage(Context $ctx,array $input):array{
        deploymentOwner($ctx);$db=$ctx->db;
        if(!$db->mysql)throw new Fault(422,'MySQL required');
        $branch=self::id($input['branch']??null);$node=self::id($input['node']??null);$public=$input['public_key']??null;
        $key=self::publicKey($public);$org=hex($ctx->org['id']);
        $unit=$db->get('org_units',requireId($branch));
        if(!$unit||$unit['org_id']!==$ctx->org['id']||$unit['unit_kind']!=='BRANCH'||$unit['state']!=='ACTIVE')throw new Fault(404,'Branch unavailable');
        $proof=$input['proof']??null;
        if(!is_string($proof)||strlen($proof)>128||($sig=base64_decode($proof,true))===false||strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,self::challenge($org,$branch,$node,$public),$key))throw new Fault(403,'Invalid branch key proof');
        $dedupe=self::unique($org,$node);
        $result=['org'=>$org,'branch'=>$branch,'node'=>$node,'public_key'=>$public,'state'=>'STAGED','write_authority'=>false,'replication_enabled'=>false];
        $existing=$db->one("SELECT event_details FROM audit_events WHERE dedupe_key=? AND result_code='BRANCH_NODE_STAGED'",[bytes($dedupe)]);
        if($existing){
            $saved=unpackJson($existing['event_details']);$expected=$result;ksort($saved);ksort($expected);
            if($saved!==$expected)throw new Fault(409,'Node identity already registered differently');
            return $result;
        }
        audit($db,'MIGRATION_EVENT',$ctx->org['id'],$unit['id'],$ctx->actor,$result,['dedupe_key'=>$dedupe,'result_code'=>'BRANCH_NODE_STAGED','entity_id'=>requireId($node)]);
        return $result;
    }
}
