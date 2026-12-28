<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';

/**
 * Classifies row ownership; no write or replication is authorized by this
 * class alone. The eventual transactional guard must validate the signed
 * authority, authenticated actor, business permissions and both row versions.
 */
final class BranchOwnership
{
    private readonly Closure $lookup;
    private const CENTRAL=['org_units','users','roles','role_permissions','role_grants'];
    private const DIRECT=[
        'suppliers'=>'managing_unit_id','catalog_items'=>'unit_id','bookings'=>'unit_id','calendar_blocks'=>'unit_id',
        'documents'=>'unit_id','work_orders'=>'unit_id','approvals'=>'unit_id','financial_accounts'=>'unit_id',
        'financial_operations'=>'unit_id','attachments'=>'unit_id','notifications'=>'unit_id','complaints'=>'unit_id',
    ];
    private const PARENTS=[
        'document_lines'=>['document_id','documents'],
        'work_order_lines'=>['work_order_id','work_orders'],
        'ledger_entries'=>['operation_id','financial_operations'],
    ];
    // A reference that can couple writes/ownership must agree with this
    // partition. Root shared references are not permitted for such effects.
    private const COUPLED=[
        'catalog_items'=>['parent_id'=>'catalog_items'],'complaints'=>['booking_id'=>'bookings'],
        'calendar_blocks'=>['resource_id'=>'catalog_items','booking_id'=>'bookings'],
        'documents'=>['booking_id'=>'bookings','previous_doc_id'=>'documents','related_doc_id'=>'documents','operation_id'=>'financial_operations','statement_account_id'=>'financial_accounts'],
        'document_lines'=>['source_line_id'=>'document_lines','item_id'=>'catalog_items'],
        'work_orders'=>['booking_id'=>'bookings','supplier_id'=>'suppliers','supersedes_order_id'=>'work_orders'],
        'work_order_lines'=>['source_document_line_id'=>'document_lines'],
        'approvals'=>['target_unit_id'=>'org_units','target_grant_id'=>'role_grants','target_supplier_id'=>'suppliers','target_booking_id'=>'bookings','target_document_id'=>'documents','target_line_id'=>'work_order_lines','target_operation_id'=>'financial_operations'],
        'financial_accounts'=>['connection_id'=>'financial_accounts'],
        'financial_operations'=>['booking_id'=>'bookings','invoice_id'=>'documents','supplier_id'=>'suppliers','work_line_id'=>'work_order_lines','advance_order_id'=>'work_orders','evidence_approval_id'=>'approvals','source_op_id'=>'financial_operations','advance_source_id'=>'financial_operations','channel_account_id'=>'financial_accounts','fund_account_id'=>'financial_accounts','counter_fund_account_id'=>'financial_accounts'],
        'ledger_entries'=>['account_id'=>'financial_accounts'],
        'attachments'=>['target_item_id'=>'catalog_items','target_booking_id'=>'bookings','target_document_id'=>'documents','target_work_order_id'=>'work_orders','target_work_line_id'=>'work_order_lines','target_approval_id'=>'approvals','target_operation_id'=>'financial_operations','supersedes_file_id'=>'attachments'],
    ];

    public function __construct(private readonly string $org,callable $lookup){
        self::rawId($org);$this->lookup=Closure::fromCallable($lookup);
    }

    public function organization():string{return $this->org;}

    private static function rawId(mixed $value):string{
        if(!is_string($value)||strlen($value)!==16)throw new InvalidArgumentException('Invalid database identity for branch ownership');
        return $value;
    }

    private function row(string $table,mixed $id):array{
        $id=self::rawId($id);$r=($this->lookup)($table,$id);
        if(!is_array($r)||($r['id']??null)!==$id)throw new InvalidArgumentException('Missing ownership parent: '.$table);
        return $r;
    }

    private function sameOrg(array $row,bool $required=true):void{
        if(($row['org_id']??null)!==$this->org && ($required||($row['org_id']??null)!==null))
            throw new InvalidArgumentException('Cross-organization ownership rejected');
    }

    private function unit(mixed $id):string{
        $u=$this->row('org_units',$id);$this->sameOrg($u);
        if(($u['state']??null)!=='ACTIVE')throw new InvalidArgumentException('Authority unit unavailable');
        if($id===$this->org&&($u['unit_kind']??null)==='ORG')return 'CENTRAL';
        if($id!==$this->org&&($u['unit_kind']??null)==='BRANCH')return hex($id);
        throw new InvalidArgumentException('Invalid authority unit');
    }

    private function owner(string $table,array $row,int $depth=0):string{
        if($depth>4||!isset(MRASIM_ENTITIES[$table]))throw new InvalidArgumentException('Unclassified ownership table');
        $this->sameOrg($row,!in_array($table,['users','auth_records','audit_events'],true));
        if(in_array($table,self::CENTRAL,true))return 'CENTRAL';
        if($table==='auth_records'){
            $kind=$row['credential_kind']??null;
            if(!is_string($kind)||$kind==='')throw new InvalidArgumentException('Unclassified credential');
            return $kind==='SESSION'?'LOCAL':'CENTRAL';
        }
        if(in_array($table,['audit_events','sync_conflicts'],true))return 'LOCAL';
        if(isset(self::DIRECT[$table]))return $this->unit($row[self::DIRECT[$table]]??null);
        if(isset(self::PARENTS[$table])){
            [$field,$parent]=self::PARENTS[$table];
            return $this->owner($parent,$this->row($parent,$row[$field]??null),$depth+1);
        }
        throw new InvalidArgumentException('Unclassified ownership table');
    }

    public function partition(string $table,array $row):string{
        $owner=$this->owner($table,$row);
        // CASH_CLOSE is a branch-local action only for its own unit and cash account.
        // The other unit-targeted approval kinds remain centrally owned.
        if($table==='approvals'&&($row['decision_kind']??null)==='CASH_CLOSE'&&$owner!=='CENTRAL'){
            if(($row['target_unit_id']??null)!==($row['unit_id']??null))throw new InvalidArgumentException('Cash close target must match owning unit');
            $summary=$row['request_summary']??null;
            if(is_string($summary)){try{$summary=json_decode($summary,true,32,JSON_THROW_ON_ERROR);}catch(JsonException $e){throw new InvalidArgumentException('Malformed cash close summary',0,$e);}}
            $account=is_array($summary)?($summary['account_id']??null):null;
            if(!is_string($account)||!preg_match('/\A[a-f0-9]{32}\z/D',$account))throw new InvalidArgumentException('Cash close account missing');
            $record=$this->row('financial_accounts',requireId($account));
            if($this->owner('financial_accounts',$record)!==$owner||($record['account_kind']??null)!=='CASH'||($record['state']??null)==='ARCHIVED')
                throw new InvalidArgumentException('Cash close account outside branch authority');
        }
        foreach(self::COUPLED[$table]??[] as $field=>$reference){
            $id=$row[$field]??null;
            if($id===null)continue;
            if($table==='approvals'&&($row['decision_kind']??null)==='CASH_CLOSE'&&$field==='target_unit_id'&&$owner!=='CENTRAL')continue;
            $p=$this->owner($reference,$this->row($reference,$id));
            if($p!==$owner)throw new InvalidArgumentException('Cross-partition reference rejected: '.$field);
        }
        if($table==='ledger_entries'&&($row['account_id']??null)===null)
            throw new InvalidArgumentException('Ledger account missing');
        if($table==='calendar_blocks'&&($row['resource_id']??null)===null)
            throw new InvalidArgumentException('Calendar resource missing');
        return $owner;
    }

    public function assertSamePartition(string $table,array $before,array $after):string{
        $partition=$this->partition($table,$before);
        if($partition!==$this->partition($table,$after))throw new InvalidArgumentException('Changing row authority requires verified handover');
        return $partition;
    }
}
