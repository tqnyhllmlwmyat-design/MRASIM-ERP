"""Exact Build46 installed hybrid visible supplement; synthetic same-host fixtures.
Actual UI actions only in browser scripts. Synthetic setup creates two physical
MySQL stores on one disposable Windows VM; no native branch/physical LAN credit.
"""
import datetime as dt,hashlib,json,os,pathlib,re,secrets,shutil,socket,subprocess,sys,tempfile,time
HERE=pathlib.Path(__file__).resolve().parent
STD=HERE.parent/'final-installed-standard'
sys.path.insert(0,str(HERE.parent/'final-ui'))
from final_ui_contract import SCOPE,validate_pin,pin_id,digest_file,read_json
from center_fixture_diagnostics import safe_mysql_diagnostic
candidate=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve();lane='hybrid'
assert os.name=='nt'
exe=candidate/'MRASIM_Setup_Offline_QA.exe'
pin=read_json(HERE.parent/'final-ui'/'candidate-pin.json');c=validate_pin(pin,HERE.parent/'final-ui'/'acceptance-plan.json')
identity={'v':1,'pin_id':pin_id(pin),'candidate':c,'recorder_commit':pin['recorder_commit'],'verified':True,'scope':SCOPE}
assert read_json(candidate/'source-identity.json')==identity and exe.is_file() and not exe.is_symlink() and exe.stat().st_size==c['exe_bytes'] and digest_file(exe)==c['exe_sha256']
root=pathlib.Path(os.environ['ProgramFiles'])/'MRASIM';data=pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM'
assert not root.exists() and not data.exists() and not out.exists(),'Fresh isolated Windows runner required'
out.mkdir(parents=True)
for name in ('source-identity.json','official-delivery-receipt.json'):shutil.copyfile(candidate/name,out/name)
env=dict(os.environ,PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),MRASIM_PORTAL_MATRIX='00',MRASIM_REQUIRE_NON_LOOPBACK='1',MRASIM_FINAL_PORTAL_SESSION='0',MRASIM_MATRIX_ONLY='1',MRASIM_QA_INSTALL=str(root),MRASIM_QA_DATA=str(data))
for key in ('GITHUB_TOKEN','GH_TOKEN','MRASIM_ARTIFACT_TOKEN'):env.pop(key,None)
report={'v':1,'scope':'INSTALLED_HYBRID_SAME_HOST_SYNTHETIC_FIXTURES','external_cloud_credit':False,'operator_cli_is_engineering_fixture':True,'source_overlay':False,'lane':lane,'pin_id':identity['pin_id'],'verified_installer_identity':identity,'native_branch_or_physical_lan_credit':False,'fixture_preparation':{},'checks':{},'visible_pass_labels':[],'screenshots':[]}
def save():
 p=out/'hybrid-supplement-status.json';tmp=out/'hybrid-supplement-status.tmp';tmp.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(p)
def listen(port):
 try:
  with socket.create_connection(('127.0.0.1',port),timeout=1):return True
 except OSError:return False
CREATE_NO_WINDOW=getattr(subprocess,'CREATE_NO_WINDOW',0)
def quiet(args,*,cwd=None,env=None,input=None,timeout=120):
 return subprocess.run(list(map(str,args)),cwd=cwd,env=env,input=input,capture_output=True,text=True,timeout=timeout,creationflags=CREATE_NO_WINDOW)
def safe_passes(path):
 try:return [x[:250] for x in path.read_text(encoding='utf-8',errors='replace').splitlines() if x.startswith('PASS ') and len(x)<350]
 except OSError:return []
class RemoteMysqlPair:
    """Disposable same-host, exact installed MySQL; no default center DB."""
    def __init__(self,path):
        self.path=path;self.path.mkdir(parents=True,exist_ok=False);self.processes=[]
        self.password='Fixture!'+secrets.token_hex(24);self.root_passwords=[secrets.token_hex(24) for _ in range(2)]
        mysqlroot=root/'runtime'/'mysql';self.mysqld=mysqlroot/'bin'/'mysqld.exe';self.mysql=mysqlroot/'bin'/'mysql.exe';self.mysqladmin=mysqlroot/'bin'/'mysqladmin.exe'
        self.php=root/'runtime'/'php'/'php.exe';self.ini=self.php.parent/'php.ini';self.mysqlroot=mysqlroot
        assert all(p.is_file() for p in (self.mysqld,self.mysql,self.mysqladmin,self.php,self.ini,root/'app'/'Auth.php',root/'sync'/'BranchIntentSchema.php',root/'public'/'index.php'))
        self.env=dict(env,QA_INSTALLED_ROOT=str(root),QA_REMOTE_PRIVATE_ROOT=path.parent.as_posix(),QA_REMOTE_PHP=str(self.php),QA_REMOTE_PHP_INI=str(self.ini),QA_REMOTE_PYTHON=sys.executable,SYNC_QA_PASSWORD=self.password,SYNC_QA_PORT_A='44306',SYNC_QA_PORT_B='44307',QA_REMOTE_REVIEW=str(out))
        for key in ('QA_TEMP_PASSWORD','QA_OWNER_PASSWORD','MYSQL_PWD','MRASIM_DB_PASSWORD','MRASIM_APP_KEY','MRASIM_STORAGE','MRASIM_DB_DSN','ANDROID_TARGET_AUTHORITY_QA','QA_LEASE_MODE'):
            self.env.pop(key,None)
    def preparation(self,i,stage,status,exit_code=None,output=''):
        key='AB'[i]+'-'+stage
        # Store only a fixed stage, status, numeric exit and allowlisted category/codes.
        value={'status':status,'scope':'ENGINEERING_SAME_HOST_REMOTE_FIXTURE'}
        if status=='BLOCKED':value.update(safe_mysql_diagnostic(stage,exit_code,output))
        report['fixture_preparation'][key]=value;save()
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
             "CREATE USER 'qa'@'127.0.0.1' IDENTIFIED BY '"+self.password+"';\n"
             "CREATE USER 'qa'@'localhost' IDENTIFIED BY '"+self.password+"';\n"
             "GRANT ALL PRIVILEGES ON transport.* TO 'qa'@'127.0.0.1';\n"
             "GRANT ALL PRIVILEGES ON transport.* TO 'qa'@'localhost';\n"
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
            r=self.prepare_check(i,'uuid-probe',[self.mysql,'--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+str(44306+i),'--user=qa','--ssl-mode=VERIFY_CA','--ssl-ca='+str(ca),'--batch','--skip-column-names','transport'],cwd=self.mysqlroot,env=local,input="SELECT @@server_uuid;\nSHOW SESSION STATUS LIKE 'Ssl_cipher';\n",timeout=15)
            rows=r.stdout.strip().splitlines()
            if len(rows)!=2 or not re.fullmatch(r'[a-f0-9-]{36}',rows[0]) or not rows[1].startswith('Ssl_cipher\t') or not rows[1].split('\t',1)[1]:
                self.preparation(i,'uuid-probe','BLOCKED');raise RuntimeError('Verified TLS fixture UUID unreadable')
            digests.append(hashlib.sha256(rows[0].encode()).hexdigest())
        assert len(set(digests))==2
        report['fixture_database_uuid_sha256']=digests;save()
    def finish(self):
        for proc,log,port,i in self.processes:
            if proc.poll() is None:
                ca=self.path/f'mysql-{i}'/'ca.pem'
                try:r=quiet([self.mysqladmin,'--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+str(port),'--user=root','--ssl-mode=VERIFY_CA','--ssl-ca='+str(ca),'shutdown'],cwd=self.mysqlroot,env=dict(self.env,MYSQL_PWD=self.root_passwords[i]),timeout=20)
                except (OSError,subprocess.TimeoutExpired):r=None
                if r is None or r.returncode!=0:proc.terminate()
                try:proc.wait(timeout=30)
                except subprocess.TimeoutExpired:proc.kill();proc.wait()
            log.close()


# Separate disposable local and relay stores, no external addresses or credentials.
import ssl,threading,http.server,http.client
from hybrid_visible import run_visible
from trust_fixture import FixtureTrust
private=pathlib.Path(tempfile.mkdtemp(prefix='mrasim-installed-remote-',dir=os.environ['RUNNER_TEMP']))
pair=None;capture=None;code=2;servers={};backends=[];trust=[];stage='capture';manifest=None
report['operator_steps']={};report['visible_pass_labels']=[];report['visible_cases']=[]
def mark(label,shot):
    if shot is None:return # engineering refresh explicitly reported separately
    report['visible_pass_labels'].append(label);report['visible_cases'].append({'label':label,'status':'PASS','mutation_origin':'visible_ui','screenshot':'screenshots/'+shot});save()
    print(label,flush=True)
def op(step,fn):
    global stage
    stage=step;report['operator_steps'][step]={'status':'STARTED','scope':'ENGINEERING_OPERATOR_FIXTURE_NOT_UI'};save();print('OPERATOR FIXTURE',step,'STARTED',flush=True)
    try:r=fn()
    except Exception as e:
        report['operator_steps'][step].update(status='BLOCKED',category=type(e).__name__);save();raise
    report['operator_steps'][step]['status']='PASS';save();print('OPERATOR FIXTURE',step,'PASS',flush=True);return r
def run_php(args,run_env=None,expect_json=True):
    result=quiet([pair.php,'-c',pair.ini,*args],cwd=pair.php.parent,env=run_env or pair.env,timeout=150)
    if result.returncode:raise RuntimeError('Installed fixture CLI failed exit '+str(result.returncode))
    return json.loads(result.stdout) if expect_json else None
class Proxy(http.server.ThreadingHTTPServer):
    allow_reuse_address=True;daemon_threads=True
    def __init__(self,port,backend,cert,key):
        if listen(port):raise RuntimeError('Required private fixture port already occupied')
        super().__init__(('127.0.0.1',port),Handler);self.backend=backend
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(cert,key)
        self.socket=context.wrap_socket(self.socket,server_side=True)
class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*args):pass
    def do_GET(self):self.forward()
    def do_POST(self):self.forward()
    def forward(self):
        conn=None
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<=n<=12000000:raise ValueError()
            body=self.rfile.read(n);headers={'X-Forwarded-Proto':'https'}
            for k in ('Host','Content-Type','X-CSRF-Token','Cookie','X-Mrasim-Relay','Origin','Referer','Accept','Sec-Fetch-Site','Sec-Fetch-Mode','Sec-Fetch-Dest','User-Agent'):
                if self.headers.get(k):headers[k]=self.headers[k]
            conn=http.client.HTTPConnection('127.0.0.1',self.server.backend,timeout=30)
            conn.request(self.command,self.path,body,headers);res=conn.getresponse();payload=res.read(12000001)
            if len(payload)>12000000:raise ValueError()
            self.send_response(res.status)
            for k,v in res.getheaders():
                if k.lower() not in ('content-length','transfer-encoding','connection','server','date','keep-alive','upgrade','proxy-authenticate','proxy-authorization','trailer','te'):
                    if '\r' not in v and '\n' not in v:self.send_header(k,v)
            self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
        except Exception:
            try:self.send_response(503);self.send_header('Content-Length','0');self.end_headers()
            except Exception:pass
        finally:
            if conn:conn.close()
def proxy_on(name,port,backend,tlsdir):
    if name in servers:raise RuntimeError('Fixture listener already active')
    srv=Proxy(port,backend,tlsdir/'cert.pem',tlsdir/'key.pem')
    th=threading.Thread(target=srv.serve_forever,daemon=True);th.start();servers[name]=(srv,th)
def proxy_off(name):
    if name not in servers:return
    srv,th=servers.pop(name);srv.shutdown();srv.server_close();th.join(timeout=10)
def wait_port(port,proc):
    for _ in range(100):
        if proc.poll() is not None:raise RuntimeError('Private PHP backend exited')
        if listen(port):return
        time.sleep(.2)
    raise TimeoutError('PHP fixture backend unavailable')
def add_trust(tlsdir):
    # Shared independently verified Windows native machine trust fixture
    # (exact generated DER; absent before import; remove only owned thumb).
    item=FixtureTrust(tlsdir/'cert.pem')
    trust.append(item)
    item.install()
    assert item.stored()==item.sha
    return item.sha.lower()
def verify_tls_listener(port):
    # Read-only native Windows HTTPS to existing public shell; no session or
    # business action. Exact synthetic root must already be trusted.
    url='https://localhost'+(':'+str(port) if port!=443 else '')+'/'
    script="$ErrorActionPreference='Stop';[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;$r=Invoke-WebRequest -UseBasicParsing '"+url+"';if([int]$r.StatusCode -ne 200 -or $r.Headers['X-Mrasim-Public-Shell'] -ne '1'){throw 'Unexpected private fixture shell'}"
    ps=pathlib.Path(os.environ['SystemRoot'])/'System32'/'WindowsPowerShell'/'v1.0'/'powershell.exe'
    result=quiet([ps,'-NoProfile','-NonInteractive','-Command',script],timeout=30)
    if result.returncode:raise RuntimeError('Native Windows fixture HTTPS validation refused')
def config_write(path,c):
    with path.open('x',encoding='utf-8') as f:json.dump(c,f)
def check_quarantine(target):
    assert (target/'.migration-quarantine').is_file() and not (target/'.migration-quarantine').is_symlink()
try:
    capture=subprocess.Popen([sys.executable,'-u',str(STD/'capture.py'),'record',str(out)],env=env,creationflags=CREATE_NO_WINDOW)
    deadline=time.monotonic()+145
    while time.monotonic()<deadline and not (out/'capture-ready.json').exists():
        if capture.poll() is not None:raise RuntimeError('Visible desktop capture exited')
        time.sleep(1)
    assert (out/'capture-ready.json').exists()
    stage='native-visible-install'
    subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(STD/'native.ps1'),'-Installer',str(exe),'-Evidence',str(out)],env=env,check=True,timeout=1800)
    report['checks']['native_install_visible']={'status':'PASS','scope':'actual installed Build46 wizard; subsequent synthetic fixture distinct'};save()
    stage='installed-source-read-only'
    installed_file=root/'sync'/'BranchAttachmentDelivery.php'
    actual=installed_file.read_bytes();expected=subprocess.check_output(['git','show','HEAD:src/sync/BranchAttachmentDelivery.php'],cwd=HERE.parents[1])
    assert hashlib.sha1(b'blob '+str(len(expected)).encode()+bytes([0])+expected).hexdigest()=='5e04ea3d3acca61a298b3925eb19a4f3ad42be5f' and actual.replace(b'\r\n',b'\n')==expected.replace(b'\r\n',b'\n')
    report['checks']['installed_corrected_source_read_only']={'status':'PASS','source_overlay':False,'git_blob_sha1':'5e04ea3d3acca61a298b3925eb19a4f3ad42be5f','installed_sha256':hashlib.sha256(actual).hexdigest()};save()
    stage='private-fixture-ports'
    for port in (443,18445,18447,18093,18094,44306,44307):
        if listen(port):raise RuntimeError('Required private fixture port occupied')
    pair=RemoteMysqlPair(private/'mysql-pair');pair.start()
    fixture=HERE/'hybrid_fixture.php'
    assert all((root/'bin'/name).is_file() for name in ('install.php','migrate-initial.php','hybrid.php','standby-worker.php','standby.php'))
    op('prepare-empty-21-plus-3',lambda:run_php([fixture,'prepare']))
    source=private/'local';target=private/'cloud';(source/'files').mkdir(exist_ok=True)
    configs=[];app_env=[]
    for i,storage in enumerate((source,target)):
        cfg={'db_dsn':f'mysql:host=127.0.0.1;port={44306+i};dbname=transport;charset=utf8mb4','db_user':'qa','db_password':pair.password,'storage':storage.as_posix()}
        cp=private/f'fixture-{i}.json';config_write(cp,cfg);configs.append(cp)
        e=dict(pair.env,MRASIM_STORAGE=cfg['storage'],MRASIM_DB_DSN=cfg['db_dsn'],MRASIM_DB_USER='qa',MRASIM_DB_PASSWORD=pair.password,MRASIM_TRUST_PROXY='1',MRASIM_PUBLIC_SLUG='hybrid-fixture',MRASIM_DEMO='0',MRASIM_MAIL_ENABLED='0')
        app_env.append(e)
    owner='hybrid-fixture-owner';password='HybridQa!'+secrets.token_hex(20)
    def setup_owner():
        run_php([root/'bin'/'install.php','--owner-email='+owner,'--owner-name=Hybrid QA Owner','--org-name=Hybrid QA Organization'],dict(app_env[0],MRASIM_OWNER_PASSWORD=password),False)
        assert (source/'app.key').is_file() and not (target/'app.key').exists()
    op('fresh-synthetic-owner-cli',setup_owner)
    op('create-synthetic-tls',lambda:run_php([fixture,'cert']))
    tls_local=private/'tls-local';tls_cloud=private/'tls-cloud'
    local_pin=op('trust-local-synthetic-ca',lambda:add_trust(tls_local));cloud_pin=op('trust-cloud-synthetic-ca',lambda:add_trust(tls_cloud))
    report['checks']['private_tls_fixtures']={'status':'PASS','local_leaf_sha256':local_pin,'cloud_leaf_sha256':cloud_pin,'scope':'temporary loopback only'};save()
    for i,e in enumerate(app_env):
        p=subprocess.Popen([str(pair.php),'-c',str(pair.ini),'-S',f'127.0.0.1:{18093+i}','-t',str(root/'public')],cwd=pair.php.parent,env=e,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=CREATE_NO_WINDOW)
        backends.append(p);wait_port(18093+i,p)
    proxy_on('local-direct',18447,18093,tls_local)
    proxy_on('origin',18445,18093,tls_local)
    proxy_on('cloud',443,18094,tls_cloud)
    for port in (18447,18445,443):op('native-trusted-tls-'+str(port),lambda port=port:verify_tls_listener(port))
    worker=private/'standby-worker.json';config_write(worker,{'source_config':configs[0].as_posix(),'target_config':configs[1].as_posix()})
    cert=tls_local/'cert.pem';key=tls_local/'key.pem'
    def stage_standby():
        result=run_php([root/'bin'/'migrate-initial.php','stage',*configs]);check_quarantine(target);assert (target/'.standby-manifest.json').is_file();return result
    def enable():
        result=run_php([root/'bin'/'hybrid.php','enable',*configs,'https://localhost:18445/',local_pin,cert,cert,key,'https://localhost:18447/'])
        assert result['active_mode']=='HYBRID' and result['local_authority'] is True and result['cloud_database_quarantined'] is True and result['signed_mobile_profile'] is True
        check_quarantine(target);return result
    def refresh():
        result=run_php([root/'bin'/'standby-worker.php','once',worker]);assert result['success'] is True and result['result']['source_remains_authoritative'] is True and result['result']['standby_quarantined'] is True
        check_quarantine(target);return result
    def disable():
        result=run_php([root/'bin'/'hybrid.php','disable',*configs,cert,key,'https://localhost:18447/'])
        assert result['active_mode']=='LOCAL' and result['cloud_database_quarantined'] is True and result['local_authority'] is True
        check_quarantine(target);assert not (target/'hybrid-gateway.json').exists();return result
    def read_count(name):return run_php([fixture,'count',name])
    ops={'stage':lambda:op('stage-verified-standby',stage_standby),'enable':lambda:op('enable-authenticated-relay',enable),'refresh':lambda:op('standby-worker-once',refresh),'disable':lambda:op('disable-relay',disable),
         'disconnect':lambda:op('disconnect-origin-fixture',lambda:proxy_off('origin')),'reconnect':lambda:op('reconnect-origin-fixture',lambda:proxy_on('origin',18445,18093,tls_local)),'count':read_count}
    stage='actual-visible-hybrid-journey'
    run_visible(pair.env,out,owner,password,ops,mark)
    assert len(report['visible_pass_labels'])>=10
    report['checks']['actual_visible_hybrid_journey']={'status':'PASS','scope':'actual installed UI on same-host private fixtures; no real cloud-host or physical LAN credit'};code=0
except Exception as e:
    report['checks']['hybrid_completion']={'status':'BLOCKED','stage':stage,'reason':type(e).__name__};print('HYBRID SUPPLEMENT BLOCKED',stage,type(e).__name__,flush=True)
finally:
    for name in list(servers):
        try:proxy_off(name)
        except Exception:code=2
    for p in backends:
        if p.poll() is None:
            p.terminate()
            try:p.wait(timeout=15)
            except subprocess.TimeoutExpired:p.kill();p.wait(timeout=10)
    for item in reversed(trust):
        try:
            item.remove();assert item.stored()=='ABSENT'
        except Exception:code=2
    if pair is not None:
        try:pair.finish()
        except Exception:code=2
    if capture is not None:
        (out/'capture.stop').touch()
        try:capture.wait(timeout=45)
        except subprocess.TimeoutExpired:capture.terminate();capture.wait(timeout=20)
    for p in sorted((out/'screenshots').glob('*.png')):
        report['screenshots'].append({'path':'screenshots/'+p.name,'bytes':p.stat().st_size,'sha256':digest_file(p)})
    report['completion']='PASS' if code==0 else 'BLOCKED';save();shutil.rmtree(private,ignore_errors=True)
sys.exit(code)
