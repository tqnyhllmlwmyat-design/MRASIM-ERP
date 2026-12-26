<?php
declare(strict_types=1);
// Native release-only health check: exact local IP, pinned actual TLS leaf,
// installation CA and name verification, no insecure fallback or redirection.
ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);
if(PHP_OS_FAMILY!=='Windows'||PHP_SAPI!=='cli'||$argc!==1)exit(2);
$stream=null;
try{
 $root=realpath(getenv('LOCALAPPDATA').'/MRASIM');$storage=realpath((string)getenv('MRASIM_STORAGE'));
 if(!$root||!$storage||strcasecmp(dirname($storage),$root)!==0||strcasecmp(basename($storage),'storage')!==0)throw new RuntimeException();
 $read=static function(string $p,int $max=32768):string{if(!is_file($p)||is_link($p)||filesize($p)>$max)throw new RuntimeException();$s=file_get_contents($p);if(!is_string($s)||$s==='')throw new RuntimeException();return $s;};
 foreach([$root.'/branch-seed.pending',$root.'/recovery.pending',$root.'/installation.json.pending',$root.'/server-cert.pending',$storage.'/branch-release-complete.json',$storage.'/.migration-quarantine'] as $blocked)if(file_exists($blocked)||is_link($blocked))throw new RuntimeException();
 $j=json_decode($read($storage.'/branch-release.json'),true,10,JSON_THROW_ON_ERROR);$profile=$read($root.'/installation.json');
 if(!is_array($j)||($j['profile_json']??null)!==$profile||($j['profile_sha256']??null)!==hash('sha256',$profile))throw new RuntimeException();
 $ip=$j['local_ip']??null;
 if(!is_string($ip)||!filter_var($ip,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4)||!preg_match('/\A(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)/',$ip))throw new RuntimeException();
 $caPath=$root.'/server-ca.crt';$ca=openssl_x509_read($read($caPath));$leaf=openssl_x509_read($read($root.'/server.crt'));
 if(!$ca||!$leaf||openssl_x509_verify($ca,$ca)!==1||openssl_x509_verify($leaf,$ca)!==1)throw new RuntimeException();
 $pin=openssl_x509_fingerprint($leaf,'sha256',true);if(!is_string($pin)||base64_encode($pin)!==($j['pin']??null))throw new RuntimeException();
 $context=stream_context_create(['ssl'=>['verify_peer'=>true,'verify_peer_name'=>true,'peer_name'=>$ip,'cafile'=>$caPath,'allow_self_signed'=>false,'capture_peer_cert'=>true,'SNI_enabled'=>false]]);
 $stream=@stream_socket_client('tls://'.$ip.':43790',$errno,$errstr,8,STREAM_CLIENT_CONNECT,$context);
 if(!is_resource($stream))throw new RuntimeException();
 $params=stream_context_get_params($stream);$actual=$params['options']['ssl']['peer_certificate']??null;
 if(!$actual||!hash_equals($pin,(string)openssl_x509_fingerprint($actual,'sha256',true)))throw new RuntimeException();
 stream_set_timeout($stream,8);$wire="GET /api.php?r=session HTTP/1.0\r\nHost: $ip:43790\r\nConnection: close\r\nAccept: application/json\r\n\r\n";
 if(fwrite($stream,$wire)!==strlen($wire))throw new RuntimeException();
 $response=stream_get_contents($stream,65537);$meta=stream_get_meta_data($stream);
 if(!is_string($response)||strlen($response)>65536||$meta['timed_out']||!str_contains($response,"\r\n\r\n"))throw new RuntimeException();
 [$head,$body]=explode("\r\n\r\n",$response,2);
 if(!preg_match('/\AHTTP\/1\.[01] 200(?: |\r\n)/',$head)||preg_match('/\r\nTransfer-Encoding:/i',$head))throw new RuntimeException();
 $result=json_decode($body,true,10,JSON_THROW_ON_ERROR);
 if(!is_array($result)||($result['ok']??null)!==true||($result['data']['org']['id']??null)!==($j['org']??null)||!array_key_exists('user',$result['data'])||$result['data']['user']!==null)throw new RuntimeException();
 echo 'BRANCH_RELEASE_LAN_VERIFIED'.PHP_EOL;exit(0);
}catch(Throwable $e){exit(1);}finally{if(is_resource($stream))fclose($stream);}
