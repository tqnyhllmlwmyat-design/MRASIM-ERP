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
  def log_message(self,*args):pass
  def do_GET(self):
   self.send_response(200);self.end_headers();self.wfile.write(b'FIXTURE TLS OK')
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
 context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(p/'cert.pem',p/'key.pem')
 server.socket=context.wrap_socket(server.socket,server_side=True)
 thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
 url='https://localhost:'+str(server.server_address[1])+'/'
 try:
  assert trust.stored()=='ABSENT'
  r=_run(['curl.exe','--noproxy','localhost','--fail','--silent',url]);assert r.returncode!=0
  trust.install();assert trust.stored()==trust.sha
  r=_run(['curl.exe','--noproxy','localhost','--fail','--silent',url]);assert r.returncode==0 and r.stdout=='FIXTURE TLS OK'
  r=_run(['powershell.exe','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;(Invoke-WebRequest -UseBasicParsing '"+url+"').Content"])
  assert r.returncode==0 and 'FIXTURE TLS OK' in r.stdout
  print('PASS actual generated fixture LocalMachine trust noninteractive, Schannel curl and native Windows PowerShell TLS verification')
 finally:
  try:
   trust.remove();assert trust.stored()=='ABSENT'
   r=_run(['curl.exe','--noproxy','localhost','--fail','--silent',url]);assert r.returncode!=0
   print('PASS exact generated root removed; live TLS host again untrusted, no permanent trust or product change')
  finally:server.shutdown();server.server_close()
