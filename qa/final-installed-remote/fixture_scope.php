<?php
declare(strict_types=1);
// QA fixture runtime plumbing only. No product code or actual customer data here.
function qaNorm(string $p):string{return rtrim(str_replace('\\','/',$p),'/');}
function qaUnder(string $p,string $base):bool{
 $p=qaNorm($p);$base=qaNorm($base);if(PHP_OS_FAMILY==='Windows'){$p=strtolower($p);$base=strtolower($base);}
 return str_starts_with($p,$base.'/');
}
function qaInstalled():string{
 $p=getenv('QA_INSTALLED_ROOT');$expected=qaNorm((string)getenv('ProgramFiles')).'/MRASIM';
 if(PHP_OS_FAMILY!=='Windows'||!is_string($p)||strtolower(qaNorm($p))!==strtolower($expected)||!is_dir($p)||is_link($p))throw new RuntimeException('Exact installed Windows root required.');
 foreach(['/app/Core.php','/sync/BranchIntentSchema.php','/public/index.php','/runtime/php/php.exe'] as $f)if(!is_file($p.$f))throw new RuntimeException('Installed product file absent.');
 return qaNorm($p);
}
function qaPrivate():string{
 $p=getenv('QA_REMOTE_PRIVATE_ROOT');$parent=getenv('RUNNER_TEMP');
 if(!is_string($p)||!is_string($parent)||!is_dir($p)||is_link($p)||!qaUnder($p,$parent)||!str_starts_with(basename(qaNorm($p)),'mrasim-installed-remote-'))throw new RuntimeException('Private exact disposable fixture root required.');
 return qaNorm($p);
}
function qaConfig(string $port,string $path):array{
 if(!in_array($port,['44306','44307'],true)||!qaUnder($path,qaPrivate()))throw new RuntimeException('Disposable MySQL scope required.');
 $pw=getenv('SYNC_QA_PASSWORD');if(!is_string($pw)||strlen($pw)<24)throw new RuntimeException('Private fixture credential required.');
 if(!is_dir($path)&&!mkdir($path,0700,true))throw new RuntimeException('Private fixture storage unavailable.');
 return ['db_dsn'=>"mysql:host=127.0.0.1;port=$port;dbname=transport;charset=utf8mb4",'db_user'=>'qa','db_password'=>$pw,'secret'=>bin2hex(random_bytes(32)),'storage'=>qaNorm($path)];
}
function qaManifest(string $env,string $name):string{
 $p=getenv($env);$expected=qaPrivate().'/'.$name;
 if(!is_string($p)||qaNorm($p)!==$expected||file_exists($p)||is_link($p))throw new RuntimeException('Private new exact fixture manifest required.');
 return $expected;
}
function qaSchema(Database $db):void{
 $db->install();BranchIntentSchema::ensure($db);
 if(BranchIntentSchema::status($db)!=='CURRENT'||count(MRASIM_ENTITIES)!==21||count(BranchIntentStore::tableNames())!==3)throw new RuntimeException('Exact fixture 21+3 schema required.');
}
function qaCreateTls(string $dir):void{
 if(!is_dir($dir)&&!mkdir($dir,0700,true))throw new RuntimeException('TLS fixture directory unavailable.');
 $cfg=$dir.'/openssl.cnf';
 file_put_contents($cfg,"[req]\ndistinguished_name=dn\n[dn]\n[fixture_ext]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign,cRLSign\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:localhost\n");
 $opts=['config'=>$cfg,'private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA,'digest_alg'=>'sha256','req_extensions'=>'fixture_ext','x509_extensions'=>'fixture_ext'];
 $key=openssl_pkey_new($opts);if($key===false)throw new RuntimeException('Synthetic TLS key failed.');
 $csr=openssl_csr_new(['commonName'=>'localhost'],$key,$opts);$cert=$csr===false?false:openssl_csr_sign($csr,null,$key,1,$opts);
 if($cert===false||!openssl_pkey_export($key,$pem,null,$opts)||!openssl_x509_export($cert,$crt))throw new RuntimeException('Synthetic TLS certificate failed.');
 file_put_contents($dir.'/key.pem',$pem);file_put_contents($dir.'/cert.pem',$crt);sodium_memzero($pem);
}
function qaStartTls(string $dir):array{
 if(!qaUnder($dir,qaPrivate()))throw new RuntimeException('Private TLS fixture root required.');
 qaCreateTls($dir);$python=getenv('QA_REMOTE_PYTHON');if(!is_string($python)||!is_file($python))throw new RuntimeException('QA Python unavailable.');
 $proc=proc_open([$python,__DIR__.'/tls_relay.py',$dir,__DIR__.'/tls_worker.php'],[0=>['pipe','r'],1=>['file',$dir.'/peer.out','a'],2=>['file',$dir.'/peer.err','a']],$pipes);
 if(!is_resource($proc))throw new RuntimeException('Synthetic TLS peer unavailable.');
 register_shutdown_function(static function()use($proc){if(is_resource($proc)){proc_terminate($proc);proc_close($proc);}});
 fclose($pipes[0]);for($i=0;$i<200&&!is_file($dir.'/port');$i++)usleep(50000);
 if(!is_file($dir.'/port'))throw new RuntimeException('Synthetic TLS peer not ready.');
 $port=trim((string)file_get_contents($dir.'/port'));if(!ctype_digit($port)||(int)$port<1024||(int)$port>65535)throw new RuntimeException('Invalid synthetic TLS peer port.');
 return ['endpoint'=>'https://localhost:'.$port.'/branch-sync.php','pem'=>file_get_contents($dir.'/cert.pem')];
}
function qaWaitManifest(string $manifest):never{
 // Private fixture process holds signed TLS peer alive; browser actions are separate.
 if(session_status()===PHP_SESSION_ACTIVE)session_write_close();
 if(ob_get_level())ob_end_flush();
 $stop=$manifest.'.stop';$end=time()+1300;
 while(time()<$end&&!is_file($stop))usleep(250000);
 if(!is_file($stop))throw new RuntimeException('Remote fixture timed out.');
 echo "PASS disposable fixture stopped\n";exit;
}
