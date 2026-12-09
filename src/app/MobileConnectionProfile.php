<?php
declare(strict_types=1);
require_once __DIR__.'/Core.php';
final class MobileConnectionProfile {
    public static function endpoint(string $url):string{
        $p=parse_url($url);
        if(!$p||($p['scheme']??null)!=='https'||!isset($p['host'])||!preg_match('/\A[a-zA-Z0-9.-]+\z/D',$p['host'])||isset($p['user'])||isset($p['pass'])||isset($p['query'])||isset($p['fragment'])||preg_match('/[\x00-\x20\\\\%]/',$url)||preg_match('~(?:^|/)\.\.?(?:/|$)~',$p['path']??''))throw new RuntimeException('Invalid HTTPS endpoint');
        return rtrim($url,'/').'/';
    }
    public static function sign(string $org,int $revision,string $mode,string $endpoint,string $certFile,string $keyFile,?string $localEndpoint=null):array{
        if(!preg_match('/\A[a-f0-9]{32}\z/D',$org)||$revision<1||!in_array($mode,['LOCAL','CLOUD','HYBRID'],true))throw new RuntimeException('Invalid active connection profile');
        $url=self::endpoint($endpoint);
        $cert=openssl_x509_read(file_get_contents($certFile));$key=openssl_pkey_get_private(file_get_contents($keyFile));
        if(!$cert||!$key||!openssl_x509_check_private_key($cert,$key))throw new RuntimeException('Certificate/key mismatch');
        if((openssl_pkey_get_details($key)['type']??null)!==OPENSSL_KEYTYPE_RSA)throw new RuntimeException('RSA profile signing key required');
        if(!openssl_x509_export($cert,$pem))throw new RuntimeException('Certificate export failed');
        $der=base64_decode(preg_replace('/-----[^-]+-----|\s+/','',$pem),true);
        if($der===false)throw new RuntimeException('Invalid certificate');
        $payload=['v'=>1,'org'=>$org,'revision'=>$revision,'mode'=>$mode,'endpoint'=>$url];
        if($mode==='HYBRID')$payload['local_endpoint']=self::endpoint($localEndpoint??'');
        $body=packJson($payload);
        if(!openssl_sign($body,$signature,$key,OPENSSL_ALGO_SHA256))throw new RuntimeException('Signing failed');
        return ['body'=>base64_encode($body),'signature'=>base64_encode($signature),'certificate'=>base64_encode($der)];
    }
    public static function verify(array $wire,string $pin,string $org):array{
        foreach(['body','signature','certificate'] as $field)if(!is_string($wire[$field]??null)||strlen($wire[$field])>16384)throw new RuntimeException('Invalid profile envelope');
        $body=base64_decode($wire['body'],true);$sig=base64_decode($wire['signature'],true);$cert=base64_decode($wire['certificate'],true);
        if($body===false||$sig===false||$cert===false||!hash_equals($pin,hash('sha256',$cert,true)))throw new RuntimeException('Untrusted signing certificate');
        $pem="-----BEGIN CERTIFICATE-----\n".chunk_split(base64_encode($cert),64,"\n")."-----END CERTIFICATE-----\n";
        if(openssl_verify($body,$sig,$pem,OPENSSL_ALGO_SHA256)!==1)throw new RuntimeException('Invalid profile signature');
        $p=json_decode($body,true,8,JSON_THROW_ON_ERROR);
        if(($p['v']??null)!==1||($p['org']??null)!==$org||!is_int($p['revision']??null)||$p['revision']<1||!in_array($p['mode']??null,['LOCAL','CLOUD','HYBRID'],true)||self::endpoint($p['endpoint']??'')!==$p['endpoint'])throw new RuntimeException('Invalid profile payload');
        if($p['mode']==='HYBRID'&&self::endpoint($p['local_endpoint']??'')!==$p['local_endpoint'])throw new RuntimeException('Invalid hybrid local endpoint');
        return $p;
    }
}
