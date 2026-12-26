<?php
declare(strict_types=1);
/** Fresh-install only local server TLS identity.
 * The installation CA private key exists in process memory solely for signing
 * the initial leaf; only its public cert is written. Any rotation requires
 * controlled new TLS identity and peer re-enrollment, never an automatic re-pin.
 */
if(PHP_SAPI!=='cli'||$argc<2||$argc>18)exit(1);
umask(0077);
function tlsPrivateAddress(string $ip):bool{
    if(!preg_match('/\A(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}\z/D',$ip)||!filter_var($ip,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4))return false;
    [$a,$b]=array_map('intval',explode('.',$ip));
    return $a===10||($a===172&&$b>=16&&$b<=31)||($a===192&&$b===168);
}
function tlsPresent(string $path):bool{return file_exists($path)||is_link($path);}
function tlsRegular(string $path):bool{return is_file($path)&&!is_link($path);}
function tlsWrite(string $path,string $bytes):void{
    $f=@fopen($path,'xb');
    if($f===false)throw new RuntimeException('Exclusive TLS identity write failed.');
    try{
        if(PHP_OS_FAMILY!=='Windows'&&!@chmod($path,0600))throw new RuntimeException('Private TLS file permissions failed.');
        if(fwrite($f,$bytes)!==strlen($bytes)||!fflush($f)||!fsync($f))throw new RuntimeException('TLS identity write incomplete.');
    }finally{fclose($f);}
}
function tlsExisting(string $dir):?string{
    $leafPath=$dir.'/server.crt';$keyPath=$dir.'/server.key';$caPath=$dir.'/server-ca.crt';
    if(tlsPresent($dir.'/server-cert.pending'))throw new RuntimeException('Interrupted TLS identity publication; repair explicitly.');
    if(!tlsPresent($leafPath)&&!tlsPresent($keyPath)&&!tlsPresent($caPath))return null;
    if(!tlsRegular($leafPath)||!tlsRegular($keyPath)||(tlsPresent($caPath)&&!tlsRegular($caPath)))throw new RuntimeException('Incomplete or unsafe TLS identity; refusing replacement.');
    $leaf=@openssl_x509_read((string)@file_get_contents($leafPath));$key=@openssl_pkey_get_private((string)@file_get_contents($keyPath));
    if(!$leaf||!$key||!openssl_x509_check_private_key($leaf,$key))throw new RuntimeException('TLS certificate and key mismatch.');
    if(tlsPresent($caPath)){
        $ca=@openssl_x509_read((string)@file_get_contents($caPath));
        if(!$ca||openssl_x509_verify($ca,$ca)!==1||openssl_x509_verify($leaf,$ca)!==1)throw new RuntimeException('TLS certificate CA mismatch.');
    }elseif(openssl_x509_verify($leaf,$leaf)!==1){
        throw new RuntimeException('Signed TLS leaf has no issuing CA; refusing replacement.');
    }
    return base64_encode(openssl_x509_fingerprint($leaf,'sha256',true));
}
$cfg=null;
try{
    if(is_link($argv[1])||!is_dir($argv[1])||($dir=realpath($argv[1]))===false)throw new RuntimeException('Protected data directory unavailable.');
    // Existing identities (including legacy self-signed leaf) are validated
    // and retained exactly; the current network never changes their SANs.
    $existing=tlsExisting($dir);
    if($existing!==null){echo $existing.PHP_EOL;exit(0);}
    if(tlsPresent($dir.'/installation.json')||tlsPresent($dir.'/installation.json.pending'))throw new RuntimeException('Installed TLS identity missing; explicit recovery required.');
    $ips=[];
    foreach(array_slice($argv,2) as $ip){
        if(!tlsPrivateAddress($ip))throw new RuntimeException('Invalid private LAN address.');
        $ips[$ip]=true;
    }
    $ips=array_keys($ips);sort($ips,SORT_STRING);
    $sans=array_merge(['DNS:localhost','IP:127.0.0.1'],array_map(fn(string $v)=>'IP:'.$v,$ips));
    // This marker is acquired exclusively before generating or publishing
    // any keys. It persists on failure and blocks all subsequent starts.
    $pending=$dir.'/server-cert.pending';
    tlsWrite($pending,"TLS identity publication in progress.\n");
    $cfg=$dir.'/tls-config-'.bin2hex(random_bytes(16)).'.cnf';
    tlsWrite($cfg,"[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=MRASIM Local Server\n[issuer]\nbasicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n[leaf]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid:always,issuer\nsubjectAltName=".implode(',',$sans)."\n");
    $opts=['config'=>$cfg,'private_key_type'=>OPENSSL_KEYTYPE_RSA,'private_key_bits'=>3072,'digest_alg'=>'sha256'];
    $caKey=@openssl_pkey_new($opts);$leafKey=@openssl_pkey_new($opts);
    if(!$caKey||!$leafKey)throw new RuntimeException('TLS private key generation failed.');
    $caRequest=@openssl_csr_new(['commonName'=>'MRASIM Local Installation CA'],$caKey,$opts);
    $leafRequest=@openssl_csr_new(['commonName'=>'MRASIM Local Server'],$leafKey,$opts);
    if(!$caRequest||!$leafRequest)throw new RuntimeException('TLS certificate request failed.');
    $ca=@openssl_csr_sign($caRequest,null,$caKey,3652,$opts+['x509_extensions'=>'issuer'],random_int(1,PHP_INT_MAX));
    if(!$ca)throw new RuntimeException('TLS CA generation failed.');
    $leaf=@openssl_csr_sign($leafRequest,$ca,$caKey,3650,$opts+['x509_extensions'=>'leaf'],random_int(1,PHP_INT_MAX));
    unset($caKey,$caRequest);
    if(!$leaf||!openssl_x509_check_private_key($leaf,$leafKey)||openssl_x509_verify($ca,$ca)!==1||openssl_x509_verify($leaf,$ca)!==1)throw new RuntimeException('TLS identity integrity verification failed.');
    if(!@openssl_x509_export($ca,$caPem)||!@openssl_x509_export($leaf,$leafPem)||!@openssl_pkey_export($leafKey,$leafPemKey,null,$opts))throw new RuntimeException('TLS identity export failed.');
    $pin=base64_encode(openssl_x509_fingerprint($leaf,'sha256',true));
    tlsWrite($dir.'/server-ca.crt',$caPem);
    tlsWrite($dir.'/server.crt',$leafPem);
    tlsWrite($dir.'/server.key',$leafPemKey);
    unset($leafPemKey,$leafKey);
    if(!@unlink($cfg))throw new RuntimeException('TLS temporary configuration cleanup failed.');
    $cfg=null;
    if(!@unlink($pending))throw new RuntimeException('TLS identity publication incomplete.');
    echo $pin.PHP_EOL;
}catch(Throwable $e){
    // No key material or raw OpenSSL diagnostics in output.
    if($cfg!==null&&tlsRegular($cfg))@unlink($cfg);
    fwrite(STDERR,"TLS identity setup refused; existing or interrupted identities must be repaired explicitly.\n");
    exit(3);
}
