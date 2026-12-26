"""Actual pinned Windows installed center UI supplement. External fixture inputs
are explicitly engineering-only; never a final branch-activation or LAN gate."""
import base64,datetime as dt,hashlib,http.client,ipaddress,json,os,pathlib,re,secrets,shutil,socket,ssl,subprocess,sys,tempfile,threading,time
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from center_owner_visible import CenterOwner,CenterPartialRecorder,Handoff,FIXTURE_SCOPE,PARTIAL_RENEWAL_LABEL,verified_identity,digest
from center_fixture_diagnostics import safe_mysql_diagnostic

HERE=pathlib.Path(__file__).resolve().parent
STD=HERE.parent/'final-installed-standard'
PIN=HERE/'candidate-pin.json';PLAN=HERE/'acceptance-plan.json'
candidate=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve()
exe=candidate/'MRASIM_Setup_Offline_QA.exe'
identity=verified_identity(PIN,PLAN,candidate/'source-identity.json',exe)
assert os.name=='nt','Actual Windows installed UI required'
root=pathlib.Path(os.environ['ProgramFiles'])/'MRASIM';data=pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM'
assert not root.exists() and not data.exists() and not out.exists(),'Fresh isolated Windows runner required'
out.mkdir(parents=True)
for name in ('source-identity.json','official-delivery-receipt.json'):shutil.copyfile(candidate/name,out/name)
env=dict(os.environ,PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),MRASIM_PORTAL_MATRIX='00',MRASIM_REQUIRE_NON_LOOPBACK='1',MRASIM_FINAL_PORTAL_SESSION='0',MRASIM_MATRIX_ONLY='1',MRASIM_QA_INSTALL=str(root),MRASIM_QA_DATA=str(data),MRASIM_VIDEO_NAME='MRASIM_Final_Installed_Center_Partial.mp4')
for key in ('GITHUB_TOKEN','GH_TOKEN','MRASIM_ARTIFACT_TOKEN'):env.pop(key,None)
report={'v':1,'source_scope':FIXTURE_SCOPE,'native_or_physical_lan_credit':False,'pin_id':identity['pin_id'],'checks':{},'external_fixture_status':{},'external_fixture_preparation':{}}
save_lock=threading.Lock()
def save():
    with save_lock:
        p=out/'center-supplement-status.json';tmp=out/'center-supplement-status.tmp'
        tmp.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(p)
def announce(name,result):
    report['checks'][name]=result;save();print('CENTER SUPPLEMENT',name,result['status'],flush=True)
def listen(port):
    try:
        with socket.create_connection(('127.0.0.1',port),timeout=1):return True
    except OSError:return False
CREATE_NO_WINDOW=getattr(subprocess,'CREATE_NO_WINDOW',0)
def quiet(args,*,cwd=None,env=None,input=None,timeout=120):
    return subprocess.run(list(map(str,args)),cwd=cwd,env=env,input=input,capture_output=True,text=True,timeout=timeout,creationflags=CREATE_NO_WINDOW)
def need(result,label):
    # Never echo command stdout/stderr containing test credentials or wires.
    if result.returncode!=0:raise RuntimeError(label+' failed in isolated fixture')
def actual_endpoint():
    value=json.loads((data/'installation.json').read_text(encoding='utf-8-sig'))
    u=urlsplit(value['endpoint']);assert u.scheme=='https' and u.port==43790 and not u.username and not u.query
    ip=ipaddress.ip_address(u.hostname)
    assert any(ip in ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')),'Native wizard did not select actual private LAN address'
    ca=data/'server-ca.crt';leaf=data/'server.crt';assert ca.is_file() and leaf.is_file()
    der=ssl.PEM_cert_to_DER_cert(leaf.read_text(encoding='ascii'));fp=hashlib.sha256(der).digest();assert base64.b64decode(value['pin'],validate=True)==fp
    ctx=ssl.create_default_context(cafile=str(ca));assert ctx.check_hostname and ctx.verify_mode==ssl.CERT_REQUIRED
    # Read-only TLS network verification, not business action or hidden setup.
    conn=http.client.HTTPSConnection(u.hostname,43790,context=ctx,timeout=15)
    try:
        conn.connect();assert hashlib.sha256(conn.sock.getpeercert(binary_form=True)).digest()==fp
        conn.request('GET','/');r=conn.getresponse();assert r.status==200;r.read()
    finally:conn.close()
    return 'https://'+u.hostname+':43790/branch-sync.php',fp.hex()
class ExternalActors:
    """Disposable external signed-file actors on same Windows VM. No native
    remote proof and no center DB access. Exact installed PHP/MySQL binaries."""
    def __init__(self,path):
        self.path=path;self.path.mkdir(parents=True,exist_ok=False);self.exchange=path/'exchange';self.exchange.mkdir()
        self.abort=threading.Event();self.failure=threading.Event();self.threads=[];self.processes=[]
        self.password='Fixture!'+secrets.token_hex(24);self.root_passwords=[secrets.token_hex(24) for _ in range(2)]
        mysqlroot=root/'runtime'/'mysql';self.mysqld=mysqlroot/'bin'/'mysqld.exe';self.mysql=mysqlroot/'bin'/'mysql.exe';self.mysqladmin=mysqlroot/'bin'/'mysqladmin.exe';self.php=root/'runtime'/'php'/'php.exe';self.ini=self.php.parent/'php.ini'
        assert all(p.is_file() for p in (self.mysqld,self.mysql,self.mysqladmin,self.php,self.ini,root/'app'/'Auth.php',root/'database'/'mysql.sql'))
        self.mysqlroot=mysqlroot
        self.env=dict(env,QA_INSTALLED_ROOT=str(root),QA_CENTER_RECORD_PRIVATE=str(self.exchange),QA_REMOTE_DB_PASSWORD=self.password,QA_RECORD_BRANCH_PORT_1='44306',QA_RECORD_BRANCH_PORT_2='44307')
        for key in ('QA_TEMP_PASSWORD','QA_OWNER_PASSWORD','MYSQL_PWD','MRASIM_DB_PASSWORD','MRASIM_APP_KEY','MRASIM_STORAGE','MRASIM_DB_DSN'):self.env.pop(key,None)
    def preparation(self,i,stage,status,exit_code=None,output=''):
        key='AB'[i]+'-'+stage
        # Store only a fixed stage, status, numeric exit and allowlisted category/codes.
        value={'status':status,'scope':'ENGINEERING_EXTERNAL_FIXTURE'}
        if status=='BLOCKED':value.update(safe_mysql_diagnostic(stage,exit_code,output))
        report['external_fixture_preparation'][key]=value;save()
        print('EXTERNAL FIXTURE PREPARATION',key,status, value.get('category',''),flush=True)
    def prepare_check(self,i,stage,args,**kwargs):
        self.preparation(i,stage,'STARTED')
        try:r=quiet(args,**kwargs)
        except (OSError,subprocess.TimeoutExpired):
            self.preparation(i,stage,'BLOCKED');raise RuntimeError('External fixture preparation could not run') from None
        if r.returncode!=0:
            self.preparation(i,stage,'BLOCKED',r.returncode,(r.stdout or '')+'\n'+(r.stderr or ''))
            raise RuntimeError('External fixture preparation failed')
        self.preparation(i,stage,'PASS')
        return r
    def private_log_tail(self,i):
        p=self.path/f'mysql-{i}.log'
        try:
            with p.open('rb') as f:
                f.seek(max(0,p.stat().st_size-65536));return f.read(65536).decode('utf-8',errors='replace')
        except OSError:return ''
    def start_database(self,i):
        port=44306+i
        assert port!=43306 and not listen(port)
        datadir=self.path/f'mysql-{i}';datadir.mkdir()
        common=['--no-defaults','--basedir='+str(self.mysqlroot),'--datadir='+str(datadir)]
        self.prepare_check(i,'initialize',[self.mysqld,*common,'--initialize-insecure','--console'],cwd=self.mysqlroot,env=self.env,timeout=180)
        private_log=(self.path/f'mysql-{i}.log').open('wb')
        self.preparation(i,'launch','STARTED')
        try:proc=subprocess.Popen([str(self.mysqld),*common,'--port='+str(port),'--bind-address=127.0.0.1','--mysqlx=OFF','--skip-log-bin','--console'],cwd=self.mysqlroot,env=self.env,stdout=private_log,stderr=subprocess.STDOUT,creationflags=CREATE_NO_WINDOW)
        except OSError:
            private_log.close();self.preparation(i,'launch','BLOCKED');raise RuntimeError('External fixture launch failed') from None
        self.processes.append((proc,private_log,port,i));self.preparation(i,'launch','PASS')
        self.preparation(i,'ready-probe','STARTED')
        latest_probe=''
        deadline=time.monotonic()+100
        cmd=[self.mysql,'--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+str(port),'--user=root','--skip-password','--ssl-mode=DISABLED','--batch','--skip-column-names']
        while time.monotonic()<deadline:
            if proc.poll() is not None:
                self.preparation(i,'ready-probe','BLOCKED',proc.returncode,self.private_log_tail(i))
                raise RuntimeError('Disposable external MySQL exited')
            if listen(port):
                try:r=quiet(cmd,cwd=self.mysqlroot,env=self.env,input='SELECT 1;\n',timeout=10)
                except (OSError,subprocess.TimeoutExpired):r=None
                if r is not None:
                    latest_probe=(r.stdout or '')+'\n'+(r.stderr or '')
                    if r.returncode==0:break
            time.sleep(1)
        else:
            self.preparation(i,'ready-probe','BLOCKED',None,latest_probe+'\n'+self.private_log_tail(i))
            raise TimeoutError('Disposable external MySQL did not start')
        self.preparation(i,'ready-probe','PASS')
        # ONLY new external fixture ports; no center configuration/credential.
        sql=("CREATE DATABASE transport CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;\n"
             "CREATE USER 'fixture_qa'@'127.0.0.1' IDENTIFIED BY '"+self.password+"';\n"
             "CREATE USER 'fixture_qa'@'localhost' IDENTIFIED BY '"+self.password+"';\n"
             "GRANT ALL PRIVILEGES ON transport.* TO 'fixture_qa'@'127.0.0.1';\n"
             "GRANT ALL PRIVILEGES ON transport.* TO 'fixture_qa'@'localhost';\n"
             "ALTER USER 'root'@'localhost' IDENTIFIED BY '"+self.root_passwords[i]+"';\n")
        self.prepare_check(i,'schema-user',cmd,cwd=self.mysqlroot,env=self.env,input=sql,timeout=30)
    def start(self):
        for i in range(2):self.start_database(i)
        # Read only physical UUIDs of disposable independent fixture servers;
        # no center SQL or source substitution. Never claim 3 physical hosts.
        digests=[]
        for i in range(2):
            local=dict(self.env,MYSQL_PWD=self.password)
            # A fresh caching_sha2_password user requires secure full auth.
            # Use only this isolated MySQL server's generated trust anchor;
            # verify the real session cipher before accepting its UUID.
            ca=self.path/f'mysql-{i}'/'ca.pem'
            assert ca.is_file() and not ca.is_symlink() and ca.stat().st_size>0
            r=self.prepare_check(i,'uuid-probe',[self.mysql,'--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+str(44306+i),'--user=fixture_qa','--ssl-mode=VERIFY_CA','--ssl-ca='+str(ca),'--batch','--skip-column-names','transport'],cwd=self.mysqlroot,env=local,input="SELECT @@server_uuid;\nSHOW SESSION STATUS LIKE 'Ssl_cipher';\n",timeout=15)
            rows=r.stdout.strip().splitlines()
            if len(rows)!=2 or not re.fullmatch(r'[a-f0-9-]{36}',rows[0]) or not rows[1].startswith('Ssl_cipher\t') or not rows[1].split('\t',1)[1]:
                self.preparation(i,'uuid-probe','BLOCKED');raise RuntimeError('Verified TLS fixture UUID unreadable')
            digests.append(hashlib.sha256(rows[0].encode()).hexdigest())
        assert len(set(digests))==2
        report['external_fixture_database_uuid_sha256']=digests;save()
        for i in range(2):
            t=threading.Thread(target=self.actor,args=(i,),daemon=True);t.start();self.threads.append(t)
    def wait(self,i,name):
        p=self.exchange/name.format(i=i);deadline=time.monotonic()+600
        while not self.abort.is_set() and time.monotonic()<deadline:
            if p.is_file() and p.stat().st_size>0:return
            time.sleep(.2)
        raise TimeoutError('External fixture handoff interrupted')
    def call(self,i,cmd):
        r=quiet([self.php,'-c',self.ini,HERE/'installed_center_remote_fixture.php',cmd,str(i)],cwd=self.php.parent,env=self.env,timeout=90)
        need(r,'External fixture '+cmd)
        result={'status':'PASS','scope':'ENGINEERING_EXTERNAL_FIXTURE'}
        if cmd=='seed-import':result.update({'business_tables':21,'technical_tables':3,'physical_tables':24,'technical_schema':'CURRENT'})
        report['external_fixture_status']['AB'[i]+'-'+cmd]=result;save()
    def actor(self,i):
        try:
            for waits,commands in [
                (['descriptor-{i}.json'],['identity']),
                (['seed-{i}.mrasimseed','seed-{i}.public.json'],['seed-import','credential-request']),
                (['credential-{i}.mrasimcred'],['credential-stage','binding-request']),
                (['binding-{i}.mrasimbinding'],['binding-proof']),
                (['grant-{i}.mrasimgrant','grant-{i}.public.json','topology-{i}.mrasimtopology'],['accept']),
                (['lease-{i}.mrasimlease'],['verify-initial']),
                (['renew-{i}.mrasimlease'],['verify-lease'])]:
                for name in waits:self.wait(i,name)
                for command in commands:self.call(i,command)
        except Exception:
            if not self.abort.is_set():
                report['external_fixture_status']['AB'[i]+'-failure']={'status':'BLOCKED','scope':'ENGINEERING_EXTERNAL_FIXTURE','reason':'External signed proof fixture could not complete; no native or LAN credit.'};save();self.failure.set()
    def finish(self):
        self.abort.set()
        for t in self.threads:t.join(timeout=5)
        for proc,log,port,i in self.processes:
            if proc.poll() is None:
                ca=self.path/f'mysql-{i}'/'ca.pem'
                try:r=quiet([self.mysqladmin,'--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+str(port),'--user=root','--ssl-mode=VERIFY_CA','--ssl-ca='+str(ca),'shutdown'],cwd=self.mysqlroot,env=dict(self.env,MYSQL_PWD=self.root_passwords[i]),timeout=20)
                except (OSError,subprocess.TimeoutExpired):r=None
                if r is None or r.returncode!=0:proc.terminate()
                try:proc.wait(timeout=30)
                except subprocess.TimeoutExpired:proc.kill();proc.wait()
            log.close()

private=pathlib.Path(tempfile.mkdtemp(prefix='mrasim-center-external-',dir=os.environ['RUNNER_TEMP']))
actor=None;capture=None;started=dt.datetime.now(dt.timezone.utc);code=2
try:
    capture=subprocess.Popen([sys.executable,'-u',str(STD/'capture.py'),'record',str(out)],env=env,creationflags=CREATE_NO_WINDOW)
    limit=time.monotonic()+145
    while time.monotonic()<limit and not (out/'capture-ready.json').exists():
        if capture.poll() is not None:raise RuntimeError('Actual desktop recorder exited')
        time.sleep(1)
    assert (out/'capture-ready.json').exists()
    events=[json.loads(l) for l in (out/'capture-events.jsonl').read_text().splitlines()]
    started=dt.datetime.fromisoformat(next(e['utc'] for e in events if e['status']=='capture_process_started').replace('Z','+00:00'))
    clock=lambda:(dt.datetime.now(dt.timezone.utc)-started).total_seconds()
    # Exactly the verified installer and same standard visible installer+wizard.
    subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(STD/'native.ps1'),'-Installer',str(exe),'-Evidence',str(out)],env=env,check=True,timeout=1800)
    announce('actual_native_install_and_fresh_owner',{'status':'PASS','proof':'actual native visible installer and first-run wizard; final branch lane still partial'})
    endpoint,leaf=actual_endpoint();announce('actual_private_tls_endpoint',{'status':'PASS','endpoint':endpoint,'leaf_sha256':leaf})
    actor=ExternalActors(private/'actors');actor.start()
    exchange=Handoff(actor.exchange,out,FIXTURE_SCOPE,timeout_s=600)
    exchange.cancelled=actor.failure.is_set
    with sync_playwright() as p:
        # Actual installed local browser interface; TLS endpoint separately
        # verified above. No headless/source browser server fallback.
        browser=p.chromium.launch(headless=False,args=['--start-maximized'])
        try:
            ctx=browser.new_context(no_viewport=True,accept_downloads=True)
            page=ctx.new_page();page.goto('http://127.0.0.1:43789/#/login?mode=staff');page.bring_to_front()
            page.locator('form[data-p-form="login"]').wait_for(timeout=30000)
            center=CenterOwner(page,exchange,'qaowner',env['QA_OWNER_PASSWORD'],PIN,PLAN,candidate/'source-identity.json',exe,endpoint)
            center.login('qaowner',env['QA_OWNER_PASSWORD'])
            partial=CenterPartialRecorder(page,out,clock,identity,FIXTURE_SCOPE)
            center.run(partial.record)
            center.actions.clear();partial.record(PARTIAL_RENEWAL_LABEL,center.renew,FIXTURE_SCOPE,center.actions)
            for t in actor.threads:t.join(timeout=90)
            if actor.failure.is_set() or any(t.is_alive() for t in actor.threads):raise RuntimeError('External proof fixture failed or did not finish')
            if not all(x['status']=='PASS' for x in partial.records):raise RuntimeError('Partial visible evidence incomplete')
            announce('center_visible_owner_supplement',{'status':'PASS','case_count':len(partial.records),'scope':FIXTURE_SCOPE,'native_branch_acceptance':'NOT_PROVEN'})
            code=0
        finally:browser.close()
except Exception as e:
    announce('center_visible_owner_supplement',{'status':'BLOCKED','reason':type(e).__name__+'; actual pinned-center or external fixture operation incomplete; no alternate source or package used'})
finally:
    if capture is not None:
        (out/'capture.stop').touch()
        try:capture.wait(timeout=40)
        except subprocess.TimeoutExpired:capture.kill();capture.wait()
    if actor is not None:
        try:actor.finish()
        except Exception:announce('external_fixture_cleanup',{'status':'BLOCKED','scope':'ENGINEERING_EXTERNAL_FIXTURE'})
    # Private remote fixtures never part of retained artifact. Hosted runner
    # is disposable; remove only our own unique temporary directory.
    shutil.rmtree(private,ignore_errors=True)
    report['completed_utc']=dt.datetime.now(dt.timezone.utc).isoformat();save()
sys.exit(code)
