"""Targeted Windows-only actual synthetic trust regression, no app or installer."""
import http.server,os,pathlib,ssl,subprocess,tempfile,threading
from trust_fixture import FixtureTrust,_run
ROOT=pathlib.Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(dir=os.environ['RUNNER_TEMP'],prefix='mrasim-cloud-trust-') as name:
 p=pathlib.Path(name)
 r=_run(['php','-r','require $argv[1];qaCreateTls($argv[2]);',ROOT/'qa/final-installed-remote/fixture_scope.php',p])
 assert r.returncode==0
 trust=FixtureTrust(p/'cert.pem')
 class Handler(http.server.BaseHTTPRequestHandler):
  protocol_version='HTTP/1.1'
  def log_message(self,*args):pass
  def do_GET(self):
   body=b'FIXTURE TLS OK'
   self.send_response(200);self.send_header('Content-Length',str(len(body)));self.send_header('Content-Type','text/plain');self.end_headers();self.wfile.write(body);self.wfile.flush()
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
 context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(p/'cert.pem',p/'key.pem')
 server.socket=context.wrap_socket(server.socket,server_side=True)
 thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
 url='https://localhost:'+str(server.server_address[1])+'/'
 try:
  assert trust.stored()=='ABSENT'
  curl=str(pathlib.Path(os.environ['SystemRoot'])/'System32'/'curl.exe')
  for name in ('curl.exe',curl):
   v=_run([name,'-V']);print('TLS_BACKEND',name,v.stdout.splitlines()[0] if v.stdout else 'unavailable',flush=True)
  assert 'Schannel' in _run([curl,'-V']).stdout
  r=_run([curl,'--noproxy','localhost','--fail','--silent','--show-error',url]);assert r.returncode!=0
  trust.install();assert trust.stored()==trust.sha
  r=_run([curl,'--noproxy','localhost','--fail','--silent','--show-error',url]);print('SYSTEM_CURL_TLS',r.returncode,r.stderr[:400],flush=True);curl_ok=r.returncode==0 and r.stdout=='FIXTURE TLS OK'
  alternate=_run(['curl.exe','--noproxy','localhost','--fail','--silent','--show-error',url]);print('PATH_CURL_TLS',alternate.returncode,alternate.stderr[:400],flush=True)
  r=_run(['powershell.exe','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;(Invoke-WebRequest -UseBasicParsing '"+url+"').Content"])
  print('NATIVE_PS_TLS',r.returncode,r.stderr[:400],flush=True)
  wrong=_run([curl,'--noproxy','127.0.0.1','--fail','--silent','--show-error',url.replace('localhost','127.0.0.1')]);print('WRONG_HOST_TLS',wrong.returncode,wrong.stderr[:300],flush=True);assert wrong.returncode!=0
  assert curl_ok and r.returncode==0 and 'FIXTURE TLS OK' in r.stdout
  print('PASS actual generated fixture LocalMachine trust noninteractive, Schannel curl and native Windows PowerShell TLS verification')
 finally:
  try:
   trust.remove();assert trust.stored()=='ABSENT'
   r=_run([curl,'--noproxy','localhost','--fail','--silent','--show-error',url]);assert r.returncode!=0
   print('PASS exact generated root removed; live TLS host again untrusted, no permanent trust or product change')
  finally:server.shutdown();server.server_close()
