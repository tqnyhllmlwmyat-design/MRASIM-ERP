"""Actual TLS network fixture for signed branch packets, not business UI acceptance."""
import os, subprocess, tempfile, ssl, socket, time, threading, json, hashlib, shutil, http.server, http.client
from pathlib import Path

def check(ok,label):
    if not ok:raise AssertionError(label)
    print("PASS",label,flush=True)
def cli(*args):
    p=subprocess.run(["php","src/sync/test-branch-batch-network-fixture.php",*map(str,args)],capture_output=True,text=True,timeout=60)
    if p.returncode:raise RuntimeError(p.stderr)
    return json.loads(p.stdout)
def wait(port):
    for _ in range(60):
        try:
            with socket.create_connection(("127.0.0.1",port),timeout=.5):return
        except OSError:time.sleep(.2)
    raise RuntimeError("backend not ready")
def cert(root):
    key=root/"key.pem";pem=root/"cert.pem"
    subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",str(key),"-out",str(pem)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    return pem,key,hashlib.sha256(ssl.PEM_cert_to_DER_cert(pem.read_text())).hexdigest()
class Proxy(http.server.ThreadingHTTPServer):
    allow_reuse_address=True
    drop_once=False
    count=0
    def __init__(self,addr,backend,certificate,key):
        super().__init__(addr,Handler);self.backend=backend
        c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);c.load_cert_chain(certificate,key);self.socket=c.wrap_socket(self.socket,server_side=True)
class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        self.server.count+=1
        body=self.rfile.read(int(self.headers.get("Content-Length","0")))
        conn=http.client.HTTPConnection("127.0.0.1",self.server.backend,timeout=15)
        try:
            conn.request("POST",self.path,body,{"Content-Type":"application/json","X-Forwarded-Proto":"https"})
            resp=conn.getresponse();data=resp.read()
            if self.server.drop_once:self.server.drop_once=False;self.close_connection=True;return
            self.send_response(resp.status);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
        finally:conn.close()
    def log_message(self,*args):pass
with tempfile.TemporaryDirectory(prefix="mrasim-branch-network-") as tmp:
    root=Path(tmp);pem,key,pin=cert(root);a=root/"a.json";b=root/"b.json"
    backend=19091;tls=19444
    cli("init",a,b,f"https://127.0.0.1:{tls}/branch-sync.php",pin,pem)
    env={**os.environ,"BRANCH_QA_RECEIVER":str(b)}
    proc=subprocess.Popen(["php","-S",f"127.0.0.1:{backend}","src/sync/test-branch-batch-network-fixture.php"],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    server=None
    try:
        wait(backend)
        check(cli("pending",a)["pending"]==1 and not cli("inspect",b)["exists"],"offline queue durable and receiving DB unchanged")
        check(cli("flush",a)["retry"]==1 and cli("pending",a)["pending"]==1,"offline peer leaves signed batch pending")
        server=Proxy(("127.0.0.1",tls),backend,pem,key);threading.Thread(target=server.serve_forever,daemon=True).start()
        saved=a.read_text();bad=json.loads(saved);bad["pin"]="0"*64;a.write_text(json.dumps(bad))
        check(cli("flush",a)["retry"]==1 and server.count==0,"wrong certificate pin blocks sending despite trusted CA")
        a.write_text(saved)
        wire=cli("packet",a)["wire"]
        conn=http.client.HTTPConnection("127.0.0.1",backend,timeout=10)
        conn.request("POST","/branch-sync.php",wire,{"Content-Type":"application/json"});resp=conn.getresponse();resp.read();conn.close()
        check(resp.status==403,"plaintext fixture endpoint rejects untrusted request")
        marker=root/".quarantine";marker.write_text("fixture")
        check(cli("flush",a)["retry"]==1 and not cli("inspect",b)["exists"],"quarantined receiver leaves batch pending")
        marker.unlink()
        server.drop_once=True
        lost=cli("flush",a); inspected=cli("inspect",b); pending=cli("pending",a)
        print("Lost receipt diagnostic",json.dumps({"delivery":lost,"destination":inspected,"source":pending}),flush=True)
        check(lost["retry"]==1 and inspected["applied"]==1 and pending["pending"]==1,"lost HTTPS receipt after actual commit leaves source pending")
        result=cli("flush",a)
        check(result["delivered"]==1 and result["pending"]==0 and cli("inspect",b)=={"exists":True,"applied":1,"version":1},"pinned TLS resends exact packet, once-only destination effect and verified receipt")
    finally:
        if server:server.shutdown();server.server_close()
        proc.terminate();proc.wait(timeout=10)
