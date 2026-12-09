<?php
declare(strict_types=1);
require_once __DIR__.'/MigrationControl.php';
require_once __DIR__.'/MobileConnectionProfile.php';

final class HybridGateway {
    public static function load(string $storage,string $name):?array{
        $p=$storage.'/'.$name;
        if(!file_exists($p)&&!is_link($p))return null;
        if(!is_file($p)||is_link($p)||filesize($p)>65536)throw new Fault(503,'Invalid private gateway configuration');
        $c=json_decode(file_get_contents($p),true,10,JSON_THROW_ON_ERROR);
        if(!is_array($c)||!is_string($c['token']??null)||!preg_match('/\A[a-f0-9]{64}\z/D',$c['token'])||!is_string($c['org']??null)||!preg_match('/\A[a-f0-9]{32}\z/D',$c['org']))throw new Fault(503,'Invalid gateway identity');
        return $c;
    }
    public static function tls(array $config):bool{
        return (!empty($_SERVER['HTTPS'])&&strtolower((string)$_SERVER['HTTPS'])!=='off')||
            (!empty($config['trust_proxy'])&&strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO']??''))==='https');
    }
    private static function mac(string $token,string $method,string $path,string $body,string $stamp,string $nonce,string $cookie,string $csrf):string{
        return hash_hmac('sha256',implode("\n",['MRASIM-HYBRID-1',$method,$path,hash('sha256',$body),$stamp,$nonce,hash('sha256',$cookie),$csrf]),hex2bin($token));
    }
    public static function open(array $c,string $path,string $method,string $body='',string $cookie='',string $csrf=''){
        $origin=MobileConnectionProfile::endpoint($c['origin']??'');
        if(!is_string($c['pin']??null)||!preg_match('/\A[a-f0-9]{64}\z/D',$c['pin']))throw new Fault(503,'Invalid origin pin');
        if(!preg_match('~\A(?:api|print|hybrid-proof|enroll)\.php(?:\?[^\r\n#]*)?\z~D',$path)||strlen($path)>16384)throw new Fault(422,'Invalid relay route');
        if(!in_array($method,['GET','POST'],true)||strlen($body)>12000000)throw new Fault(422,'Invalid relay method/body');
        if($cookie!==''&&!preg_match('/\Amrasim_session=[a-zA-Z0-9,-]{16,256}\z/D',$cookie))throw new Fault(422,'Invalid session cookie');
        if($csrf!==''&&!preg_match('/\A[a-f0-9]{64}\z/D',$csrf))throw new Fault(422,'Invalid CSRF value');
        $stamp=(string)time();$nonce=bin2hex(random_bytes(16));
        $mac=self::mac($c['token'],$method,$path,$body,$stamp,$nonce,$cookie,$csrf);
        $headers=["Accept: */*","Connection: close","X-Mrasim-Relay: $stamp.$nonce.$mac"];
        if($method==='POST')$headers[]='Content-Type: application/json';
        if($cookie!=='')$headers[]='Cookie: '.$cookie;
        if($csrf!=='')$headers[]='X-CSRF-Token: '.$csrf;
        $ssl=['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false,'peer_fingerprint'=>['sha256'=>$c['pin']]];
        if(isset($c['ca_file'])){
            if(!is_string($c['ca_file'])||!is_file($c['ca_file'])||is_link($c['ca_file']))throw new Fault(503,'Missing origin CA');
            $ssl['cafile']=$c['ca_file'];
        }
        $ctx=stream_context_create(['ssl'=>$ssl,'http'=>['method'=>$method,'header'=>implode("\r\n",$headers)."\r\n",'content'=>$body,'timeout'=>15,'ignore_errors'=>true,'follow_location'=>0,'max_redirects'=>0]]);
        $r=@fopen($origin.$path,'rb',false,$ctx);
        if(!$r)throw new Fault(503,'الخادم المحلي غير متصل؛ لم يتم تأكيد أي عملية.');
        $meta=stream_get_meta_data($r);$headers=$meta['wrapper_data']??[];
        if(!preg_match('~\AHTTP/\d(?:\.\d)? ([1-5]\d\d)(?: |$)~',$headers[0]??'',$m)||((int)$m[1]>=300&&(int)$m[1]<400)){fclose($r);throw new Fault(502,'Invalid gateway response');}
        return [$r,(int)$m[1],$headers];
    }
    public static function requestBody():string{
        if((int)($_SERVER['CONTENT_LENGTH']??0)>12000000)throw new Fault(413,'Request too large');
        $s=file_get_contents('php://input',false,null,0,12000001);
        if(!is_string($s)||strlen($s)>12000000)throw new Fault(413,'Request too large');
        return $s;
    }
    private static function requestCookie():string{
        $v=$_COOKIE['mrasim_session']??'';
        if(!is_string($v)||($v!==''&&!preg_match('/\A[a-zA-Z0-9,-]{16,256}\z/D',$v)))throw new Fault(422,'Invalid session cookie');
        return $v===''?'':'mrasim_session='.$v;
    }
    public static function requestPath(string $script):string{
        $q=(string)($_SERVER['QUERY_STRING']??'');
        if(strlen($q)>16000||preg_match('/[\r\n#]/',$q))throw new Fault(422,'Invalid query');
        return $script.($q===''?'':'?'.$q);
    }
    public static function authenticateOrigin(array $config,string $script,bool $proof=false):?array{
        $header=$_SERVER['HTTP_X_MRASIM_RELAY']??null;
        if($header===null&&!$proof)return null;
        if(!self::tls($config)||!is_string($header)||!preg_match('/\A(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})\z/D',$header,$m)||abs(time()-(int)$m[1])>60)throw new Fault(403,'Invalid relay authentication');
        $c=self::load($config['storage'],'hybrid-origin.json');
        if(!$c||file_exists($config['storage'].'/.migration-quarantine'))throw new Fault(503,'Origin unavailable');
        $method=(string)($_SERVER['REQUEST_METHOD']??'GET');$body=$method==='POST'?self::requestBody():'';
        $csrf=(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'');
        if(!hash_equals(self::mac($c['token'],$method,self::requestPath($script),$body,$m[1],$m[2],self::requestCookie(),$csrf),$m[3]))throw new Fault(403,'Invalid relay signature');
        $db=new Database($config);migrationAssertActive($db);$org=migrationRoot($db)['id'];
        if(hex($org)!==$c['org'])throw new Fault(403,'Origin organization mismatch');
        $plan=migrationPlan($db,$org);
        if($proof){
            if($plan['requested_mode']!=='HYBRID'&&$plan['active_mode']!=='HYBRID')throw new Fault(409,'No hybrid plan');
        }elseif($plan['active_mode']!=='HYBRID'||$plan['status']!=='ACTIVE'){
            throw new Fault(503,'Hybrid relay not active');
        }
        return ['org'=>$c['org'],'revision'=>$plan['revision'],'active_mode'=>$plan['active_mode'],'requested_mode'=>$plan['requested_mode']];
    }
    public static function forwardIfConfigured(array $config,string $script):void{
        $c=self::load($config['storage'],'hybrid-gateway.json');
        if(!$c){self::authenticateOrigin($config,$script);return;}
        // A cloud relay is never a second writer. The local application alone
        // executes the original business action, authentication and audit path.
        if(!file_exists($config['storage'].'/.migration-quarantine')||!self::tls($config)||isset($_SERVER['HTTP_X_MRASIM_RELAY']))throw new Fault(503,'Hybrid gateway not available');
        $method=(string)($_SERVER['REQUEST_METHOD']??'GET');
        if($script==='enroll.php'&&$method!=='POST')throw new Fault(405,'Method not allowed');
        if($script==='print.php'&&$method!=='GET')throw new Fault(405,'Method not allowed');
        if($script==='api.php'&&$method==='POST'&&($_GET['r']??null)!=='action')throw new Fault(405,'Method not allowed');
        $body=$method==='POST'?self::requestBody():'';
        [$r,$status,$headers]=self::open($c,self::requestPath($script),$method,$body,self::requestCookie(),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??''));
        try{
            http_response_code($status);
            header('Cache-Control: private, no-store');
            foreach(array_slice($headers,1) as $h){
                if(!is_string($h)||preg_match('/[\r\n]/',$h))continue;
                if(preg_match('/\A(?:Content-Type|Content-Disposition|Content-Length): /i',$h))header($h,true);
                elseif(preg_match('/\ASet-Cookie: mrasim_session=[a-zA-Z0-9,-]*;/i',$h)&&stripos($h,'; secure')!==false&&stripos($h,'; httponly')!==false&&stripos($h,'domain=')===false)header($h,false);
            }
            fpassthru($r);
        }finally{fclose($r);}
        exit;
    }
}
