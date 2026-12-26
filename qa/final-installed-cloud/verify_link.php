<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows'||getenv('GITHUB_ACTIONS')!=='true'||getenv('RUNNER_ENVIRONMENT')!=='github-hosted')exit(2);
try{
 $root=str_replace('\\','/',(string)$argv[1]);$expected=str_replace('\\','/',(string)getenv('ProgramFiles')).'/MRASIM';
 if(strtolower($root)!==strtolower($expected))throw new RuntimeException();
 require_once $root.'/app/Enrollment.php';
 $cfg=require $root.'/app/config.php';
 if($cfg['db_dsn']!=='mysql:host=127.0.0.1;port=44306;dbname=transport;charset=utf8mb4'||$cfg['base_url']!=='https://localhost')throw new RuntimeException();
 $in=json_decode(stream_get_contents(STDIN,2049),true,8,JSON_THROW_ON_ERROR);
 foreach(['org','branch'] as $k)if(!is_string($in[$k]??null)||!preg_match('/\A[a-f0-9]{32}\z/D',$in[$k]))throw new RuntimeException();
 if(!is_string($in['key']??null)||!preg_match('/\A[a-f0-9]{64}\z/D',$in['key']))throw new RuntimeException();
 $db=new Database($cfg);$digest=hash('sha256',$in['key']);
 $issued=hash('sha256',"MRASIM:enrollment:v1:issue:$digest",true);
 $redeemed=hash('sha256',"MRASIM:enrollment:v1:redeem:$digest",true);
 $a=$db->all("SELECT org_id,unit_id,result_code,event_details,entity_id FROM audit_events WHERE dedupe_key IN (?,?)",[bytes($issued),bytes($redeemed)]);
 if(count($a)!==2)throw new RuntimeException();
 $counts=['issued'=>0,'redeemed'=>0,'same_branch'=>true];
 foreach($a as $row){
  if(hex($row['org_id'])!==$in['org']||hex($row['unit_id'])!==$in['branch']||hex($row['entity_id'])!==$in['branch'])throw new RuntimeException();
  if($row['result_code']==='ENROLLMENT_ISSUED')$counts['issued']++;
  elseif($row['result_code']==='ENROLLMENT_REDEEMED')$counts['redeemed']++;
  else throw new RuntimeException();
 }
 if($counts['issued']!==1||$counts['redeemed']!==1)throw new RuntimeException();
 echo packJson($counts);
}catch(Throwable $e){fwrite(STDERR,"Read-only enrollment verification rejected.\n");exit(1);}
