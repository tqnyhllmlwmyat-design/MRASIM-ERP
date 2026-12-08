<?php
declare(strict_types=1);
require_once __DIR__.'/BranchTransport.php';

/** Node secrets are provisioned by the server administrator, never via browser. */
final class TransportNetwork {
    private BranchTransport $transport;
    private array $peers=[];
    public function __construct(private Database $db){
        $file=$db->config['storage'].'/transport-node.json';
        if(!is_file($file)||is_link($file)||filesize($file)>131072)throw new RuntimeException('Node is not enrolled');
        $c=json_decode(file_get_contents($file),true,12,JSON_THROW_ON_ERROR);
        if(!is_array($c)||!is_array($c['peers']??null)||count($c['peers'])>64)throw new RuntimeException('Invalid peer configuration');
        $key=base64_decode($c['secret']??'',true);
        if($key===false||strlen($key)!==SODIUM_CRYPTO_SIGN_SECRETKEYBYTES)throw new RuntimeException('Invalid node identity');
        foreach(['org','node','branch'] as $name)if(!is_string($c[$name]??null)||!preg_match('/\A[a-f0-9]{32}\z/D',$c[$name]))throw new RuntimeException('Invalid node identifier');
        $public=[];
        foreach($c['peers'] as $id=>$p){
            if(!is_array($p)||!is_string($p['url']??null)||!is_string($p['pin']??null)||!preg_match('/\A[a-f0-9]{64}\z/D',$p['pin']))throw new RuntimeException('Invalid peer profile');
            $url=parse_url($p['url']);
            if(!$url||($url['scheme']??null)!=='https'||!isset($url['host'])||isset($url['user'])||isset($url['pass'])||isset($url['fragment'])||isset($url['query'])||!str_ends_with($url['path']??'','/sync.php')||preg_match('/[\x00-\x20\\\\]/',$p['url']))throw new RuntimeException('Peer must use explicit HTTPS sync endpoint');
            $pk=base64_decode($p['key']??'',true);
            if($pk===false||strlen($pk)!==SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES)throw new RuntimeException('Invalid peer signing key');
            $public[$id]=['key'=>$pk,'branch'=>$p['branch']??''];
            $this->peers[$id]=['url'=>$p['url'],'pin'=>$p['pin']];
            if(isset($p['ca'])){
                if(!is_string($p['ca'])||!preg_match('/\A[a-zA-Z0-9_-]+\.pem\z/D',$p['ca']))throw new RuntimeException('Invalid CA filename');
                $ca=$db->config['storage'].'/'.$p['ca'];
                if(!is_file($ca)||is_link($ca))throw new RuntimeException('Missing trusted peer CA');
                $this->peers[$id]['ca']=$ca;
            }
        }
        $this->transport=new BranchTransport($db,$c['org'],$c['node'],$c['branch'],$key,$public);
        sodium_memzero($key);unset($c);
    }
    public function queue(string $peer,string $request,array $payload):string{
        return $this->transport->enqueue($peer,$request,$payload);
    }
    public function accept(string $wire):string{return $this->transport->receive($wire);}
    public function pending():array{return $this->transport->pending();}
    private function recipient(string $wire):string{
        $f=json_decode($wire,true,12,JSON_THROW_ON_ERROR);
        $b=json_decode(base64_decode($f['body'],true),true,12,JSON_THROW_ON_ERROR);
        $id=$b['recipient']??'';
        if(!is_string($id)||!isset($this->peers[$id]))throw new RuntimeException('Unknown destination');
        return $id;
    }
    public function flush(int $limit=100):array{
        $delivered=0;$failed=0;
        foreach(array_slice($this->pending(),0,max(1,min(100,$limit))) as $wire){
            try{
                $peer=$this->peers[$this->recipient($wire)];
                // CA/hostname and explicit certificate SHA-256 pin. Redirects are never followed.
                $ssl=['verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false,'peer_fingerprint'=>['sha256'=>$peer['pin']]];
                if(isset($peer['ca']))$ssl['cafile']=$peer['ca'];
                $ctx=stream_context_create(['ssl'=>$ssl,'http'=>['method'=>'POST','header'=>"Content-Type: application/json\r\nAccept: application/json\r\nConnection: close\r\n",'content'=>$wire,'timeout'=>8,'ignore_errors'=>true,'follow_location'=>0,'max_redirects'=>0]]);
                $r=@fopen($peer['url'],'rb',false,$ctx);
                if(!$r)throw new RuntimeException('Transport unavailable');
                try{$meta=stream_get_meta_data($r);$receipt=stream_get_contents($r,32769);}finally{fclose($r);}
                $status=$meta['wrapper_data'][0]??'';
                if(!preg_match('~^HTTP/\d(?:\.\d)? 200(?: |$)~',$status)||!is_string($receipt)||strlen($receipt)>32768)throw new RuntimeException('Invalid remote receipt');
                $this->transport->acknowledge($receipt);$delivered++;
            }catch(Throwable $e){$failed++;}
        }
        return ['delivered'=>$delivered,'retry'=>$failed,'pending'=>count($this->pending()),'receipt_is_not_booking_approval'=>true];
    }
}
