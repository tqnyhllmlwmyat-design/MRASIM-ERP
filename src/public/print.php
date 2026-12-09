<?php
declare(strict_types=1);
require __DIR__.'/../app/bootstrap.php';
require __DIR__.'/../app/PrintData.php';
require_once __DIR__.'/../app/HybridGateway.php';
webHeaders('text/html');
function hprint(mixed $text): string {return htmlspecialchars((string)$text,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
try {
    HybridGateway::forwardIfConfigured(require __DIR__.'/../app/config.php','print.php');
    ensureMethod('GET');
    $ctx=bootContext();
    $ctx->signedIn();
    $type=(string)($_GET['type'] ?? '');
    $id=(string)($_GET['id'] ?? '');
    $doc=match($type) {
        'document'=>printDocRecord($ctx,$id),
        'booking'=>printBookingRecord($ctx,$id),
        'work'=>printWorkRecord($ctx,$id),
        'approval'=>printApprovalRecord($ctx,$id),
        'report'=>printReport($ctx,$_GET),
        default=>throw new Fault(404,'الوثيقة غير متاحة.'),
    };
    $csv=$type==='report' && ($_GET['format'] ?? '')==='csv';
    audit($ctx->db,$csv?'EXPORT':'SENSITIVE_READ',$ctx->org['id'],null,$ctx->actor,['action'=>'print','type'=>$type,'record'=>$id,'ref'=>$doc['ref']]);
    if ($csv) {
        header('Content-Type: text/csv; charset=UTF-8');
        header('Content-Disposition: attachment; filename="MRASIM-Report.csv"');
        $file=fopen('php://output','wb');
        fwrite($file,"\xEF\xBB\xBF");
        fputcsv($file,$doc['columns'],',','"','');
        foreach ($doc['rows'] as $cells) fputcsv($file,array_map(function($v){
            $t=(string)$v; return preg_match('/^\s*[+=@\-\x00-\x1f]/D',$t) ? "'".$t : $t;
        },$cells),',','"','');
        fclose($file);
        exit;
    }
    $org=$doc['brand'] ?? $ctx->org['legal_name'] ?? $ctx->org['display_name'];
    $contact=unpackJson($ctx->org['public_contact']);
    $printed=printTime(utc(),$ctx->org['timezone_name']);
} catch (Throwable $e) {
    [$code,$message]=toUserError($e);
    http_response_code($code);
    echo '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مراسيم</title><link rel="stylesheet" href="css/base.css"><main class="boot-screen"><h1>مراسيم</h1><p>'.hprint($message).'</p><a href="./" class="btn secondary">العودة إلى مراسيم</a></main></html>';
    exit;
}
?><!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title><?= hprint($doc['title'].' · '.$doc['ref']) ?></title>
<link rel="stylesheet" href="./css/base.css">
<link rel="stylesheet" href="./css/print.css">
<script defer src="./js/print.js"></script>
</head>
<body class="print-body">
<nav class="print-toolbar" aria-label="خيارات الوثيقة">
  <a class="btn secondary" href="./">مراسيم</a>
  <?php if ($type==='report'): ?><a class="btn secondary" href="?<?= hprint(http_build_query(array_replace($_GET,['format'=>'csv']))) ?>">تنزيل CSV</a><?php endif ?>
  <button class="btn primary" type="button" id="print-document">طباعة أو حفظ PDF</button>
</nav>
<main class="print-page">
  <header class="print-header">
    <div class="print-brand"><span class="print-mark" aria-hidden="true">م</span><div><strong><?= hprint($org) ?></strong><span><?= hprint($contact['address'] ?? $contact['address_text'] ?? '') ?></span></div></div>
    <div class="print-ref"><h1><?= hprint($doc['title']) ?></h1><bdi><?= hprint($doc['ref']) ?></bdi></div>
  </header>
  <?php if ($doc['status']!==''): ?><p class="doc-status<?= !empty($doc['draft'])?' is-draft':'' ?>"><?= hprint($doc['status']) ?></p><?php endif ?>
  <dl class="print-summary">
  <?php foreach ($doc['summary'] as $title=>$value): ?><div><dt><?= hprint($title) ?></dt><dd><?= hprint($value ?: '—') ?></dd></div><?php endforeach ?>
  </dl>
  <?php if ($doc['columns']): ?>
  <div class="print-table-wrap"><table><thead><tr><?php foreach ($doc['columns'] as $cell): ?><th scope="col"><?= hprint($cell) ?></th><?php endforeach ?></tr></thead>
  <tbody><?php if (!$doc['rows']): ?><tr><td colspan="<?= count($doc['columns']) ?>">لا توجد سجلات في الفترة أو المعاملة المحددة.</td></tr><?php endif ?>
  <?php foreach ($doc['rows'] as $cells): ?><tr><?php foreach ($cells as $value): ?><td><?= hprint($value ?? '—') ?></td><?php endforeach ?></tr><?php endforeach ?>
  </tbody></table></div>
  <?php endif ?>
  <?php if (!empty($doc['total'])): ?><div class="print-total"><span>الإجمالي</span><strong><bdi><?= hprint($doc['total']) ?></bdi></strong></div><?php endif ?>
  <?php foreach ($doc['body'] as $note): if (is_string($note) && $note!==''): ?><p class="print-note"><?= hprint($note) ?></p><?php endif; endforeach ?>
  <?php if ($doc['signatures']): ?><section class="print-signatures"><div>توقيع مسؤول المنشأة</div><div>توقيع الطرف المعني</div></section><?php endif ?>
  <footer class="print-foot"><span>مراسيم لإدارة القاعات والمناسبات</span><span>تاريخ استخراج النسخة <bdi><?= hprint($printed) ?></bdi></span></footer>
</main>
</body>
</html>
