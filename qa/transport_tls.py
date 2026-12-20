import os, subprocess, tempfile, ssl, socket, time, threading, json, uuid, hashlib, shutil, http.server, urllib.request, urllib.error, http.client
from pathlib import Path

SYNC_PORTS=[int(os.getenv("SYNC_QA_PORT_A","33306")),int(os.getenv("SYNC_QA_PORT_B","33307"))]

def check(ok, name):
    if not ok: raise AssertionError(name)
    print("PASS",name,flush=True)

def cli(env, *args, body=None):
    p=subprocess.run(["php","src/bin/sync-node.php",*args],env=env,input=body,text=True,capture_output=True,timeout=45)
    if p.returncode: raise RuntimeError(p.stderr)
    return json.loads(p.stdout)

def make_cert(root):
    key=root/"key.pem"; cert=root/"cert.pem"
    subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",str(key),"-out",str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    der=ssl.PEM_cert_to_DER_cert(cert.read_text())
    return cert,key,hashlib.sha256(der).hexdigest()

class Proxy(http.server.ThreadingHTTPServer):
    allow_reuse_address=True
    drop_once=False
    def __init__(self,addr,backend,cert,key):
        super().__init__(addr,Handler)
        self.backend=backend
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(cert,key)
        self.socket=context.wrap_socket(self.socket,server_side=True)

class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body=self.rfile.read(int(self.headers.get("Content-Length","0")))
        conn=http.client.HTTPConnection("127.0.0.1",self.server.backend,timeout=15)
        try:
            conn.request("POST",self.path,body,{"Content-Type":"application/json","X-Forwarded-Proto":"https"})
            response=conn.getresponse(); data=response.read()
            if self.server.drop_once:
                self.server.drop_once=False;self.close_connection=True;return
            self.send_response(response.status);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
        finally:conn.close()
    def log_message(self,*args):pass

def wait(port):
    for _ in range(50):
        try:
            with socket.create_connection(("127.0.0.1",port),timeout=.5):return
        except OSError:time.sleep(.2)
    raise RuntimeError("Backend not ready")

with tempfile.TemporaryDirectory() as tmp:
    dirs=[Path(tmp)/"a",Path(tmp)/"b"]
    for d in dirs:d.mkdir(mode=0o700)
    certs=[make_cert(d) for d in dirs]
    for i in range(2):shutil.copyfile(certs[1-i][0],dirs[i]/"peer.pem")
    result=subprocess.run(["php","src/sync/test-network-config.php",str(dirs[0]),str(dirs[1]),certs[0][2],certs[1][2]],check=True,capture_output=True,text=True)
    conf=json.loads(result.stdout);envs=[]
    for i in range(2):
        envs.append({**os.environ,"MRASIM_STORAGE":str(dirs[i]),"MRASIM_DB_DSN":f"mysql:host=127.0.0.1;port={SYNC_PORTS[i]};dbname=transport;charset=utf8mb4","MRASIM_DB_USER":"qa","MRASIM_DB_PASSWORD":os.environ["SYNC_QA_PASSWORD"],"MRASIM_TRUST_PROXY":"1"})
    p=subprocess.Popen(["php","-S","127.0.0.1:18092","-t","src/public"],env=envs[1],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    server=None;thread=None
    try:
        wait(18092)
        payload={"resource_id":uuid.uuid4().hex,"start_utc":"2030-02-01T10:00:00Z","end_utc":"2030-02-01T12:00:00Z","origin_booking_id":uuid.uuid4().hex}
        queued=cli(envs[0],"enqueue",conf["nodes"][1],uuid.uuid4().hex,body=json.dumps(payload))
        check(cli(envs[0],"status")["pending"]==1,"signed message durably queued")
        check(cli(envs[0],"flush")["retry"]==1,"offline destination keeps request pending")
        server=Proxy(("127.0.0.1",18444),18092,certs[1][0],certs[1][1])
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        # Wrong certificate pin must not send the message, despite trusted CA.
        cfg=dirs[0]/"transport-node.json";saved=cfg.read_text()
        modified=json.loads(saved);modified["peers"][conf["nodes"][1]]["pin"]="0"*64;cfg.write_text(json.dumps(modified))
        check(cli(envs[0],"flush")["retry"]==1,"trusted CA with wrong certificate pin rejected")
        cfg.write_text(saved)
        server.drop_once=True
        check(cli(envs[0],"flush")["retry"]==1,"lost HTTPS receipt leaves request pending")
        result=cli(envs[0],"flush")
        check(result["delivered"]==1 and result["pending"]==0 and result["receipt_is_not_booking_approval"],"retry delivers over pinned HTTPS without duplicate approval")
        conn=http.client.HTTPConnection("127.0.0.1",18092,timeout=5)
        conn.request("POST","/sync.php",queued["wire"],{"Content-Type":"application/json"})
        check(conn.getresponse().status==403,"plaintext HTTP sync rejected")
        conn.close()
        marker=dirs[1]/".migration-quarantine";marker.write_text("QA")
        cli(envs[0],"enqueue",conf["nodes"][1],uuid.uuid4().hex,body=json.dumps(payload))
        check(cli(envs[0],"flush")["retry"]==1,"quarantined node rejects synchronization")
        marker.unlink()
        check(cli(envs[0],"flush")["delivered"]==1,"delivery resumes after QA quarantine cleared")
    finally:
        if server:server.shutdown();server.server_close()
        p.terminate();p.wait(timeout=10)
