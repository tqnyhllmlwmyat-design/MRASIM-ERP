<?php
declare(strict_types=1);
require_once __DIR__.'/../../src/app/bootstrap.php';
require_once __DIR__.'/../../src/app/Booking.php';
require_once __DIR__.'/../../src/app/Finance.php';

function expectDigest(bool $condition,string $message):void {
    if(!$condition)throw new RuntimeException($message);
    echo "PASS: $message\n";
}
$doc=[
    'document_no'=>'QT-MAIN-2026-000001','issued_at'=>'2026-12-28 20:00:00.000000',
    'doc_kind'=>'QUOTE','revision_no'=>1,'due_at'=>'2026-12-31 20:00:00.000000',
    'currency_code'=>'YER-OLD','total_amount'=>'1000.0000',
    'party_snapshot'=>['version'=>'1','customer_name'=>'QA','issuer_contact'=>['display_phone'=>'123','address_text'=>'QA']],
    'terms_snapshot'=>['content_digest_version'=>'2','terms'=>'test','deposit_required'=>'0.0000','sequence'=>['first','second']]
];
$line=['source_line_id'=>null,'item_id'=>null,'line_no'=>1,'line_kind'=>'HALL_RENT','description_snapshot'=>'Hall',
    'unit_code'=>'ITEM','quantity'=>'1.000','unit_price'=>'1000.0000','discount_amount'=>'0.0000','additional_amount'=>'0.0000','net_amount'=>'1000.0000'];
$original=bookingDocContentDigest($doc,[$line]);
$reordered=$doc;
$reordered['party_snapshot']=packJson(['issuer_contact'=>['address_text'=>'QA','display_phone'=>'123'],'customer_name'=>'QA','version'=>'1']);
$reordered['terms_snapshot']=packJson(['sequence'=>['first','second'],'deposit_required'=>'0.0000','terms'=>'test','content_digest_version'=>'2']);
expectDigest(hash_equals($original,bookingDocContentDigest($reordered,[$line])),'JSON field order and SQL encoding do not change digest');
$tampered=$doc;$tampered['terms_snapshot']['sequence']=['second','first'];
expectDigest(!hash_equals($original,bookingDocContentDigest($tampered,[$line])),'list order is part of protected content');
$tampered=$doc;$tampered['party_snapshot']['issuer_contact']['display_phone']='999';
expectDigest(!hash_equals($original,bookingDocContentDigest($tampered,[$line])),'nested party change is detected');
$tampered=$line;$tampered['unit_price']='999.0000';
expectDigest(!hash_equals($original,bookingDocContentDigest($doc,[$tampered])),'line price change is detected');
$legacy=$doc;unset($legacy['terms_snapshot']['content_digest_version']);
$historic=hash('sha256',packJson([
    'number'=>$legacy['document_no'],'issued_at'=>$legacy['issued_at'],'kind'=>$legacy['doc_kind'],'revision'=>1,
    'due_at'=>$legacy['due_at'],'currency'=>$legacy['currency_code'],'total_amount'=>$legacy['total_amount'],
    'party'=>$legacy['party_snapshot'],'terms'=>$legacy['terms_snapshot'],'lines'=>[bookingDocIssuedLineData($line)],
]),true);
expectDigest(hash_equals($historic,bookingDocContentDigest($legacy,[$line])),'legacy digest is not rewritten');
