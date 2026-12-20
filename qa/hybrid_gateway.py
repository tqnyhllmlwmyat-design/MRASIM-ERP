import os, subprocess, tempfile, ssl, socket, time, threading, json, uuid, hashlib, http.server, urllib.request, urllib.error, http.client, http.cookiejar
from pathlib import Path

SYNC_PORTS=[int(os.getenv("SYNC_QA_PORT_A","33306")),int(os.getenv("SYNC_QA_PORT_B","33307"))]

def check(ok, name):
    if not ok: raise AssertionError(name)
    print("PASS",name,flush=True)
def php(*args):
    p=subprocess.run(["php",*map(str,args)],text=True,capture_output=True,timeout=60)
    if p.returncode: raise RuntimeError(p.stderr)
    return json.loads(p.stdout)

class Proxy(http.server.ThreadingHTTPServer):
    allow_reuse_address=True
    def __init__(self,port,backend,cert,key):
        super().__init__(("127.0.0.1",port),Handler);self.backend=backend
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(cert,key)
        self.socket=context.wrap_socket(self.socket,server_side=True)
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):self.forward()
    def do_POST(self):self.forward()
    def forward(self):
        body=self.rfile.read(int(self.headers.get("Content-Length","0")))
        conn=http.client.HTTPConnection("127.0.0.1",self.server.backend,timeout=20)
        try:
            headers={"X-Forwarded-Proto":"https"}
            for k in ["Content-Type","X-CSRF-Token","Cookie","X-Mrasim-Relay"]:
                if self.headers.get(k):headers[k]=self.headers[k]
            conn.request(self.command,self.path,body,headers)
            res=conn.getresponse();data=res.read()
            self.send_response(res.status)
            for k,v in res.getheaders():
                if k.lower() in ("content-type","set-cookie","content-disposition"):self.send_header(k,v)
            self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
        finally:conn.close()
    def log_message(self,*args):pass
def start_proxy(port,backend,cert,key):
    p=Proxy(port,backend,cert,key);threading.Thread(target=p.serve_forever,daemon=True).start();return p
def stop_proxy(p):
    if p:p.shutdown();p.server_close()
def cert(root):
    key=root/"tls.key";crt=root/"tls.pem"
    subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",str(key),"-out",str(crt)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    return crt,key,hashlib.sha256(ssl.PEM_cert_to_DER_cert(crt.read_text())).hexdigest()
def wait(port):
    for _ in range(50):
        try:
            with socket.create_connection(("127.0.0.1",port),timeout=.5):return
        except OSError:time.sleep(.2)
    raise RuntimeError("Backend not ready")
class Client:
    def __init__(self,base,ca=None):
        self.base=base
        handlers=[urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())]
        if ca:handlers.append(urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=str(ca))))
        self.open=urllib.request.build_opener(*handlers)
        self.csrf=""
    def get(self,path,body=None):
        hdr={}
        if body is not None:hdr={"Content-Type":"application/json","X-CSRF-Token":self.csrf}
        req=urllib.request.Request(self.base+path,None if body is None else json.dumps(body).encode(),hdr)
        try:
            with self.open.open(req,timeout=25) as r:return r.status,json.loads(r.read())
        except urllib.error.HTTPError as e:return e.code,json.loads(e.read())
    def session(self):
        status,r=self.get("api.php?r=session")
        if status!=200:raise RuntimeError(f"session failed {status}: {r}")
        self.csrf=r["data"]["csrf"];return r["data"]
    def action(self,name,data):
        status,r=self.get("api.php?r=action",{"action":name,"data":data,"requestId":uuid.uuid4().hex})
        if status!=200 or not r.get("ok"):raise RuntimeError(f"{name}: {status} {r}")
        return r["data"]
    def login(self):
        self.session();self.action("auth.login",{"email":"migration-qa","password":"Synthetic-QA-Password-1986"});return self.session()
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp);dirs=[root/"local",root/"cloud"];configs=[]
    for i,d in enumerate(dirs):
        d.mkdir(mode=0o700)
        cfg={"storage":str(d),"db_dsn":f"mysql:host=127.0.0.1;port={SYNC_PORTS[i]};dbname=transport;charset=utf8mb4","db_user":"qa","db_password":os.environ["SYNC_QA_PASSWORD"]}
        path=root/f"{i}.json";path.write_text(json.dumps(cfg));path.chmod(0o600);configs.append(path)
    (dirs[0]/"app.key").write_text("a"*64);(dirs[0]/"files").mkdir()
    fixture=php("src/sync/test-hybrid-fixture.php","prepare")
    php("src/bin/migrate-initial.php","stage",*configs)
    certs=[cert(d) for d in dirs];ps=[];local=None;cloud=None
    try:
        for i in range(2):
            env={**os.environ,"MRASIM_STORAGE":str(dirs[i]),"MRASIM_DB_DSN":f"mysql:host=127.0.0.1;port={SYNC_PORTS[i]};dbname=transport;charset=utf8mb4","MRASIM_DB_USER":"qa","MRASIM_DB_PASSWORD":os.environ["SYNC_QA_PASSWORD"],"MRASIM_TRUST_PROXY":"1","MRASIM_PUBLIC_SLUG":"qa","MRASIM_MAIL_ENABLED":"0","MRASIM_DEMO":"0"}
            ps.append(subprocess.Popen(["php","-S",f"127.0.0.1:{18093+i}","-t","src/public"],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL));wait(18093+i)
        local=start_proxy(18445,18093,*certs[0][:2]);cloud=start_proxy(18446,18094,*certs[1][:2])
        remote=Client("https://127.0.0.1:18446/",certs[1][0])
        check(remote.get("api.php?r=session")[0]==503,"unverified cloud standby unavailable")
        r=php("src/bin/hybrid.php","enable",*configs,"https://127.0.0.1:18445/",certs[0][2],certs[0][0],certs[0][0],certs[0][1],"https://127.0.0.1:18445/")
        check(r["active_mode"]=="HYBRID" and r["cloud_database_quarantined"],"hybrid activation verifies pinned origin without second writer")
        check(remote.login()["user"] is not None,"owner authenticated through cloud relay using original local credentials")
        name="Hybrid QA branch";remote.action("branch.save",{"display_name":name,"unit_code":"HYBQA"})
        check(php("src/sync/test-hybrid-fixture.php","counts",name)=={"source":1,"target":0},"cloud business write executed only on local authority")
        worker=root/"worker.json";worker.write_text(json.dumps({"source_config":str(configs[0]),"target_config":str(configs[1])}));worker.chmod(0o600)
        check(php("src/bin/standby-worker.php","once",worker)["success"],"periodic standby worker refreshes verified business snapshot")
        check(php("src/sync/test-hybrid-fixture.php","counts",name)=={"source":1,"target":1},"cloud standby receives local business change")
        stop_proxy(local);local=None
        check(remote.get("api.php?r=session")[0]==503,"cloud rejects new operations while local origin unreachable")
        direct=Client("http://127.0.0.1:18093/")
        check(direct.login()["user"] is not None,"local operation continues while cloud origin tunnel unavailable")
        local=start_proxy(18445,18093,*certs[0][:2])
        check(remote.session()["user"] is not None,"cloud relay resumes original session when connection returns")
        state=direct.get("api.php?r=state")[1]["data"]["deployment"]
        direct.action("settings.deployment",{"revision":state["revision"],"mode":"LOCAL","sync_seconds":60})
        r=php("src/bin/hybrid.php","disable",*configs,certs[0][0],certs[0][1],"https://127.0.0.1:18445/")
        check(r["active_mode"]=="LOCAL" and remote.get("api.php?r=session")[0]==503,"hybrid disabled without activating cloud database")
        check(direct.session()["user"] is not None,"local session preserved after disabling hybrid")
    finally:
        stop_proxy(local);stop_proxy(cloud)
        for p in ps:p.terminate();p.wait(timeout=10)
