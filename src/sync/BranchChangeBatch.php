<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';

/**
 * Signed ordered branch-business change envelope, not an application engine.
 * Receiver must separately validate schema, parent ownership, persisted chain,
 * versions, dedupe and transaction atomicity. Private credentials are refused.
 */
final class BranchChangeBatch
{
    public const MAX_WIRE=1048576;
    private const MAX_CHANGES=256;
    private const DIRECT=[
        'suppliers'=>'managing_unit_id','catalog_items'=>'unit_id','bookings'=>'unit_id','calendar_blocks'=>'unit_id',
        'documents'=>'unit_id','work_orders'=>'unit_id','approvals'=>'unit_id','financial_accounts'=>'unit_id',
        'financial_operations'=>'unit_id','attachments'=>'unit_id','complaints'=>'unit_id',
    ];
    private const CHILDREN=['document_lines','work_order_lines','ledger_entries'];
    private static function id(mixed $s):string{
        if(!is_string($s)||!preg_match('/\A[a-f0-9]{32}\z/D',$s))throw new InvalidArgumentException('Invalid change identifier');
        return $s;
    }
    private static function number(mixed $n,int $min=1):int{
        if(!is_int($n)||$n<$min||$n>2147483647)throw new InvalidArgumentException('Invalid change version or sequence');
        return $n;
    }
    private static function fields(array $v,array $expected):void{
        $k=array_keys($v);sort($k);sort($expected);
        if($k!==$expected)throw new InvalidArgumentException('Unknown batch fields');
    }
    private static function decode(string $raw):array{
        try{$v=json_decode($raw,true,32,JSON_THROW_ON_ERROR);}
        catch(JsonException $e){throw new InvalidArgumentException('Invalid batch JSON',0,$e);}
        if(!is_array($v)||packJson($v)!==$raw)throw new InvalidArgumentException('Noncanonical batch');
        return $v;
    }
    private static function base64(mixed $s):string{
        if(!is_string($s)||($v=base64_decode($s,true))===false||base64_encode($v)!==$s)throw new InvalidArgumentException('Invalid envelope encoding');
        return $v;
    }
    private static function digest(mixed $value):bool{
        return is_string($value)&&preg_match('/\A[a-f0-9]{64}\z/D',$value)===1;
    }
    private static function validate(array $body):void{
        self::fields($body,['v','purpose','org','sender','recipient','partition','epoch','seq','batch_id','previous_sha256','changes']);
        if($body['v']!==1||$body['purpose']!=='MRASIM_BRANCH_CHANGE_BATCH')throw new InvalidArgumentException('Wrong change protocol');
        foreach(['org','sender','recipient','partition','batch_id'] as $field)self::id($body[$field]);
        if($body['org']===$body['partition']||$body['sender']===$body['recipient'])throw new InvalidArgumentException('Invalid branch batch endpoints');
        self::number($body['epoch']);$seq=self::number($body['seq']);
        if($seq===1?$body['previous_sha256']!==null:!self::digest($body['previous_sha256']))throw new InvalidArgumentException('Invalid previous packet hash');
        if(!is_array($body['changes'])||!array_is_list($body['changes'])||count($body['changes'])<1||count($body['changes'])>self::MAX_CHANGES)
            throw new InvalidArgumentException('Invalid batch change count');
        $versions=[];
        foreach($body['changes'] as $c){
            if(!is_array($c))throw new InvalidArgumentException('Invalid row change');
            $fields=['table','id','op','before_version','after_version','row'];
            if(($c['table']??null)==='bookings')$fields[]='contact_box';
            if(($c['table']??null)==='attachments')$fields[]='attachment_transfer_id';
            self::fields($c,$fields);
            if(($c['table']??null)==='attachments'&&!self::digest($c['attachment_transfer_id']))throw new InvalidArgumentException('Attachment transfer binding missing');
            if(($c['table']??null)==='bookings'&&$c['contact_box']!==null){
                $box=self::base64($c['contact_box']);
                if(strlen($box)<SODIUM_CRYPTO_BOX_SEALBYTES||strlen($c['contact_box'])>16384)
                    throw new InvalidArgumentException('Invalid protected booking contact envelope');
            }
            $table=$c['table'];$id=self::id($c['id']);
            if(!is_string($table)||(!isset(self::DIRECT[$table])&&!in_array($table,self::CHILDREN,true)))throw new InvalidArgumentException('Table not allowed for branch data replication');
            $before=self::number($c['before_version'],0);$after=self::number($c['after_version']);
            if(!in_array($c['op'],['INSERT','UPDATE','DELETE'],true)||$after!==$before+1||(($c['op']==='INSERT')!==($before===0)))
                throw new InvalidArgumentException('Invalid row version transition');
            if($table==='ledger_entries'&&$c['op']!=='INSERT')throw new InvalidArgumentException('Immutable ledger row');
            $k=$table.':'.$id;
            if(isset($versions[$k])&&$versions[$k]!==$before)throw new InvalidArgumentException('Discontinuous version within batch');
            $versions[$k]=$after;
            if($c['op']==='DELETE'){
                if(!in_array($table,['document_lines','work_order_lines'],true)||$c['row']!==null)throw new InvalidArgumentException('Unpermitted replicated deletion');
                continue;
            }
            $row=$c['row'];
            if(!is_array($row)||($row['id']??null)!==$id||($row['org_id']??null)!==$body['org'])
                throw new InvalidArgumentException('Row identity does not match batch');
            if($table!=='ledger_entries'&&($row['row_version']??null)!==$after)throw new InvalidArgumentException('Row version does not match batch');
            if(isset(self::DIRECT[$table])&&($row[self::DIRECT[$table]]??null)!==$body['partition'])
                throw new InvalidArgumentException('Direct ownership mismatch');
            foreach($row as $field=>$value){
                if(!is_string($field)||preg_match('/\A[a-z][a-z0-9_]*\z/D',$field)!==1||in_array($field,MRASIM_PRIVATE_FIELDS,true))
                    throw new InvalidArgumentException('Protected or invalid row field');
            }
        }
    }
    public static function sign(array $body,string $secret):string{
        if(strlen($secret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new InvalidArgumentException('Invalid signing key');
        self::validate($body);$raw=packJson($body);
        $wire=packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$secret))]);
        if(strlen($wire)>self::MAX_WIRE)throw new InvalidArgumentException('Change envelope exceeds wire limit');
        return $wire;
    }
    public static function verify(string $wire,string $pinnedSender,BranchAuthorityManifest $authority,string $recipient,string $sender):array{
        self::id($recipient);self::id($sender);
        if(strlen($wire)>self::MAX_WIRE||strlen($pinnedSender)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Invalid size or sender key');
        $envelope=self::decode($wire);self::fields($envelope,['body','sig']);
        $body=self::base64($envelope['body']);$sig=self::base64($envelope['sig']);
        if(strlen($sig)!==SODIUM_CRYPTO_SIGN_BYTES||!sodium_crypto_sign_verify_detached($sig,$body,$pinnedSender))throw new InvalidArgumentException('Invalid change signature');
        $v=self::decode($body);self::validate($v);
        if($v['org']!==$authority->organization()||$v['recipient']!==$recipient||$v['sender']!==$sender||
           $authority->partitionForNode($recipient)===null||!$authority->permits($sender,$v['partition'],$v['epoch']))
            throw new InvalidArgumentException('Wrong change authority or recipient');
        return $v;
    }
}
