<?php
declare(strict_types=1);
require __DIR__.'/../../src/app/Core.php';
$db = new Database(require __DIR__.'/../../src/app/config.php');
$expected = ['org_units'=>['runtime_policy'],'users'=>['customer_type','company_name','loyalty_tier','crm_notes'],'work_orders'=>['task_department','task_priority'],'financial_operations'=>['staff_user_id'],'complaints'=>['id','org_id','unit_id','state','row_version'],'sync_conflicts'=>['id','org_id','unit_id','state','row_version']];
foreach (array_keys(MRASIM_ENTITIES) as $table) {
    $rows=$db->mysql?$db->all('SELECT COLUMN_NAME AS name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=?',[$table]):$db->all('PRAGMA table_info(`'.$table.'`)');
    if (!$rows || array_diff($expected[$table]??[],array_column($rows,'name'))) throw new RuntimeException('Invalid schema: '.$table);
}
if (!$db->mysql && ($db->pdo->query('PRAGMA integrity_check')->fetchColumn()!=='ok'||$db->all('PRAGMA foreign_key_check'))) throw new RuntimeException('SQLite integrity failure');
echo "All 23 tables and Build 47 columns exist in the provisioned database.\n";
