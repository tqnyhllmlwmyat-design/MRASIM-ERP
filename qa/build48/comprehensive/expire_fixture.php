<?php
declare(strict_types=1);
require __DIR__.'/../../../src/app/bootstrap.php';
$config=require __DIR__.'/../../../src/app/config.php';
if (getenv('QA_VIEWPORT_GROUP')!=='recovery-extended') throw new RuntimeException('QA only');
$db=new Database($config);
$org=$db->one("SELECT * FROM org_units WHERE unit_kind='ORG'");
$db->tx($org['id'],function()use($db,$argv) {
    $user=$db->one('SELECT id FROM users WHERE email_normalized=?',[authNormalizedEmail($argv[1])]);
    $rows=$db->all("SELECT * FROM auth_records WHERE user_id=? AND issuer_key=? AND state='ACTIVE'",[bytes($user['id']),RECOVERY48_ISSUER]);
    if(count($rows)!==1)throw new RuntimeException('Expected exactly one active recovery QA record');
    $db->update('auth_records',$rows[0],['expires_at'=>utc(time()-60)],'qa:expired-fixture');
});
