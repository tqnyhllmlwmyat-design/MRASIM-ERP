<?php
declare(strict_types=1);
require_once __DIR__.'/../app/Core.php';

/** Per-booking guest contact encryption for the pinned authorized recipient.
 * Sender decrypts with its own app key; receiver re-encrypts with its own key.
 * No shared application key, auth secret, or plaintext is put in the outbox.
 * The containing change batch must also be signed and authority-verified. */
final class BranchContactSeal
{
    private static function fields(array $v,array $expected):void{
        $keys=array_keys($v);sort($keys);sort($expected);
        if($keys!==$expected)throw new InvalidArgumentException('Unexpected sealed contact fields');
    }
    private static function context(array $context):array{
        self::fields($context,['org','sender','recipient','partition','booking_id','epoch','version']);
        $out=[];
        foreach(['org','sender','recipient','partition','booking_id'] as $field){
            $v=$context[$field];
            if(!is_string($v)||!preg_match('/\A[a-f0-9]{32}\z/D',$v))throw new InvalidArgumentException('Invalid protected context');
            $out[$field]=$v;
        }
        foreach(['epoch','version'] as $field){
            $v=$context[$field];
            if(!is_int($v)||$v<1||$v>2147483647)throw new InvalidArgumentException('Invalid protected context version');
            $out[$field]=$v;
        }
        if($out['sender']===$out['recipient']||$out['org']===$out['partition'])throw new InvalidArgumentException('Invalid protected branch context');
        return $out;
    }
    private static function contact(mixed $value):array{
        if(!is_array($value))throw new InvalidArgumentException('Invalid booking contact');
        self::fields($value,['name','phone','email']);
        $out=[];
        foreach(['name'=>160,'phone'=>48,'email'=>254] as $field=>$limit){
            if(!is_string($value[$field]))throw new InvalidArgumentException('Invalid booking contact text');
            try{$v=label($value[$field],$limit,false);}catch(Throwable $e){throw new InvalidArgumentException('Invalid booking contact text');}
            if($v!==$value[$field])throw new InvalidArgumentException('Noncanonical contact text');
            $out[$field]=$v;
        }
        if($out['email']!==''&&!filter_var($out['email'],FILTER_VALIDATE_EMAIL))throw new InvalidArgumentException('Invalid booking contact email');
        return $out;
    }
    private static function decoded(string $raw):array{
        try{$v=json_decode($raw,true,12,JSON_THROW_ON_ERROR);}
        catch(JsonException $e){throw new InvalidArgumentException('Invalid protected JSON');}
        if(!is_array($v)||packJson($v)!==$raw)throw new InvalidArgumentException('Noncanonical protected JSON');
        return $v;
    }
    public static function seal(?string $localCipher,array $sourceConfig,string $pinnedRecipient,array $context):?string{
        $ctx=self::context($context);
        if(strlen($pinnedRecipient)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new InvalidArgumentException('Invalid recipient key');
        if($localCipher===null)return null;
        if(strlen($localCipher)>8192)throw new InvalidArgumentException('Protected contact too large');
        $plain=null;$payload=null;
        try{
            $plain=decryptLocal($sourceConfig,$localCipher);
            $contact=self::contact(self::decoded($plain));
            $payload=packJson(['v'=>1,'purpose'=>'MRASIM_BOOKING_GUEST_CONTACT','context'=>$ctx,'contact'=>$contact]);
            $public=sodium_crypto_sign_ed25519_pk_to_curve25519($pinnedRecipient);
            return base64_encode(sodium_crypto_box_seal($payload,$public));
        }catch(Throwable $e){
            throw new InvalidArgumentException('Protected booking contact could not be sealed');
        }finally{
            if(is_string($plain))sodium_memzero($plain);
            if(is_string($payload))sodium_memzero($payload);
        }
    }
    public static function open(?string $sealed,array $targetConfig,string $recipientSecret,array $context):?string{
        $ctx=self::context($context);
        if(strlen($recipientSecret)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new InvalidArgumentException('Invalid recipient identity');
        if($sealed===null)return null;
        if(strlen($sealed)>16384||($cipher=base64_decode($sealed,true))===false||base64_encode($cipher)!==$sealed)
            throw new InvalidArgumentException('Invalid sealed contact encoding');
        $private=null;$pair=null;$plain=null;$contactJson=null;
        try{
            $private=sodium_crypto_sign_ed25519_sk_to_curve25519($recipientSecret);
            $public=sodium_crypto_sign_ed25519_pk_to_curve25519(sodium_crypto_sign_publickey_from_secretkey($recipientSecret));
            $pair=sodium_crypto_box_keypair_from_secretkey_and_publickey($private,$public);
            $plain=sodium_crypto_box_seal_open($cipher,$pair);
            if(!is_string($plain))throw new InvalidArgumentException('Wrong recipient or modified sealed contact');
            $v=self::decoded($plain);
            self::fields($v,['v','purpose','context','contact']);
            if($v['v']!==1||$v['purpose']!=='MRASIM_BOOKING_GUEST_CONTACT'||!is_array($v['context'])||self::context($v['context'])!==$ctx)
                throw new InvalidArgumentException('Protected contact context mismatch');
            $contactJson=packJson(self::contact($v['contact']));
            return encryptLocal($targetConfig,$contactJson);
        }catch(Throwable $e){
            throw new InvalidArgumentException('Protected booking contact could not be authenticated');
        }finally{
            foreach(['private','pair','plain','contactJson'] as $key)if(is_string($$key))sodium_memzero($$key);
        }
    }
}
