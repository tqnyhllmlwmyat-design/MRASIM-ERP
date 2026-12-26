<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||PHP_OS_FAMILY!=='Windows'||getenv('GITHUB_ACTIONS')!=='true'||getenv('RUNNER_ENVIRONMENT')!=='github-hosted')exit(2);
try{
 $root=str_replace('\\','/',(string)$argv[1]);$expected=str_replace('\\','/',(string)getenv('ProgramFiles')).'/MRASIM';
 if(strtolower($root)!==strtolower($expected))throw new RuntimeException();
 require_once $root.'/app/CloudSetup.php';
 $cfg=require $root.'/app/config.php';
 $temp=strtolower(str_replace('\\','/',(string)getenv('RUNNER_TEMP'))).'/';
 if(!str_starts_with(strtolower($cfg['storage']),$temp)||$cfg['db_dsn']!=='mysql:host=127.0.0.1;port=44306;dbname=transport;charset=utf8mb4'||$cfg['base_url']!=='https://localhost'||$cfg['demo'])throw new RuntimeException();
 $in=json_decode(stream_get_contents(STDIN,8193),true,8,JSON_THROW_ON_ERROR);
 if(($in['endpoint']??null)!=='https://localhost/'||($in['name']??null)!=='MRASIM Cloud QA'||($in['branch']??null)!=='Cloud Branch QA'||($in['force_password']??null)!==false)throw new RuntimeException();
 // Disposable pre-existing org only; this is not a tested UI mutation or acceptance credit.
 $result=CloudSetup::create($cfg,$in);
 echo packJson($result);
}catch(Throwable $e){fwrite(STDERR,"Synthetic cloud preparation rejected.\n");exit(1);}
