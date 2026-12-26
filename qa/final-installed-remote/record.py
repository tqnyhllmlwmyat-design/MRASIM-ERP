"""Exact final Build46 installed product, read-only corrected CA provenance.
Actual UI actions only in browser scripts. Synthetic setup creates two physical
MySQL stores on one disposable Windows VM; no native branch/physical LAN credit.
"""
import datetime as dt,hashlib,json,os,pathlib,re,secrets,shutil,socket,subprocess,sys,tempfile,time
HERE=pathlib.Path(__file__).resolve().parent
STD=HERE.parent/'final-installed-standard'
sys.path.insert(0,str(HERE.parent/'final-ui'))
from final_ui_contract import SCOPE,validate_pin,pin_id,digest_file,read_json
from center_fixture_diagnostics import safe_mysql_diagnostic
candidate=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve();lane=sys.argv[3]
assert os.name=='nt' and lane in ('intent','external')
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
report={'v':1,'scope':'INSTALLED_PRODUCT_REMOTE_SAME_HOST_SYNTHETIC_FIXTURES','source_overlay':False,'lane':lane,'pin_id':identity['pin_id'],'verified_installer_identity':identity,'native_branch_or_physical_lan_credit':False,'fixture_preparation':{},'checks':{},'visible_pass_labels':[],'screenshots':[]}
def save():
 p=out/'remote-supplement-status.json';tmp=out/'remote-supplement-status.tmp';tmp.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(p)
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

private=pathlib.Path(tempfile.mkdtemp(prefix='mrasim-installed-remote-',dir=os.environ['RUNNER_TEMP']))
pair=None;fixture=None;capture=None;code=2;manifest=None
try:
    capture=subprocess.Popen([sys.executable,'-u',str(STD/'capture.py'),'record',str(out)],env=env,creationflags=CREATE_NO_WINDOW)
    deadline=time.monotonic()+145
    while time.monotonic()<deadline and not (out/'capture-ready.json').exists():
        if capture.poll() is not None:raise RuntimeError('Visible desktop capture exited')
        time.sleep(1)
    assert (out/'capture-ready.json').exists()
    subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(STD/'native.ps1'),'-Installer',str(exe),'-Evidence',str(out)],env=env,check=True,timeout=1800)
    report['checks']['native_install_visible']={'status':'PASS','scope':'actual installed native wizard on this host; remote fixture separate'};save()
    # Read-only verification: exact corrected source must already be present
    # in the newly packaged immutable Build46 installer. Never modify it.
    installed_file=root/'sync'/'BranchAttachmentDelivery.php'
    def git_blob_sha(raw):return hashlib.sha1(b'blob '+str(len(raw)).encode()+bytes([0])+raw).hexdigest()
    assert installed_file.is_file() and not installed_file.is_symlink()
    actual=installed_file.read_bytes()
    expected=subprocess.check_output(['git','show','HEAD:src/sync/BranchAttachmentDelivery.php'],cwd=HERE.parents[1])
    assert git_blob_sha(expected)=='5e04ea3d3acca61a298b3925eb19a4f3ad42be5f' and actual.replace(b'\r\n',b'\n')==expected.replace(b'\r\n',b'\n'),'Actual installed corrected file does not match official source'
    report['checks']['installed_corrected_source_read_only']={'status':'PASS','path':'sync/BranchAttachmentDelivery.php','git_blob_sha1':'5e04ea3d3acca61a298b3925eb19a4f3ad42be5f','installed_sha256':hashlib.sha256(actual).hexdigest(),'source_overlay':False}
    save();print('INSTALLED CORRECTED SOURCE READ ONLY PASS; no patch or overlay',flush=True)
    pair=RemoteMysqlPair(private/'mysql-pair');pair.start()
    key='SYNC_QA_BROWSER_MANIFEST' if lane=='intent' else 'QA_EXTERNAL_UI_MANIFEST'
    manifest=private/(lane+'-manifest.json');pair.env[key]=manifest.as_posix()
    fixture_file=HERE/(lane+'_fixture.php');ui_file=HERE/(lane+'_visible.py')
    with (private/'fixture.log').open('wb') as log:
        fixture=subprocess.Popen([str(pair.php),'-c',str(pair.ini),str(fixture_file)],cwd=pair.php.parent,env=pair.env,stdout=log,stderr=subprocess.STDOUT,creationflags=CREATE_NO_WINDOW)
    deadline=time.monotonic()+240
    while time.monotonic()<deadline:
        if fixture.poll() is not None:raise RuntimeError('Synthetic verified remote fixture failed before visible UI')
        if manifest.is_file() and manifest.stat().st_size:
            try:json.loads(manifest.read_text(encoding='utf-8'));break
            except (ValueError,OSError):pass
        time.sleep(.5)
    else:raise TimeoutError('Synthetic verified fixture did not publish manifest')
    report['checks']['exact_installed_synthetic_fixture']={'status':'PASS','scope':'fixture setup only, two independent MySQL UUIDs on one host; signed TLS transport','safe_setup_labels':safe_passes(private/'fixture.log')};save()
    with (private/'ui.log').open('wb') as log:
        result=subprocess.run([sys.executable,'-u',str(ui_file)],env=pair.env,stdout=log,stderr=subprocess.STDOUT,timeout=1200)
    report['visible_pass_labels']=safe_passes(private/'ui.log')
    expected={'intent':{'PASS actual center visible global policy disable and reenable via branch manual sync and guest links'},'external':{'PASS actual visible local CUSTOMER sign-in and scoped workspace','PASS actual visible local SUPPLIER sign-in and scoped workspace','PASS actual owner visible same-wire re-export','PASS no-wire reconciliation immediately removes old bearer download panel','PASS actual visible safe recovery request, authorized node proof and ALREADY_ACCEPTED/no new permission','PASS actual signed revoke denies customer local login and other supplier remains authorized'}}[lane]
    print('REMOTE UI PASS LABELS',len(report['visible_pass_labels']),flush=True)
    if result.returncode!=0 or not expected.issubset(set(report['visible_pass_labels'])):raise RuntimeError('Visible installed product remote UI incomplete')
    screen_files=list((out/'screenshots').glob('*.png'))
    required_policy_screens=["global-policy-originally-enabled.png","policy-owner-overview-disable.png","policy-owner-parent-disable.png","policy-owner-tab-disable.png","policy-owner-confirm-disable.png","global-policy-center-disabled.png","global-policy-disabled-sync-before.png","global-policy-disabled-sync-after.png","global-policy-branch-denied.png","policy-owner-tab-reenable.png","policy-owner-confirm-reenable.png","global-policy-center-reenabled.png","global-policy-reenabled-sync-before.png","global-policy-reenabled-sync-after.png","global-policy-branch-reenabled.png"]
    if lane!='intent' or not set(required_policy_screens).issubset({p.name for p in screen_files}) or any(p.name.startswith('failure-') for p in screen_files):raise RuntimeError('Visible policy navigation and post-state screenshot evidence incomplete')
    report['checks']['actual_visible_remote_journey']={'status':'PASS','mutation_origin':'visible_ui','scope':'actual installed Build46 same-host synthetic independent stores; no physical multi-host credit'};code=0
except Exception as e:
    # Never print raw fixture/Playwright exceptions containing signed wire or credentials.
    report['checks']['remote_supplement_completion']={'status':'BLOCKED','reason':type(e).__name__,'scope':'partial installed product review only'}
    print('REMOTE SUPPLEMENT BLOCKED',type(e).__name__,flush=True)
finally:
    report['fixture_setup_labels']=safe_passes(private/'fixture.log')
    def safe_diagnostics(path,prefix):
        result=[]
        try:
            for line in path.read_text(encoding='utf-8',errors='replace').splitlines():
                if not line.startswith(prefix) or len(line)>500:continue
                try:v=json.loads(line[len(prefix):])
                except ValueError:continue
                if not isinstance(v,dict) or not isinstance(v.get('stage'),str) or not re.fullmatch(r'[A-Z_]{1,48}',v['stage']):continue
                ok={}
                for k,x in v.items():
                    if k in ('code','status','line','delivered','retry','pending') and type(x) is int:ok[k]=x
                    elif k in ('stage','category','class','file','policy','intent','status') and isinstance(x,str) and re.fullmatch(r'[A-Za-z0-9_.\\-]{1,80}',x):ok[k]=x
                result.append(ok)
        except OSError:pass
        return result
    report['fixture_diagnostics']=safe_diagnostics(private/'fixture.log','DIAG ')
    report['peer_diagnostics']=[v for p in private.glob('mrasim-lease-issuer-*/tls/peer.out') for v in safe_diagnostics(p,'PEER_DIAG ')]
    for v in report['fixture_diagnostics']+report['peer_diagnostics']:print('SAFE_REMOTE_DIAGNOSTIC',json.dumps(v),flush=True)
    report['visible_pass_labels']=safe_passes(private/'ui.log')
    allowed_policy_stages={'disable-parent-navigation','disable-policy-tab','disable-owner-saved','global-policy-disabled-sync-response-verified','global-policy-disabled-sync-visible-state-verified','global-policy-originally-enabled','global-policy-branch-denied','reenable-policy-tab','reenable-owner-saved','global-policy-reenabled-sync-response-verified','global-policy-reenabled-sync-visible-state-verified','global-policy-branch-reenabled'}
    try:report['safe_policy_stages']=[line.removeprefix('POLICY_STAGE ') for line in (private/'ui.log').read_text(encoding='utf-8',errors='replace').splitlines() if line.startswith('POLICY_STAGE ') and line.removeprefix('POLICY_STAGE ') in allowed_policy_stages]
    except OSError:report['safe_policy_stages']=[]
    print('SAFE_POLICY_STAGES',json.dumps(report['safe_policy_stages']),flush=True)
    if fixture is not None:
        try:
            if manifest is not None:pathlib.Path(str(manifest)+'.stop').touch()
            try:fixture.wait(timeout=30)
            except subprocess.TimeoutExpired:fixture.terminate();fixture.wait(timeout=20)
        except Exception:
            if fixture.poll() is None:fixture.kill();fixture.wait(timeout=20)
            report['checks']['fixture_process_cleanup']={'status':'BLOCKED'};code=2
    if pair is not None:
        try:pair.finish()
        except Exception:report['checks']['fixture_cleanup']={'status':'BLOCKED'};code=2
    if capture is not None:
        (out/'capture.stop').touch()
        try:capture.wait(timeout=45)
        except subprocess.TimeoutExpired:capture.terminate();capture.wait(timeout=20)
    for p in sorted((out/'screenshots').glob('*.png')):
        report['screenshots'].append({'path':'screenshots/'+p.name,'bytes':p.stat().st_size,'sha256':digest_file(p)})
    report['completion']='PASS' if code==0 else 'BLOCKED';save()
    shutil.rmtree(private,ignore_errors=True)
sys.exit(code)
