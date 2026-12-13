<?php
declare(strict_types=1);
require_once __DIR__.'/Seed.php';
require_once __DIR__.'/MigrationControl.php';
require_once __DIR__.'/MobileConnectionProfile.php';

/** Bootstrap an explicitly prepared empty cloud schema, never an existing institution. */
final class CloudSetup {
    private static function tokenPath(array $c):string{return $c['storage'].'/.cloud-bootstrap.json';}
    public static function arm(array $c):array{
        if(PHP_SAPI!=='cli'||!str_starts_with($c['db_dsn'],'mysql:')||$c['demo'])throw new RuntimeException('CLI with production MySQL required');
        if(!is_dir($c['storage'])&&!mkdir($c['storage'],0700,true))throw new RuntimeException('Cannot prepare private storage');
        $lock=fopen($c['storage'].'/.maintenance.lock','c+b');
        if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))throw new RuntimeException('Maintenance lock unavailable');
        try{
            if(file_exists($c['storage'].'/.migration-quarantine'))throw new RuntimeException('Quarantined database');
            $db=new Database($c);$db->install();
            foreach(array_keys(MRASIM_ENTITIES) as $table)if($db->pdo->query('SELECT 1 FROM '.$table.' LIMIT 1')->fetchColumn()!==false)throw new RuntimeException('Cloud bootstrap requires empty database');
            if($c['secret']===''){
                $key=$c['storage'].'/app.key';
                if(!is_file($key)&&file_put_contents($key,bin2hex(random_bytes(32)),LOCK_EX)===false)throw new RuntimeException('Cannot create application key');
                @chmod($key,0600);
            }
            $token=bin2hex(random_bytes(32));$expires=time()+1800;
            migrationAtomicFile(self::tokenPath($c),['digest'=>hash('sha256',$token),'expires'=>$expires]);
            return ['key'=>$token,'expires_utc'=>gmdate('c',$expires),'schema_tables'=>count(MRASIM_ENTITIES)];
        }finally{flock($lock,LOCK_UN);fclose($lock);}
    }
    public static function create(array $c,array $in):array{
        if(!str_starts_with($c['db_dsn'],'mysql:')||$c['demo']||file_exists($c['storage'].'/.migration-quarantine'))throw new Fault(503,'Cloud setup unavailable');
        $path=self::tokenPath($c);
        if(!is_file($path)||is_link($path)||filesize($path)>2048)throw new Fault(403,'Cloud setup not armed');
        $key=$in['key']??null;$rid=$in['request_id']??null;
        if(!is_string($key)||!preg_match('/\A[a-f0-9]{64}\z/D',$key)||!is_string($rid)||!preg_match('/\A[a-f0-9]{32}\z/D',$rid))throw new Fault(403,'Invalid setup ticket');
        $lock=fopen($c['storage'].'/.maintenance.lock','c+b');
        if(!$lock||!flock($lock,LOCK_EX|LOCK_NB))throw new Fault(503,'Setup busy');
        try{
            $ticket=migrationReadManifest($path);
            if(($ticket['expires']??0)<time()||!hash_equals($ticket['digest']??'',hash('sha256',$key)))throw new Fault(403,'Invalid or expired setup ticket');
            $url=MobileConnectionProfile::endpoint($in['endpoint']??'');
            if($c['base_url']===''||$url!==MobileConnectionProfile::endpoint($c['base_url'])||!in_array(parse_url($url,PHP_URL_PORT),[null,443],true))throw new Fault(422,'Endpoint must match server configuration');
            $name=label($in['name']??'',180);$branch=label($in['branch']??'',180);
            $owner=['email'=>authNormalizedEmail($in['username']??null),'name'=>label($in['owner']??'',160),'password'=>authNewPassword($in['password']??null)];
            if($name===''||$branch===''||$owner['name']===''||strlen($c['secret'])<32)throw new Fault(422,'Missing setup data or server identity');
            $setup=['branch'=>$branch,'branch_code'=>'MAIN','mode'=>'cloud','force_password'=>($in['force_password']??false)===true];
            if (isset($in['modules'])) {
                if (!is_array($in['modules'])) throw new Fault(422,'خيارات الوحدات غير صالحة.');
                $setup['modules']=moduleChoices($in['modules'],['customers'=>false,'suppliers'=>false]);
            }
            $db=new Database($c);$tables=$db->all('SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type=\'BASE TABLE\'');
            $actual=array_column($tables,'name');$expected=array_keys(MRASIM_ENTITIES);sort($actual);sort($expected);
            if($actual!==$expected||count($actual)!==21)throw new Fault(503,'Prepared 21-table schema required');
            $existing=$db->one("SELECT * FROM org_units WHERE unit_kind='ORG'");
            if($existing){
                $record=$db->one("SELECT event_details FROM audit_events WHERE org_id=? AND result_code='CLOUD_BOOTSTRAPPED' AND event_kind='MIGRATION_EVENT'",[bytes($existing['id'])]);
                $u=$db->one('SELECT * FROM users WHERE email_normalized=?',[$owner['email']]);
                $b=$db->one("SELECT * FROM org_units WHERE org_id=? AND unit_kind='BRANCH' AND unit_code='MAIN'",[bytes($existing['id'])]);
                if((isset($setup['modules']) && moduleFlags($existing)!==$setup['modules'])||!$record||unpackJson($record['event_details'])['request_id']!==$rid||!$u||$u['state']!=='ACTIVE'||!authPasswordMatches($db,$u,$owner['password'])||$existing['display_name']!==$name||!$b||$b['display_name']!==$branch||$u['display_name']!==$owner['name'])throw new Fault(409,'Cloud already initialized; existing data unchanged');
                migrationAssertActive($db);
                return self::result($existing,$b);
            }
            foreach($expected as $table)if($db->pdo->query('SELECT 1 FROM '.$table.' LIMIT 1')->fetchColumn()!==false)throw new Fault(409,'Database is not empty');
            return $db->tx(null,function()use($db,$owner,$name,$setup,$url,$rid){
                $id=initializeMrasim($db,$owner,$name,false,$setup);$org=requireId($id['id']);
                $b=$db->one("SELECT * FROM org_units WHERE org_id=? AND unit_kind='BRANCH' AND unit_code='MAIN'",[bytes($org)]);
                $plan=['revision'=>1,'active_mode'=>'CLOUD','requested_mode'=>'CLOUD','status'=>'ACTIVE','cloud_url'=>$url,'sync_seconds'=>60];
                audit($db,'MIGRATION_EVENT',$org,$org,'setup:cloud',$plan,['result_code'=>'DEPLOYMENT_PLAN','reason_code'=>'0000000001']);
                audit($db,'MIGRATION_EVENT',$org,$b['id'],'setup:cloud',['request_id'=>$rid],['result_code'=>'CLOUD_BOOTSTRAPPED']);
                return self::result($db->get('org_units',$org),$b);
            });
        }finally{flock($lock,LOCK_UN);fclose($lock);}
    }
    private static function result(array $org,array $branch):array{
        return ['version'=>1,'org_id'=>hex($org['id']),'org_name'=>$org['display_name'],'unit_id'=>hex($org['id']),'unit_name'=>$org['display_name'],'unit_kind'=>'ORG','first_branch_id'=>hex($branch['id']),'mode'=>'CLOUD','scope'=>'CONNECTED_WORKSTATION','login_required'=>true];
    }
}
