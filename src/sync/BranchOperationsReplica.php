<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchOwnership.php';
require_once __DIR__.'/../app/Booking.php';
require_once __DIR__.'/../app/Operations.php';
require_once __DIR__.'/../app/Finance.php';

/** Internal, signed-inbox-only operational row replica. */
final class BranchOperationsReplica
{
    private const SCHEMA=[
      'complaints'=>['id','org_id','unit_id','booking_id','customer_user_id','assigned_user_id','complaint_no','category','severity','state','sla_due_at','summary','resolution_note','resolved_at','closed_at','created_at','created_actor','updated_at','updated_actor','row_version'],
      'suppliers'=>['id','org_id','managing_unit_id','supplier_code','supplier_name','service_tags','state','business_contact','terms_summary','beneficiary_ref','beneficiary_mask','beneficiary_version','beneficiary_verified_at','created_at','created_actor','updated_at','updated_actor','row_version'],
      'documents'=>['id','org_id','unit_id','booking_id','doc_kind','series_id','revision_no','previous_doc_id','related_doc_id','operation_id','statement_account_id','statement_from','statement_to','issuer_year','number_seq','document_no','state','currency_code','total_amount','issued_at','due_at','template_version','content_digest','party_snapshot','terms_snapshot','created_at','created_actor','updated_at','updated_actor','row_version'],
      'document_lines'=>['id','org_id','document_id','source_line_id','item_id','line_no','line_kind','description_snapshot','unit_code','quantity','unit_price','discount_amount','additional_amount','net_amount','created_at','created_actor','updated_at','updated_actor','row_version'],
      'work_orders'=>['id','org_id','unit_id','booking_id','supplier_id','assignee_user_id','supersedes_order_id','order_no','work_kind','title','specification','task_department','task_priority','state','currency_code','advance_limit','advance_condition','issued_at','due_at','response_due_at','response_code','response_at','response_note','completed_at','closed_at','created_at','created_actor','updated_at','updated_actor','row_version'],
      'work_order_lines'=>['id','org_id','work_order_id','source_document_line_id','line_no','line_kind','description','unit_code','quantity_ordered','agreed_unit_cost','is_required','due_at','state','check_result','checked_at','note','created_at','created_actor','updated_at','updated_actor','row_version'],
      'approvals'=>['id','org_id','unit_id','target_unit_id','target_grant_id','target_supplier_id','target_booking_id','target_document_id','target_line_id','target_operation_id','decision_kind','chain_id','step_no','attempt_no','is_final_step','target_version','subject_digest','policy_snapshot','request_summary','requested_by_user_id','assigned_reviewer_id','decided_by_user_id','state','submitted_quantity','accepted_quantity','authorized_amount','currency_code','evidence_delivered_at','decided_at','reason','created_at','created_actor','updated_at','updated_actor','row_version'],
    ];
    private const INTS=['beneficiary_version','revision_no','issuer_year','number_seq','line_no','is_required','step_no','attempt_no','is_final_step','target_version','row_version'];
    private const QTY=['quantity','quantity_ordered','submitted_quantity','accepted_quantity'];
    private const MONEY=['total_amount','unit_price','discount_amount','additional_amount','net_amount','advance_limit','agreed_unit_cost','authorized_amount'];
    private const META=['updated_at','updated_actor','row_version'];
    private const IMMUTABLE=['id','org_id','created_at','created_actor'];
    private readonly BranchOwnership $ownership;
    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $manifest,private readonly string $receiver){
        if(!$db->mysql||$manifest->partitionForNode($receiver)!==$manifest->organization())throw new InvalidArgumentException('Operations receiver must be central MySQL');
        $this->ownership=new BranchOwnership(requireId($manifest->organization()),fn($t,$id)=>$db->get($t,$id));
    }
    private static function fail():never{throw new Fault(409,'Operations replica state, scope or integrity rejected.');}
    private static function columns(string $table):array{return self::SCHEMA[$table]??throw new InvalidArgumentException('Unknown operations entity');}
    private static function fields(array $row,array $expected):void{
        $actual=array_keys($row);sort($actual);sort($expected);if($actual!==$expected)self::fail();
    }
    private static function json(string $v):array{
        $data=json_decode($v,true,32,JSON_THROW_ON_ERROR);
        if(!is_array($data))self::fail();
        $scan=function(array $items)use(&$scan):void{
            foreach($items as $key=>$item){
                if($item!==null&&(in_array($key,MRASIM_PRIVATE_FIELDS,true)||$key==='beneficiary_reference_ciphertext'))self::fail();
                if(is_array($item))$scan($item);
            }
        };
        $scan($data);return $data;
    }
    private static function validateText(string $k,string $v):void{
        if(in_array($k,self::QTY,true)&&!preg_match('/\A[0-9]{1,11}\.[0-9]{3}\z/D',$v))self::fail();
        if(in_array($k,self::MONEY,true)&&!preg_match('/\A[0-9]{1,16}\.[0-9]{4}\z/D',$v))self::fail();
        if(in_array($k,MRASIM_JSON_FIELDS,true))self::json($v);
    }
    public static function publicRow(string $table,array $row):array{
        self::fields($row,self::columns($table));$out=[];
        foreach(self::columns($table) as $k){
            $v=$row[$k];
            if(in_array($k,MRASIM_PRIVATE_FIELDS,true)){if($v!==null)self::fail();continue;}
            if($v===null){$out[$k]=null;continue;}
            if(binaryField($k)){if(!is_string($v)||strlen($v)!==(uuidField($k)?16:32))self::fail();$out[$k]=bin2hex($v);}
            elseif(in_array($k,self::INTS,true)){if(!is_int($v)&&!(is_string($v)&&ctype_digit($v)))self::fail();$out[$k]=(int)$v;}
            else{if(!is_string($v))self::fail();self::validateText($k,$v);$out[$k]=$v;}
        }
        return $out;
    }
    private static function decode(string $table,array $wire):array{
        self::fields($wire,array_values(array_diff(self::columns($table),MRASIM_PRIVATE_FIELDS)));$out=[];
        foreach(self::columns($table) as $k){
            if(in_array($k,MRASIM_PRIVATE_FIELDS,true)){$out[$k]=null;continue;}
            $v=$wire[$k];
            if($v===null){$out[$k]=null;continue;}
            if(binaryField($k)){
                $len=uuidField($k)?32:64;if(!is_string($v)||!preg_match('/\A[a-f0-9]{'.$len.'}\z/D',$v))self::fail();
                $out[$k]=hex2bin($v);
            }elseif(in_array($k,self::INTS,true)){
                if(!is_int($v)||$v<0||$v>4294967295)self::fail();$out[$k]=$v;
            }else{if(!is_string($v))self::fail();self::validateText($k,$v);$out[$k]=$v;}
        }
        if($out['id']===null||$out['org_id']===null||!is_int($out['row_version'])||$out['row_version']<1)self::fail();
        return $out;
    }
    public static function change(string $table,?array $old,?array $new):array{
        if($old===null&&$new===null)self::fail();
        $before=$old===null?0:(int)$old['row_version'];
        if($old!==null)self::publicRow($table,$old);
        $wire=$new===null?null:self::publicRow($table,$new);
        if($new!==null&&$wire['row_version']!==$before+1)self::fail();
        if($new!==null&&$old!==null&&$old['id']!==$new['id'])self::fail();
        if($new===null&&!in_array($table,['document_lines','work_order_lines'],true))self::fail();
        return ['table'=>$table,'id'=>hex(($new??$old)['id']),'op'=>$old===null?'INSERT':($new===null?'DELETE':'UPDATE'),
            'before_version'=>$before,'after_version'=>$before+1,'row'=>$wire];
    }
    private static function unchanged(array $old,array $new,array $except):void{
        foreach($old as $k=>$v)if(!in_array($k,$except,true)&&$v!==$new[$k])self::fail();
    }
    private static function immutable(array $old,array $new,array $keys):void{
        foreach(array_merge(self::IMMUTABLE,$keys) as $k)if($old[$k]!==$new[$k])self::fail();
    }
    private function parent(string $table,string $id):array{return $this->db->get($table,$id)??throw new Fault(409,'Missing operations parent.');}
    private function editableLine(string $table,array $row,bool $deleting):array{
        if($table==='document_lines'){
            $p=$this->parent('documents',$row['document_id']);if($p['state']!=='DRAFT')self::fail();return $p;
        }
        $p=$this->parent('work_orders',$row['work_order_id']);
        if(!in_array($p['state'],['DRAFT','ISSUED'],true)||$row['state']!=='OPEN'||$row['checked_at']!==null)self::fail();
        if($this->db->one("SELECT id FROM work_order_lines WHERE work_order_id=? AND (state<>'OPEN' OR checked_at IS NOT NULL) LIMIT 1",[bytes($p['id'])]))self::fail();
        return $p;
    }
    private function validateDocument(?array $old,array $r):void{
        $bookingKinds=['BOOKING_ACK','QUOTE','CONTRACT','INVOICE'];
        if($old!==null){
            self::immutable($old,$r,['unit_id','booking_id','doc_kind','series_id','revision_no','previous_doc_id']);
            if($old['state']==='DRAFT'){
                if(!in_array($r['state'],['DRAFT','ISSUED','VOIDED'],true))self::fail();
                if($r['state']==='VOIDED')self::unchanged($old,$r,['state',...self::META]);
            }elseif($old['state']==='ISSUED'){
                if(!in_array($r['doc_kind'],['BOOKING_ACK','QUOTE','CONTRACT'],true)||!in_array($r['state'],['SUPERSEDED','VOIDED'],true))self::fail();
                self::unchanged($old,$r,['state',...self::META]);
                if($this->db->one("SELECT id FROM documents WHERE related_doc_id=? AND state='ISSUED' LIMIT 1",[bytes($r['id'])]))self::fail();
                if($r['state']==='SUPERSEDED'&&!$this->db->one("SELECT id FROM documents WHERE previous_doc_id=? AND state='ISSUED' AND series_id=? LIMIT 1",[bytes($r['id']),bytes($r['series_id'])]))self::fail();
            }else self::fail();
        }elseif(in_array($r['doc_kind'],$bookingKinds,true)?$r['state']!=='DRAFT':$r['state']!=='ISSUED')self::fail();
        if($r['previous_doc_id']!==null){
            $p=$this->parent('documents',$r['previous_doc_id']);
            if($p['series_id']!==$r['series_id']||$p['doc_kind']!==$r['doc_kind']||$p['booking_id']!==$r['booking_id']||(int)$p['revision_no']+1!==$r['revision_no'])self::fail();
        }elseif($r['revision_no']!==1)self::fail();
        if($r['state']==='DRAFT'){
            foreach(['issuer_year','number_seq','document_no','issued_at','content_digest'] as $k)if($r[$k]!==null)self::fail();
        }elseif($r['state']==='ISSUED'){
            $prefix=['BOOKING_ACK'=>'ACK','QUOTE'=>'QT','CONTRACT'=>'CT','INVOICE'=>'INV','CREDIT_NOTE'=>'CN','PAYMENT_RECEIPT'=>'RC','DEPOSIT_RECEIPT'=>'DR','REFUND_VOUCHER'=>'RV','SUPPLIER_VOUCHER'=>'SV','EXPENSE_VOUCHER'=>'EV','CASH_STATEMENT'=>'CS','STAFF_ADVANCE_VOUCHER'=>'AV','STAFF_SETTLEMENT_VOUCHER'=>'STV','JOURNAL_VOUCHER'=>'JV'][$r['doc_kind']]??null;
            $unit=$this->parent('org_units',$r['unit_id']);
            if(in_array($r['doc_kind'],$bookingKinds,true)){
                $lines=$this->db->all('SELECT * FROM document_lines WHERE document_id=? ORDER BY line_no',[bytes($r['id'])]);
                if(!$lines)self::fail();
                $total=0;
                foreach($lines as $line)$total+=finMoney($line['net_amount'],true);
                if($total>FIN_MONEY_MAX||$r['total_amount']!==finFormat($total))self::fail();
                $digestVersion=bookingMeta($r,'terms_snapshot')['content_digest_version']??'1';
                if($digestVersion!=='1'&&($digestVersion!=='2'||!is_string($r['content_digest'])||
                    !hash_equals($r['content_digest'],bookingDocContentDigest($r,$lines))))self::fail();
            }
            $max=$this->db->one('SELECT MAX(number_seq) n FROM documents WHERE org_id=? AND unit_id=? AND doc_kind=? AND issuer_year=?',[bytes($r['org_id']),bytes($r['unit_id']),$r['doc_kind'],$r['issuer_year']]);
            if($r['number_seq']!==(int)($max['n']??0)+1)self::fail();
            if($prefix===null||$r['number_seq']===null||$r['issuer_year']===null||$r['issued_at']===null||$r['content_digest']===null||
                $r['document_no']!==sprintf('%s-%s-%d-%06d',$prefix,$unit['unit_code'],$r['issuer_year'],$r['number_seq']))self::fail();
        }
    }
    private function validateWork(?array $old,array $r):void{
        if($old===null){if(!in_array($r['state'],['DRAFT','ISSUED'],true))self::fail();return;}
        self::immutable($old,$r,['unit_id','booking_id','order_no','work_kind','supersedes_order_id']);
        $oldState=$old['state'];$next=$r['state'];
        $active=['IN_PROGRESS','SUBMITTED','PART_ACCEPTED','DELIVERED','RETURNED'];
        $allowed=match($oldState){
            'DRAFT'=>['DRAFT','ISSUED','CANCELLED'],
            'ISSUED'=>['ISSUED','ACCEPTED','DECLINED','CANCELLED',...$active,'CLOSED'],
            'ACCEPTED'=>['ACCEPTED','CANCELLED',...$active,'CLOSED'],
            'DECLINED'=>['DECLINED','CANCELLED'],
            'IN_PROGRESS','SUBMITTED','PART_ACCEPTED','RETURNED'=>[...$active,'CANCELLED','CLOSED'],
            'DELIVERED'=>['DELIVERED','CLOSED',...($r['supplier_id']===null?$active:[])],
            default=>[],
        };
        if(!in_array($next,$allowed,true))self::fail();
        if($oldState==='ISSUED'&&$old['supplier_id']!==$r['supplier_id'])self::fail();
        if(!in_array($oldState,['DRAFT','ISSUED'],true))
            self::unchanged($old,$r,['state','response_code','response_at','response_note','completed_at','closed_at',...($old['supplier_id']===null?['assignee_user_id']:[]),...self::META]);
        if($next==='CLOSED'){
            if((!in_array($r['work_kind'],['INTERNAL_TASK','COMPLAINT'],true)&&$oldState!=='DELIVERED')||$oldState==='SUBMITTED'||$r['closed_at']===null||$this->db->one("SELECT id FROM work_order_lines WHERE work_order_id=? AND state<>'CLOSED' LIMIT 1",[bytes($r['id'])]))self::fail();
        }
    }
    private function validateApproval(?array $old,array $r):void{
        $kind=$r['decision_kind'];$summary=$r['request_summary']===null?[]:self::json($r['request_summary']);$policy=self::json($r['policy_snapshot']);
        $target=match($kind){
            'QUOTE_ACCEPT','DOCUMENT_APPROVAL'=>'target_document_id',
            'BOOKING_DECISION'=>'target_booking_id',
            'CHECK_EXCEPTION'=>$r['target_booking_id']===null?'target_line_id':'target_booking_id',
            'DELIVERY_ACCEPT'=>'target_line_id','FINANCIAL_APPROVAL'=>'target_operation_id','CASH_CLOSE'=>'target_unit_id',
            default=>throw new Fault(409,'Approval kind unavailable in branch replica.'),
        };
        foreach(['target_unit_id','target_grant_id','target_supplier_id','target_booking_id','target_document_id','target_line_id','target_operation_id'] as $field)
            if(($r[$field]!==null)!==($field===$target))self::fail();
        if($old!==null){
            if($old['state']!=='PENDING'||!in_array($r['state'],['APPROVED','PARTIAL','REJECTED','RETURNED','INVALIDATED'],true))self::fail();
            self::unchanged($old,$r,['state','decided_by_user_id','decided_at','reason','accepted_quantity','authorized_amount','currency_code',...self::META]);
        }elseif($r['state']!=='PENDING'&&!(in_array($target,['target_booking_id','target_document_id'],true)&&$r['state']==='APPROVED'))self::fail();
        if($r['state']==='PENDING'){
            if($r['decided_by_user_id']!==null||$r['decided_at']!==null||$r['accepted_quantity']!==null)self::fail();
        }else{
            if($r['decided_at']===null)self::fail();
            if($r['state']!=='INVALIDATED'){
                if($r['decided_by_user_id']===null||($target!=='target_document_id'&&$r['requested_by_user_id']===$r['decided_by_user_id'])||($r['assigned_reviewer_id']!==null&&$r['assigned_reviewer_id']!==$r['decided_by_user_id']))self::fail();
                foreach(['independent_receiver','independent_inspector','independent_reviewer','separate_maker','separate_maker_reviewer_executor','independent'] as $rule)
                    if(!empty($policy[$rule])&&$r['requested_by_user_id']===$r['decided_by_user_id'])self::fail();
            }else return;
        }
        if($target==='target_document_id'){
            $p=$this->parent('documents',$r[$target]);$digest=$p['content_digest'];
            if($p['state']!=='ISSUED'||$p['doc_kind']!==($kind==='QUOTE_ACCEPT'?'QUOTE':'CONTRACT')||
                $p['document_no']!==($summary['document_no']??null)||$p['total_amount']!==$r['authorized_amount']||$p['currency_code']!==$r['currency_code'])self::fail();
        }elseif($target==='target_booking_id'){
            $p=$this->parent('bookings',$r[$target]);$stage=$summary['stage']??null;$group=$summary['group_id']??null;
            if(!in_array($stage,$kind==='BOOKING_DECISION'?['CONFIRM']:['START','CLOSE'],true))self::fail();
            $digest=bookingDecisionDigest($p,$stage,$group);
        }elseif($target==='target_line_id'){
            $p=$this->parent('work_order_lines',$r[$target]);$order=$this->parent('work_orders',$p['work_order_id']);
            if($order['unit_id']!==$r['unit_id'])self::fail();
            $digest=workDeliveryDigest($order,$p,$summary);
            if($kind==='DELIVERY_ACCEPT'){
                if($p['state']!=='SUBMITTED'||$r['submitted_quantity']===null||finQuantity($r['submitted_quantity'])!==finQuantity($summary['quantity']??null))self::fail();
                $sum=$this->db->one("SELECT COALESCE(SUM(accepted_quantity),0) qty FROM approvals WHERE target_line_id=? AND decision_kind='DELIVERY_ACCEPT' AND state IN ('APPROVED','PARTIAL') AND is_final_step=1",[bytes($p['id'])]);
                if(finQuantity($sum['qty'],true)+finQuantity($r['submitted_quantity'])>finQuantity($p['quantity_ordered']))self::fail();
                if(($summary['work_order_id']??null)!==hex($order['id'])||($summary['order_no']??null)!==$order['order_no']||
                    ($summary['title']??null)!==$p['description']||($summary['delivered_at']??null)!==$r['evidence_delivered_at'])self::fail();
                if(in_array($r['state'],['APPROVED','PARTIAL'],true)){
                    if($r['accepted_quantity']===null||($r['state']==='APPROVED')!==($r['accepted_quantity']===$r['submitted_quantity']))self::fail();
                    if($order['supplier_id']!==null&&empty($summary['proofs']))self::fail();
                    foreach($summary['proofs']??[] as $id=>$digestHex){
                        $file=$this->parent('attachments',requireId($id));
                        if($file['state']!=='CLEAN'||$file['file_purpose']!=='DELIVERY_PROOF'||$file['unit_id']!==$r['unit_id']||($file['target_work_order_id']!==$order['id']&&$file['target_work_line_id']!==$p['id'])||hex($file['sha256_digest']??null)!==$digestHex)self::fail();
                    }
                    $expected=$p['agreed_unit_cost']===null?null:finFormat(finProduct(finQuantity($r['accepted_quantity']),finMoney($p['agreed_unit_cost'],true)));
                    if($r['authorized_amount']!==$expected)self::fail();
                }elseif($r['accepted_quantity']!==null)self::fail();
            }
        }elseif($target==='target_operation_id'){
            $p=$this->parent('financial_operations',$r[$target]);$digest=finApprovalDigest($p,$summary);
        }else{
            if($r[$target]!==$r['unit_id'])self::fail();
            $p=$this->parent('financial_accounts',requireId($summary['account_id']??''));$digest=finCashDigest($summary);
            if($p['unit_id']!==$r['unit_id']||$p['account_kind']!=='CASH'||$p['state']==='ARCHIVED')self::fail();
        }
        if((int)$p['row_version']!==$r['target_version']||!is_string($digest)||!hash_equals($digest,$r['subject_digest']))self::fail();
    }
    private function validate(string $table,?array $old,array $r):void{
        if($old!==null){
            // DB integer PDO representation is normalized before comparisons.
            $old=self::decode($table,self::publicRow($table,$old));
            self::immutable($old,$r,[]);
        }
        switch($table){
            case 'complaints':
                if(!in_array($r['severity'],['LOW','MEDIUM','HIGH','CRITICAL'],true)||trim($r['summary'])===''||mb_strlen($r['summary'])>2500)self::fail();
                if($r['booking_id']!==null){
                    $booking=$this->parent('bookings',$r['booking_id']);
                    if($booking['unit_id']!==$r['unit_id']||$booking['customer_user_id']!==$r['customer_user_id'])self::fail();
                }
                if($old===null){if($r['state']!=='OPEN'||$r['resolved_at']!==null||$r['closed_at']!==null)self::fail();}
                else{
                    self::unchanged($old,$r,['state','resolution_note','resolved_at','closed_at',...self::META]);
                    $trans=['OPEN'=>['OPEN','IN_PROGRESS','ESCALATED','RESOLVED'],'IN_PROGRESS'=>['IN_PROGRESS','ESCALATED','RESOLVED'],
                        'ESCALATED'=>['IN_PROGRESS','ESCALATED','RESOLVED'],'RESOLVED'=>['RESOLVED','CLOSED','IN_PROGRESS'],'CLOSED'=>['CLOSED']];
                    if(!in_array($r['state'],$trans[$old['state']]??[],true))self::fail();
                }
                if(in_array($r['state'],['RESOLVED','CLOSED'],true)&&(!$r['resolved_at']||!trim((string)$r['resolution_note'])))self::fail();
                if($r['state']==='CLOSED'&&!$r['closed_at'])self::fail();
                break;
            case 'suppliers':
                if($old!==null){self::immutable($old,$r,['managing_unit_id','supplier_code','beneficiary_mask','beneficiary_version','beneficiary_verified_at']);}
                if($r['beneficiary_version']!==0||$r['beneficiary_mask']!==null||$r['beneficiary_verified_at']!==null)self::fail();
                break;
            case 'documents':$this->validateDocument($old,$r);break;
            case 'document_lines':
                if($old!==null)self::fail();$parent=$this->editableLine($table,$r,false);
                if($r['source_line_id']!==null){
                    $source=$this->parent('document_lines',$r['source_line_id']);
                    $sourceDoc=$this->parent('documents',$source['document_id']);
                    if($sourceDoc['id']!==$parent['related_doc_id']||$sourceDoc['booking_id']!==$parent['booking_id']||$sourceDoc['state']!=='ISSUED')self::fail();
                }
                $gross=finProduct(finQuantity($r['quantity']),finMoney($r['unit_price'],true));
                $discount=finMoney($r['discount_amount'],true);$addition=finMoney($r['additional_amount'],true);
                if($discount>$gross)self::fail();
                break;
            case 'work_orders':$this->validateWork($old,$r);break;
            case 'work_order_lines':
                if($old===null){
                    if($r['line_kind']==='DAMAGE'){
                        $parent=$this->parent('work_orders',$r['work_order_id']);
                        if($parent['work_kind']!=='HANDOVER_CHECK'||$parent['supplier_id']!==null||
                            !in_array($parent['state'],['ISSUED','ACCEPTED','IN_PROGRESS','PART_ACCEPTED','RETURNED','DELIVERED'],true)||
                            $r['state']!=='OPEN'||$r['checked_at']!==null||$r['is_required']||$r['agreed_unit_cost']===null||
                            $r['source_document_line_id']!==null||$r['check_result']!==null)self::fail();
                        finProduct(finQuantity($r['quantity_ordered']),finMoney($r['agreed_unit_cost'],true));
                        break;
                    }
                    $parent=$this->editableLine($table,$r,false);
                    if($r['source_document_line_id']!==null){
                        $source=$this->parent('document_lines',$r['source_document_line_id']);
                        $sourceDoc=$this->parent('documents',$source['document_id']);
                        if($sourceDoc['booking_id']!==$parent['booking_id']||$sourceDoc['state']!=='ISSUED')self::fail();
                    }
                    if($r['due_at']!==null&&$r['due_at']>$parent['due_at'])self::fail();
                    if(($parent['supplier_id']===null)!==($r['agreed_unit_cost']===null))self::fail();
                    break;
                }
                self::unchanged($old,$r,['state','check_result','checked_at','note',...self::META]);
                $p=$this->parent('work_orders',$r['work_order_id']);
                if(in_array($p['state'],['DRAFT','CANCELLED','CLOSED','DECLINED'],true)||$old['state']==='CLOSED'||($p['supplier_id']!==null&&$old['state']==='ACCEPTED'&&$r['state']!=='CLOSED'))self::fail();
                if($r['state']==='CLOSED'){
                    if($old['state']==='SUBMITTED'||(($p['supplier_id']!==null||($p['work_kind']!=='COMPLAINT'&&$r['is_required']))&&$old['state']!=='ACCEPTED'))self::fail();
                }elseif($p['supplier_id']!==null){
                    if($p['state']==='ISSUED')self::fail();
                    if(in_array($r['state'],['ACCEPTED','PART_ACCEPTED','RETURNED'],true)&&$old['state']==='SUBMITTED'){
                        $decision=$this->db->one("SELECT id FROM approvals WHERE target_line_id=? AND target_version=? AND state IN ('APPROVED','PARTIAL','REJECTED','RETURNED') AND decision_kind='DELIVERY_ACCEPT' AND is_final_step=1 LIMIT 1",[bytes($r['id']),$old['row_version']]);
                        if(!$decision)self::fail();
                        $sum=$this->db->one("SELECT COALESCE(SUM(accepted_quantity),0) qty FROM approvals WHERE target_line_id=? AND state IN ('APPROVED','PARTIAL') AND decision_kind='DELIVERY_ACCEPT' AND is_final_step=1",[bytes($r['id'])]);
                        $accepted=finQuantity($sum['qty'],true);$ordered=finQuantity($r['quantity_ordered']);
                        $expected=$accepted>=$ordered?'ACCEPTED':($accepted>0?'PART_ACCEPTED':'RETURNED');
                        if($r['state']!==$expected)self::fail();
                    }elseif(!in_array($r['state'],[$old['state'],'IN_PROGRESS','SUBMITTED'],true))self::fail();
                }
                break;
            case 'approvals':$this->validateApproval($old,$r);break;
        }
    }
    private function write(string $sql,array $cols,array $row,array $tail=[]):int{
        $s=$this->db->pdo->prepare($sql);$i=0;
        foreach($cols as $c){$v=$row[$c];$s->bindValue(++$i,$v,$v===null?PDO::PARAM_NULL:(binaryField($c)?PDO::PARAM_LOB:(is_int($v)?PDO::PARAM_INT:PDO::PARAM_STR)));}
        foreach($tail as [$v,$type])$s->bindValue(++$i,$v,$type);
        $s->execute();return $s->rowCount();
    }
    public function apply(array $batch):void{foreach($batch['changes'] as $change)$this->applyRow($batch,$change);}
    public function applyRow(array $batch,array $change):void{
        if(!in_array($change,$batch['changes']??[],true))throw new Fault(403,'Operations change absent from verified batch.');
        if(!$this->db->inManagedTransaction()||($batch['recipient']??null)!==$this->receiver||($batch['org']??null)!==$this->manifest->organization()||
            !$this->manifest->permits($batch['sender']??'',$batch['partition']??'',$batch['epoch']??0))throw new Fault(403,'Operations replica requires verified inbox transaction.');
        $table=$change['table']??'';$cols=self::columns($table);$id=requireId($change['id']??'');
        $old=$this->db->get($table,$id);$before=$change['before_version']??null;$after=$change['after_version']??null;$op=$change['op']??'';
        if(!is_int($before)||!is_int($after)||$after!==$before+1||!in_array($op,['INSERT','UPDATE','DELETE'],true))self::fail();
        if($old!==null){
            self::publicRow($table,$old);
            if(hex($old['org_id'])!==$batch['org']||$this->ownership->partition($table,$old)!==$batch['partition']||(int)$old['row_version']!==$before)self::fail();
        }
        $row=null;$stored=null;
        if($op==='DELETE'){
            if($old===null||($change['row']??null)!==null||!in_array($table,['document_lines','work_order_lines'],true))self::fail();
            $p=$this->editableLine($table,$old,true);
            $n=$this->write('DELETE FROM '.$table.' WHERE id=? AND row_version=?',[],[],[[$id,PDO::PARAM_LOB],[$before,PDO::PARAM_INT]]);
            $unit=$p['unit_id'];
        }else{
            $row=self::decode($table,$change['row']);
            if($row['id']!==$id||hex($row['org_id'])!==$batch['org']||$row['row_version']!==$after||$this->ownership->partition($table,$row)!==$batch['partition'])self::fail();
            $this->validate($table,$old,$row);
            if($op==='INSERT'){
                if($old!==null||$before!==0||$this->db->one("SELECT id FROM audit_events WHERE org_id=? AND entity_code=? AND entity_id=? AND event_kind='PURGE' LIMIT 1",[bytes($row['org_id']),MRASIM_ENTITIES[$table],bytes($id)]))self::fail();
                $n=$this->write('INSERT INTO '.$table.' ('.implode(',',$cols).') VALUES ('.implode(',',array_fill(0,count($cols),'?')).')',$cols,$row);
            }else{
                if($old===null||$before<1)self::fail();
                $this->ownership->assertSamePartition($table,$old,$row);
                $cols=array_values(array_diff($cols,self::IMMUTABLE));
                $n=$this->write('UPDATE '.$table.' SET '.implode(',',array_map(fn($c)=>$c.'=?',$cols)).' WHERE id=? AND row_version=?',$cols,$row,[[$id,PDO::PARAM_LOB],[$before,PDO::PARAM_INT]]);
            }
            $stored=$this->db->get($table,$id);
            if($stored===null||self::publicRow($table,$stored)!==self::publicRow($table,$row))self::fail();
            $unit=requireId($batch['partition']);
        }
        if($n!==1)self::fail();
        $snapshot=fn($r)=>$r===null?null:array_diff_key(safeAuditState($table,$r),array_flip(['request_summary','terms_snapshot','specification','reason','response_note','description','description_snapshot','terms_summary','supplier_name']));
        audit($this->db,$op==='DELETE'?'PURGE':$op,requireId($batch['org']),$unit,'sync-replica:'.$batch['sender'],
            ['origin_node'=>$batch['sender'],'batch_id'=>$batch['batch_id'],'source_sequence'=>$batch['seq']],
            ['entity_code'=>MRASIM_ENTITIES[$table],'entity_id'=>$id,'record_version'=>$after,'snapshot_schema_version'=>'1',
            'before_state'=>$snapshot($old),'after_state'=>$snapshot($stored)]);
    }
}
