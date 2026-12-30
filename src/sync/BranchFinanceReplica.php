<?php
declare(strict_types=1);
require_once __DIR__.'/BranchAuthorityManifest.php';
require_once __DIR__.'/BranchOwnership.php';

/**
 * Strict receiver for the three MySQL finance tables. Only internal verified
 * inbox callbacks may invoke this class. SQL identifiers are from the explicit
 * schema below, not from packet input. Provider credentials, bank fingerprints
 * and protected beneficiary references are never copied in this pilot.
 *
 * Dispatchers must call applyRow() in original transaction order and call
 * finishBatch() INSIDE the same inbox transaction after all changes, including
 * interleaved non-finance rows. Never acknowledge until finishBatch succeeds.
 */
final class BranchFinanceReplica
{
    private const SCHEMA=[
        'financial_accounts'=>[
            'id','org_id','unit_id','account_code','account_name','account_kind','state','currency_code','connection_id',
            'provider_code','provider_environment','provider_account_ref','credentials_ref','bank_fingerprint',
            'display_reference','created_at','created_actor','updated_at','updated_actor','row_version',
        ],
        'financial_operations'=>[
            'id','org_id','unit_id','booking_id','invoice_id','supplier_id','work_line_id','advance_order_id','evidence_approval_id',
            'source_op_id','advance_source_id','op_kind','state','operation_key','channel','channel_account_id','fund_account_id',
            'counter_fund_account_id','reference_namespace','external_reference','reversal_of_unique','effect_bucket','payment_purpose',
            'source_amount','source_currency','settlement_amount','settlement_currency','fx_rate','fx_effective_at','fx_source',
            'rounding_version','beneficiary_version','beneficiary_mask','beneficiary_snapshot_ref','executed_by_user_id','staff_user_id',
            'verified_at','executed_at','posted_at','next_reconcile_at','receipt_metadata','result_code',
            'created_at','created_actor','updated_at','updated_actor','row_version',
        ],
        'ledger_entries'=>[
            'id','org_id','operation_id','account_id','line_no','direction','currency_code','amount','description','created_at','created_actor',
        ],
    ];
    private const PRIVATE=['provider_account_ref','credentials_ref','bank_fingerprint','beneficiary_snapshot_ref'];
    private const INTS=['row_version','beneficiary_version','line_no'];
    private const AMOUNTS=['source_amount','settlement_amount','amount'];
    private const IMMUTABLE=['id','org_id','unit_id','created_at','created_actor'];
    private const POST_READY=['VERIFIED','APPROVED','EXECUTION_PENDING'];
    private readonly BranchOwnership $ownership;

    public function __construct(private readonly Database $db,private readonly BranchAuthorityManifest $manifest,private readonly string $receiver)
    {
        if(!$db->mysql||$manifest->partitionForNode($receiver)!==$manifest->organization())
            throw new InvalidArgumentException('Finance replica requires the authorized MySQL central node');
        $this->ownership=new BranchOwnership(requireId($manifest->organization()),fn($t,$id)=>$db->get($t,$id));
    }

    public static function supports(string $table):bool {return isset(self::SCHEMA[$table]);}
    private static function columns(string $table,bool $wire=false):array
    {
        if(!self::supports($table))throw new InvalidArgumentException('Finance replica table unavailable');
        return $wire?array_values(array_diff(self::SCHEMA[$table],self::PRIVATE)):self::SCHEMA[$table];
    }
    private static function fields(array $row,array $expected):void
    {
        $actual=array_keys($row);sort($actual);sort($expected);
        if($actual!==$expected)throw new InvalidArgumentException('Finance replica schema mismatch');
    }
    private static function generated(array $row):void
    {
        $expected=$row['op_kind']==='REVERSAL'?$row['source_op_id']:null;
        if(($row['op_kind']==='REVERSAL'&&$expected===null)||$row['reversal_of_unique']!==$expected)
            throw new InvalidArgumentException('Invalid derived reversal binding');
    }
    private static function amount(string $field,mixed $value):void
    {
        // The current finance domain uses at most eleven integer digits and
        // four decimal places for money. DECIMAL(24,12) is retained for rates.
        $pat=$field==='fx_rate'?'/\A[0-9]{1,12}[.][0-9]{12}\z/D':'/\A[0-9]{1,11}[.][0-9]{4}\z/D';
        if(!is_string($value)||!preg_match($pat,$value)||!preg_match('/[1-9]/',$value))
            throw new InvalidArgumentException('Invalid finance decimal');
    }
    private static function scalar(string $field,mixed $value,bool $encode):mixed
    {
        if($value===null)return null;
        if(uuidField($field)){
            if($encode){
                if(!is_string($value)||strlen($value)!==16)throw new InvalidArgumentException('Invalid stored finance ID');
                return hex($value);
            }
            if(!is_string($value)||!preg_match('/\A[a-f0-9]{32}\z/D',$value))throw new InvalidArgumentException('Invalid wire finance ID');
            return requireId($value);
        }
        if(in_array($field,self::INTS,true)){
            if($encode&&is_string($value)&&ctype_digit($value)&&strlen($value)<=10)$value=(int)$value;
            if(!is_int($value)||$value<1||$value>($field==='line_no'?65535:($field==='row_version'?2147483647:4294967295)))
                throw new InvalidArgumentException('Invalid finance integer');
            return $value;
        }
        if(in_array($field,self::AMOUNTS,true)||$field==='fx_rate')self::amount($field,$value);
        if(!is_string($value))throw new InvalidArgumentException('Invalid finance string');
        return $value;
    }
    public static function encode(string $table,array $raw):array
    {
        self::fields($raw,self::columns($table));
        foreach(self::PRIVATE as $k)if(array_key_exists($k,$raw)&&$raw[$k]!==null)
            throw new InvalidArgumentException('Protected finance fields require an approved transfer path');
        if($table==='financial_operations')self::generated($raw);
        $wire=[];foreach(self::columns($table,true) as $k){
            if($k==='receipt_metadata'){
                if($raw[$k]===null)continue;
                if(!in_array($raw['op_kind'],['CUSTOMER_PAY','DEPOSIT_IN'],true))throw new InvalidArgumentException('Receipt metadata on non-receipt operation');
                $wire[$k]=receiptMetadata($raw[$k]);
            }else $wire[$k]=self::scalar($k,$raw[$k],true);
        }
        return $wire;
    }
    private static function decode(string $table,array $wire):array
    {
        $expected=self::columns($table,true);
        if($table==='financial_operations'&&!array_key_exists('receipt_metadata',$wire))$expected=array_values(array_diff($expected,['receipt_metadata']));
        self::fields($wire,$expected);$row=[];
        foreach(self::columns($table) as $k){
            if($k==='receipt_metadata'){
                if(isset($wire[$k])&&!in_array($wire['op_kind'],['CUSTOMER_PAY','DEPOSIT_IN'],true))throw new InvalidArgumentException('Receipt metadata on non-receipt operation');
                $metadata=receiptMetadata($wire[$k]??null);
                $row[$k]=$metadata===null?null:packJson($metadata);
            }else $row[$k]=in_array($k,self::PRIVATE,true)?null:self::scalar($k,$wire[$k],false);
        }
        foreach(['id','org_id'] as $k)if($row[$k]===null)throw new InvalidArgumentException('Missing finance identity');
        if($table==='ledger_entries'){
            if($row['operation_id']===null||$row['account_id']===null||$row['line_no']===null||$row['amount']===null)
                throw new InvalidArgumentException('Missing ledger identity');
        }elseif($row['unit_id']===null||$row['row_version']===null)throw new InvalidArgumentException('Missing finance ownership or version');
        if($table==='financial_operations')self::generated($row);
        return $row;
    }
    private static function immutable(string $table):array
    {
        return $table==='financial_accounts'?[...self::IMMUTABLE,'account_code','account_kind','currency_code','connection_id','provider_code','provider_environment']:
            ($table==='financial_operations'?[...self::IMMUTABLE,'operation_key','op_kind','reversal_of_unique']:self::IMMUTABLE);
    }
    public static function change(string $table,?array $old,array $new):array
    {
        $wire=self::encode($table,$new);
        if($table==='ledger_entries'){
            if($old!==null)throw new InvalidArgumentException('Immutable ledger insert only');
            return ['table'=>$table,'id'=>$wire['id'],'op'=>'INSERT','before_version'=>0,'after_version'=>1,'row'=>$wire];
        }
        $before=$old===null?0:(int)$old['row_version'];
        if($old!==null){
            self::encode($table,$old);
            foreach(self::immutable($table) as $k)if($old[$k]!==$new[$k])throw new InvalidArgumentException('Finance immutable identity changed');
            if($table==='financial_operations'&&$old['state']==='POSTED')throw new InvalidArgumentException('Posted operation cannot change');
        }
        if($wire['row_version']!==$before+1)throw new InvalidArgumentException('Finance version not contiguous');
        return ['table'=>$table,'id'=>$wire['id'],'op'=>$old===null?'INSERT':'UPDATE','before_version'=>$before,'after_version'=>$wire['row_version'],'row'=>$wire];
    }
    private function requireBatch(array $batch):void
    {
        if(!$this->db->inManagedTransaction()||($batch['purpose']??null)!=='MRASIM_BRANCH_CHANGE_BATCH'||
            ($batch['recipient']??null)!==$this->receiver||($batch['org']??null)!==$this->manifest->organization()||
            !$this->manifest->permits($batch['sender']??'', $batch['partition']??'', $batch['epoch']??0))
            throw new Fault(403,'Finance replica requires verified inbox transaction and branch authority.');
    }
    private function write(string $sql,array $columns,array $row,array $tail=[]):int
    {
        $stmt=$this->db->pdo->prepare($sql);$i=0;
        foreach($columns as $c){
            $v=$row[$c];$type=$v===null?PDO::PARAM_NULL:(binaryField($c)?PDO::PARAM_LOB:(is_int($v)?PDO::PARAM_INT:PDO::PARAM_STR));
            $stmt->bindValue(++$i,$v,$type);
        }
        foreach($tail as [$v,$type])$stmt->bindValue(++$i,$v,$type);
        $stmt->execute();return $stmt->rowCount();
    }
    private function ledgerParents(array $line):array
    {
        $op=$this->db->get('financial_operations',$line['operation_id']);
        $account=$this->db->get('financial_accounts',$line['account_id']);
        if($op===null||$account===null||$op['org_id']!==$line['org_id']||$account['org_id']!==$line['org_id']||
            $account['unit_id']!==$op['unit_id']||$account['currency_code']!==$line['currency_code']||
            !in_array($line['currency_code'],[$op['source_currency'],$op['settlement_currency']],true))
            throw new Fault(409,'Ledger account, operation, currency or branch mismatch.');
        return [$op,$account];
    }
    private function checkOperationAccounts(array $op):void
    {
        foreach(['channel_account_id'=>'source_currency','fund_account_id'=>'source_currency','counter_fund_account_id'=>'settlement_currency'] as $field=>$currency){
            if($op[$field]===null)continue;
            $account=$this->db->get('financial_accounts',$op[$field]);
            if($account===null||$account['org_id']!==$op['org_id']||$account['unit_id']!==$op['unit_id'])
                throw new Fault(403,'Financial account belongs to a different branch.');
            if($field==='channel_account_id'&&$op['channel']==='GATEWAY'){
                if($account['account_kind']!=='GATEWAY_CONNECTION'||$account['currency_code']!==null)
                    throw new Fault(409,'Gateway account mismatch.');
            }elseif($account['currency_code']!==$op[$currency])throw new Fault(409,'Financial account currency mismatch.');
            if($field==='channel_account_id'&&in_array($op['channel'],['BANK','CASH'],true)&&$account['account_kind']!==$op['channel'])
                throw new Fault(409,'Financial channel account kind mismatch.');
        }
    }
    /** Internal dispatcher entry point; must call finishBatch before receipt. */
    public function applyRow(array $batch,array $change):void
    {
        $this->requireBatch($batch);
        if(!is_array($batch['changes']??null)||!in_array($change,$batch['changes'],true))
            throw new Fault(403,'Finance replica change absent from verified packet.');
        $table=$change['table']??'';
        if(!is_string($table)||!self::supports($table)||!in_array($change['op']??null,['INSERT','UPDATE'],true)||!is_array($change['row']??null))
            throw new Fault(409,'Unsupported finance replica change.');
        $row=self::decode($table,$change['row']);$old=$this->db->get($table,$row['id']);
        $version=$table==='ledger_entries'?1:$row['row_version'];
        if(hex($row['org_id'])!==$batch['org']||hex($row['id'])!==($change['id']??null)||
            $version!==($change['after_version']??null)||$this->ownership->partition($table,$row)!==$batch['partition'])
            throw new Fault(403,'Finance ownership or version mismatch.');
        $unit=$row['unit_id']??null;
        if($table==='ledger_entries'){
            if($change['op']!=='INSERT')throw new Fault(409,'Ledger rows cannot be changed.');
            [$op,$account]=$this->ledgerParents($row);
            $unit=$op['unit_id'];
            if(!in_array($op['state'],self::POST_READY,true)||$account['state']==='ARCHIVED')
                throw new Fault(409,'Ledger may only be added before posting to a usable account.');
        }
        if($table==='financial_operations'){
            $this->checkOperationAccounts($row);
            if($row['state']==='POSTED'&&($old===null||!in_array($old['state'],self::POST_READY,true)))
                throw new Fault(409,'Posted replica requires prior approved or verified operation.');
        }
        $cols=array_values(array_diff(self::columns($table),['reversal_of_unique']));
        if($change['op']==='INSERT'){
            if($old!==null||($change['before_version']??null)!==0||$version!==1)throw new Fault(409,'Finance replica insert conflicts with existing record.');
            $sql='INSERT INTO '.$table.' ('.implode(',',$cols).') VALUES ('.implode(',',array_fill(0,count($cols),'?')).')';
            $n=$this->write($sql,$cols,$row);
        }else{
            if($table==='ledger_entries'||$old===null||(int)$old['row_version']!==($change['before_version']??null)||$version!==$change['before_version']+1)
                throw new Fault(409,'Finance replica update version conflict.');
            self::encode($table,$old); // never overwrite a protected value already stored on receiver
            if($table==='financial_operations'&&$old['state']==='POSTED')throw new Fault(409,'Posted operation cannot be changed.');
            if($table==='financial_operations'&&$old['receipt_metadata']!==null){
                $before=receiptMetadata($old['receipt_metadata']);$after=receiptMetadata($row['receipt_metadata']);
                foreach(['transaction_date','proof_reference','notes'] as $f)
                    if($after===null||$before[$f]!==$after[$f])throw new Fault(409,'Receipt capture metadata cannot be overwritten.');
            }
            foreach(self::immutable($table) as $k)if($old[$k]!==$row[$k])throw new Fault(403,'Finance immutable identity changed.');
            $this->ownership->assertSamePartition($table,$old,$row);
            $cols=array_values(array_diff($cols,self::immutable($table)));
            $sql='UPDATE '.$table.' SET '.implode(',',array_map(fn($c)=>$c.'=?',$cols)).' WHERE id=? AND row_version=?';
            $n=$this->write($sql,$cols,$row,[[$row['id'],PDO::PARAM_LOB],[$change['before_version'],PDO::PARAM_INT]]);
        }
        $stored=$this->db->get($table,$row['id']);
        if($n!==1||$stored===null||self::encode($table,$stored)!==self::encode($table,$row))throw new Fault(409,'Finance replica read-back mismatch.');
        audit($this->db,$old===null?'INSERT':'UPDATE',$row['org_id'],$unit,'sync-replica:'.$batch['sender'],
            ['origin_node'=>$batch['sender'],'batch_id'=>$batch['batch_id'],'source_sequence'=>$batch['seq']],
            ['entity_code'=>MRASIM_ENTITIES[$table],'entity_id'=>$row['id'],'record_version'=>$version,'snapshot_schema_version'=>'1',
                'before_state'=>$old===null?null:safeAuditState($table,$old),'after_state'=>safeAuditState($table,$stored)]);
    }
    private function checkPosting(array $op):void
    {
        $params=[bytes($op['org_id']),bytes($op['id'])];
        $lines=$this->db->all('SELECT * FROM ledger_entries WHERE org_id=? AND operation_id=? ORDER BY line_no',$params);
        if($op['state']!=='POSTED'){
            if($lines!==[]||$op['posted_at']!==null)throw new Fault(409,'Unposted operation has ledger effects.');
            return;
        }
        if(count($lines)<2||$op['posted_at']===null)throw new Fault(409,'Posted operation has incomplete ledger.');
        foreach($lines as $i=>$entry){
            if((int)$entry['line_no']!==$i+1)throw new Fault(409,'Ledger numbering is incomplete.');
            $this->ledgerParents($entry);
        }
        // MySQL performs these sums as exact DECIMAL (never doubles or PHP float).
        $unbalanced=$this->db->one("SELECT currency_code FROM ledger_entries WHERE org_id=? AND operation_id=? GROUP BY currency_code
            HAVING SUM(CASE WHEN direction='DEBIT' THEN amount ELSE -amount END)<>0 LIMIT 1",$params);
        if($unbalanced!==null)throw new Fault(409,'Unbalanced per-currency financial posting.');
        $totals=$this->db->all("SELECT currency_code,SUM(CASE WHEN direction='DEBIT' THEN amount ELSE 0 END) AS debit FROM ledger_entries
            WHERE org_id=? AND operation_id=? GROUP BY currency_code",$params);
        $sawSettlement=false;
        foreach($totals as $t){
            $currency=$t['currency_code'];
            if($currency===$op['settlement_currency']){$sawSettlement=true;$expected=$op['settlement_amount'];}
            elseif($currency===$op['source_currency'])$expected=$op['source_amount'];
            else throw new Fault(409,'Unexpected currency in posted operation.');
            // SUM(DECIMAL(...,4)) retains scale, so exact string equality suffices.
            if(!is_string($t['debit'])||$t['debit']!==$expected)throw new Fault(409,'Ledger total differs from operation amount.');
        }
        if(!$sawSettlement)throw new Fault(409,'Settlement currency absent from ledger.');
        if($op['op_kind']==='REVERSAL'){
            $source=$this->db->get('financial_operations',$op['source_op_id']);
            if($source===null||$source['state']!=='POSTED'||$source['org_id']!==$op['org_id']||$source['unit_id']!==$op['unit_id'])
                throw new Fault(409,'Original posting is missing or has wrong authority.');
            $original=$this->db->all('SELECT * FROM ledger_entries WHERE org_id=? AND operation_id=? ORDER BY line_no',[bytes($source['org_id']),bytes($source['id'])]);
            if(count($original)!==count($lines))throw new Fault(409,'Reversal line count mismatch.');
            foreach($original as $i=>$entry)if($entry['account_id']!==$lines[$i]['account_id']||$entry['currency_code']!==$lines[$i]['currency_code']||
                (string)$entry['amount']!==(string)$lines[$i]['amount']||($entry['direction']==='DEBIT'?'CREDIT':'DEBIT')!==$lines[$i]['direction'])
                throw new Fault(409,'Reversal differs from original financial posting.');
        }
    }
    private function checkArchive(array $account):void
    {
        if($account['state']!=='ARCHIVED'||!in_array($account['account_kind'],['BANK','CASH'],true))return;
        $id=bytes($account['id']);$org=bytes($account['org_id']);
        $active=$this->db->one("SELECT id FROM financial_operations WHERE org_id=? AND (fund_account_id=? OR counter_fund_account_id=? OR channel_account_id=?)
            AND state IN ('PENDING_VERIFICATION','REQUIRES_REVIEW','VERIFIED','AWAITING_APPROVAL','APPROVED','EXECUTION_PENDING') LIMIT 1",[$org,$id,$id,$id]);
        $balance=$this->db->one("SELECT COALESCE(SUM(CASE WHEN l.direction='DEBIT' THEN l.amount ELSE -l.amount END),0)=0 AS zero_balance
            FROM ledger_entries l JOIN financial_operations o ON o.id=l.operation_id AND o.org_id=l.org_id
            WHERE l.org_id=? AND l.account_id=? AND o.state='POSTED'",[$org,$id]);
        if($active!==null||(int)($balance['zero_balance']??0)!==1)throw new Fault(409,'Account with pending movements or nonzero balance cannot be archived.');
    }
    /** Validate effects at the end of the ENTIRE signed, managed inbox transaction. */
    public function finishBatch(array $batch):void
    {
        $this->requireBatch($batch);$affectedOps=[];$affectedAccounts=[];
        foreach($batch['changes'] as $c){
            if(($c['table']??null)==='financial_operations')$affectedOps[$c['id']]=true;
            elseif(($c['table']??null)==='ledger_entries')$affectedOps[$c['row']['operation_id']]=true;
            elseif(($c['table']??null)==='financial_accounts')$affectedAccounts[$c['id']]=true;
        }
        foreach(array_keys($affectedOps) as $id){
            $op=$this->db->get('financial_operations',requireId($id));
            if($op===null||$this->ownership->partition('financial_operations',$op)!==$batch['partition'])throw new Fault(403,'Affected financial operation unavailable.');
            $this->checkPosting($op);
        }
        foreach(array_keys($affectedAccounts) as $id){
            $account=$this->db->get('financial_accounts',requireId($id));
            if($account===null||$this->ownership->partition('financial_accounts',$account)!==$batch['partition'])throw new Fault(403,'Affected financial account unavailable.');
            $this->checkArchive($account);
        }
    }
    /** Finance-only batch helper; a mixed dispatcher calls applyRow/finishBatch. */
    public function apply(array $batch):void
    {
        $this->requireBatch($batch);
        foreach($batch['changes'] as $change)$this->applyRow($batch,$change);
        $this->finishBatch($batch);
    }
}
