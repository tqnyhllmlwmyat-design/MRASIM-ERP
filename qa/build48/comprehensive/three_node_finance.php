<?php
declare(strict_types=1);
require_once __DIR__.'/../../../src/app/Core.php';
foreach(['BranchWriteFence','BranchBatchInbox','BranchBatchOutbox','BranchCatalogReplica','BranchFinanceReplica'] as $f)require_once __DIR__.'/../../../src/sync/'.$f.'.php';
function ck(bool $v,string $s):void{if(!$v)throw new RuntimeException('FAIL '.$s);echo "PASS $s\n";}
function qaKey():string{return sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());}
function signedQa(array $body,string $sk):string{$raw=packJson($body);return packJson(['body'=>base64_encode($raw),'sig'=>base64_encode(sodium_crypto_sign_detached($raw,$sk))]);}
function dbQa(string $port):Database{
    if(!ctype_digit($port))throw new RuntimeException('Missing isolated MySQL endpoint');
    return new Database(['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>getenv('SYNC_QA_PASSWORD'),'secret'=>bin2hex(random_bytes(32))]);
}
$center=dbQa((string)getenv('SYNC_QA_PORT_C'));$a=dbQa((string)getenv('SYNC_QA_PORT_A'));$b=dbQa((string)getenv('SYNC_QA_PORT_B'));
ck(count(array_unique(array_map(fn($d)=>$d->one('SELECT @@server_uuid AS s')['s'],[$center,$a,$b])))===3,'three independent MySQL servers');
$org=newId();$ua=newId();$ub=newId();$centerId=hex(newId());$aId=hex(newId());$bId=hex(newId());
$root=qaKey();$centralKey=qaKey();$aKey=qaKey();$bKey=qaKey();
foreach([$center,$a,$b] as $db){
    $db->install();
    $db->tx(null,function()use($db,$org,$ua,$ub){
        $db->insert('org_units',['id'=>$org,'org_id'=>$org,'unit_kind'=>'ORG','unit_code'=>'MIXQA','display_name'=>'Mixed finance QA','public_slug'=>'mixed-finance-qa','state'=>'ACTIVE','timezone_name'=>'UTC','default_currency'=>'YER-OLD','hold_minutes'=>30],'fixture');
        foreach([[$ua,'A'],[$ub,'B']] as [$unit,$code])$db->insert('org_units',['id'=>$unit,'org_id'=>$org,'parent_id'=>$org,'unit_kind'=>'BRANCH','unit_code'=>$code,'display_name'=>$code,'state'=>'ACTIVE','default_currency'=>'YER-OLD'],'fixture');
    });
}
$m=BranchAuthorityManifest::verify(signedQa(['v'=>1,'purpose'=>'MRASIM_BRANCH_AUTHORITY','org'=>hex($org),'revision'=>1,'central_node'=>$centerId,'branches'=>[['branch'=>hex($ua),'node'=>$aId,'epoch'=>1],['branch'=>hex($ub),'node'=>$bId,'epoch'=>1]]],$root),sodium_crypto_sign_publickey_from_secretkey($root),hex($org));
foreach([[$center,$centerId],[$a,$aId],[$b,$bId]] as [$db,$node])$db->bindBranchWriteFence(new BranchWriteFence($m,new BranchOwnership($org,fn($t,$id)=>$db->get($t,$id)),$org,$node,1,1));
$in=new BranchBatchInbox($center,$m,$centerId,$centralKey);$apply=new BranchFinanceReplica($center,$m,$centerId);
foreach([[$a,$ua,$aId,$aKey],[$b,$ub,$bId,$bKey]] as [$from,$unit,$node,$key]){
    $out=new BranchBatchOutbox($from,$m,$node,$centerId,$key,1);
    $ids=[];$wire=$from->tx($org,function()use($from,$out,$org,$unit,&$ids){
        $changes=[];$actor='user:fixture';
        foreach(['YER-OLD','YER-NEW','SAR','USD'] as $currency){
            $cash=newId();$cost=newId();$op=newId();$l1=newId();$l2=newId();
            foreach([[$cash,'BANK','BANK-'.$currency],[$cost,'OPERATING_EXPENSE','EXP-'.$currency]] as [$id,$kind,$code]){
                $row=$from->insert('financial_accounts',['id'=>$id,'org_id'=>$org,'unit_id'=>$unit,'account_name'=>$code,'account_code'=>$code,'account_kind'=>$kind,'state'=>'ACTIVE','currency_code'=>$currency],$actor);
                $changes[]=BranchFinanceReplica::change('financial_accounts',null,$row);$ids[]=['financial_accounts',$id];
            }
            $r=$from->insert('financial_operations',['id'=>$op,'org_id'=>$org,'unit_id'=>$unit,'op_kind'=>'DIRECT_EXPENSE','state'=>'VERIFIED','operation_key'=>'DIRECT_EXPENSE:'.hex($op),'channel'=>'BANK','channel_account_id'=>$cash,'fund_account_id'=>$cash,'source_amount'=>'1234.5678','source_currency'=>$currency,'settlement_amount'=>'1234.5678','settlement_currency'=>$currency,'rounding_version'=>'DECIMAL4_HALF_UP_V1'],$actor);
            $changes[]=BranchFinanceReplica::change('financial_operations',null,$r);$ids[]=['financial_operations',$op];
            foreach([[$l1,$cost,'DEBIT',1],[$l2,$cash,'CREDIT',2]] as [$id,$account,$direction,$line]){
                $row=$from->insert('ledger_entries',['id'=>$id,'org_id'=>$org,'operation_id'=>$op,'account_id'=>$account,'line_no'=>$line,'direction'=>$direction,'currency_code'=>$currency,'amount'=>'1234.5678'],$actor);
                $changes[]=BranchFinanceReplica::change('ledger_entries',null,$row);$ids[]=['ledger_entries',$id];
            }
            $posted=$from->update('financial_operations',$r,['state'=>'POSTED','posted_at'=>utc()],$actor);
            $changes[]=BranchFinanceReplica::change('financial_operations',$r,$posted);
        }
        $bank=$from->one("SELECT id FROM financial_accounts WHERE org_id=? AND unit_id=? AND account_code='BANK-USD'",[bytes($org),bytes($unit)]);
        $receiptId=newId();
        $capture=receiptMetadata(['transaction_date'=>'2026-12-01','proof_reference'=>'QA receipt reference','notes'=>'QA internal note']);
        $receipt=$from->insert('financial_operations',['id'=>$receiptId,'org_id'=>$org,'unit_id'=>$unit,'op_kind'=>'CUSTOMER_PAY',
            'state'=>'PENDING_VERIFICATION','operation_key'=>'CUSTOMER_PAY:'.hex($receiptId),'channel'=>'BANK','channel_account_id'=>$bank['id'],'fund_account_id'=>$bank['id'],
            'source_amount'=>'12.0000','source_currency'=>'USD','settlement_amount'=>'12.0000','settlement_currency'=>'USD','rounding_version'=>'DECIMAL4_HALF_UP_V1',
            'receipt_metadata'=>$capture],$actor);
        $changes[]=BranchFinanceReplica::change('financial_operations',null,$receipt);$ids[]=['financial_operations',$receiptId];
        return $out->enqueue(hex(newId()),$changes);
    });
    ck(count($out->pending())===1,'durable pending batch during simulated outage');
    foreach($ids as [$table,$id])ck($center->get($table,$id)===null,'no premature central writes '.$table);
    $pk=sodium_crypto_sign_publickey_from_secretkey($key);$receipt=$in->accept($wire,$pk,$node,$apply->apply(...));
    $out->acknowledge($receipt,sodium_crypto_sign_publickey_from_secretkey($centralKey));
    ck($out->pending()===[]&&$in->accept($wire,$pk,$node,$apply->apply(...))===$receipt,'resumed delivery and idempotent replay');
    foreach($ids as [$table,$id])ck(BranchFinanceReplica::encode($table,$center->get($table,$id))===BranchFinanceReplica::encode($table,$from->get($table,$id)),'exact replicated row '.$table);
    $receipt=$center->get('financial_operations',end($ids)[1]);
    ck(receiptMetadata($receipt['receipt_metadata'])['proof_reference']==='QA receipt reference','T20 signed pending receipt metadata persists at center');
    ck(!array_key_exists('receipt_metadata',safeRow('financial_operations',$receipt)),'T20 generic projection excludes internal receipt metadata');
    ck($center->one('SELECT id FROM ledger_entries WHERE operation_id=? LIMIT 1',[bytes($receipt['id'])])===null,'T20 typed evidence does not post an operation');
}
foreach([$ua,$ub] as $unit)foreach(['YER-OLD','YER-NEW','SAR','USD'] as $c){
    $n=$center->one("SELECT COUNT(*) AS n FROM financial_operations WHERE unit_id=? AND source_currency=? AND state='POSTED'",[bytes($unit),$c]);ck((int)$n['n']===1,'branch and currency isolated '.$c);
}
ck(!BranchFinanceReplica::supports('auth_records'),'credential and recovery secrets never travel via financial replica');
echo "PASS three-node signed four-currency finance batches (synthetic hosted servers)\n";
