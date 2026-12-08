<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||$argc!==2)exit(1);
$dir=$argv[1];if(!is_dir($dir))exit(2);
if(is_file($dir.'/server.crt')||is_file($dir.'/server.key')){fwrite(STDERR,"Certificate already exists; do not replace it automatically.\n");exit(3);}
$cfg=$dir.'/openssl.cnf';file_put_contents($cfg,"[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=MRASIM Local Server\n[v3]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:localhost,IP:127.0.0.1\n");
$options=['config'=>$cfg,'private_key_type'=>OPENSSL_KEYTYPE_RSA,'private_key_bits'=>3072,'digest_alg'=>'sha256','x509_extensions'=>'v3'];
$key=openssl_pkey_new($options);$csr=openssl_csr_new(['commonName'=>'MRASIM Local Server'],$key,$options);$cert=openssl_csr_sign($csr,null,$key,3650,$options,random_int(1,PHP_INT_MAX));
if(!$key||!$csr||!$cert||!openssl_pkey_export_to_file($key,$dir.'/server.key',null,$options)||!openssl_x509_export_to_file($cert,$dir.'/server.crt'))exit(4);
echo base64_encode(openssl_x509_fingerprint($cert,'sha256',true)).PHP_EOL;
