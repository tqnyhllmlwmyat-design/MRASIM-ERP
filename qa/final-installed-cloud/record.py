"""Installed Build46, fresh linked client against a prepared synthetic cloud, one disposable runner.
Private MySQL/Caddy/PHP and initial test org are engineering fixtures. Actual owner key issue and linked setup/login via UI only.
"""
import datetime as dt,hashlib,json,os,pathlib,re,secrets,shutil,socket,subprocess,sys,tempfile,time
HERE=pathlib.Path(__file__).resolve().parent
STD=HERE.parent/'final-installed-standard'
REMOTE=HERE.parent/'final-installed-remote'
sys.path.insert(0,str(HERE.parent/'final-ui'))
from final_ui_contract import SCOPE,validate_pin,pin_id,digest_file,read_json
from center_fixture_diagnostics import safe_mysql_diagnostic
from playwright.sync_api import sync_playwright,expect
from trust_fixture import FixtureTrust
candidate=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve()
assert os.name=='nt' and os.environ.get('GITHUB_REF')=='refs/heads/qa/final-installed-linked-visible-b46'
exe=candidate/'MRASIM_Setup_Offline_QA.exe'
pin=read_json(HERE.parent/'final-ui'/'candidate-pin.json');c=validate_pin(pin,HERE.parent/'final-ui'/'acceptance-plan.json')
identity={'v':1,'pin_id':pin_id(pin),'candidate':c,'recorder_commit':pin['recorder_commit'],'verified':True,'scope':SCOPE}
assert read_json(candidate/'source-identity.json')==identity and exe.is_file() and not exe.is_symlink() and exe.stat().st_size==c['exe_bytes'] and digest_file(exe)==c['exe_sha256']
root=pathlib.Path(os.environ['ProgramFiles'])/'MRASIM';data=pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM'
setup_cache=data.parent/'MRASIM-SetupWebView'
assert not root.exists() and not data.exists() and not setup_cache.exists() and not out.exists()
out.mkdir(parents=True)
for name in ('source-identity.json','official-delivery-receipt.json'):shutil.copyfile(candidate/name,out/name)
env=dict(os.environ,PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),QA_CLOUD_URL='https://localhost/',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility')
for key in ('GITHUB_TOKEN','GH_TOKEN','MRASIM_ARTIFACT_TOKEN'):env.pop(key,None)
report={'scope':'INSTALLED_PRODUCT_LINKED_PRIVATE_SAME_HOST_PREPARED_CLOUD','source_overlay':False,'actual_external_hosting':False,'physical_multiple_clients':False,'cloud_new_ui_credit':False,'checks':{},'fixture_preparation':{},'visible_pass_labels':[],'verified_installer_identity':identity}
def save():
 p=out/'cloud-status.json';t=p.with_suffix('.tmp');t.write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8');t.replace(p)
def passed(label):
 report['visible_pass_labels'].append(label);save();print(label,flush=True)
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


private=pathlib.Path(tempfile.mkdtemp(prefix='mrasim-cloud-qa-',dir=os.environ['RUNNER_TEMP']))
pair=None;capture=None;procs=[];trust=None;code=2
def ps(script,*args,env0=env,timeout=900):
 subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(script),*map(str,args)],env=env0,check=True,timeout=timeout)
def waitport(port):
 for _ in range(90):
  if listen(port):return
  time.sleep(1)
 raise RuntimeError('private fixture port not ready')
def service(args,service_env,name):
 log=(private/(name+'.log')).open('wb')
 proc=subprocess.Popen(list(map(str,args)),env=service_env,cwd=root,stdout=log,stderr=subprocess.STDOUT,creationflags=CREATE_NO_WINDOW)
 procs.append((proc,log))
 return proc
def assert_client_profile(expected_kind):
 p=read_json(data/'connected-workstation.json')
 assert p['endpoint']=='https://localhost/' and p['serverMode']=='CLOUD' and p['scope']=='CONNECTED_WORKSTATION' and p['kind']==expected_kind
 assert not (data/'installation.json').exists() and not (data/'mysql-data').exists() and not listen(43306)
 assert re.fullmatch('[a-f0-9]{32}',p['orgId']) and re.fullmatch('[a-f0-9]{32}',p['unitId'])
 return p
def login(page):
 page.goto('https://localhost/#/login?mode=staff')
 f=page.locator('form[data-p-form=login]')
 f.locator('[name=email]').fill('qaowner');f.locator('[name=password]').fill(env['QA_OWNER_PASSWORD']);f.locator('button[type=submit]').click()
 page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
def link_key():
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=False)
  page=browser.new_page(viewport={'width':1280,'height':800})
  page.bring_to_front();login(page)
  page.locator('a[href="#/sync"]:visible').first.click()
  button=page.locator('[data-erp-do=gov-enrollment]:visible');button.wait_for()
  expect(page.locator('body')).to_contain_text('CLOUD')
  page.screenshot(path=str(out/'cloud-owner-active.png'))
  button.click();dialog=page.locator('#dialog[open]')
  choices=dialog.locator('select[name=unit_id]')
  choices.select_option(label='Cloud Branch QA')
  keys=[]
  def on_prompt(d):
   if d.type=='prompt' and re.fullmatch('[a-f0-9]{64}',d.default_value):
    keys.append(d.default_value)
   d.dismiss()
  page.on('dialog',on_prompt)
  dialog.locator('button[type=submit]').click();expect(dialog).to_have_count(0,timeout=30000)
  for _ in range(30):
   if keys:break
   page.wait_for_timeout(300)
  assert len(keys)==1
  browser.close();return keys[0]
try:
 capture=subprocess.Popen([sys.executable,'-u',str(STD/'capture.py'),'record',str(out)],env=env,creationflags=CREATE_NO_WINDOW)
 for _ in range(145):
  if (out/'capture-ready.json').exists():break
  if capture.poll() is not None:raise RuntimeError('capture exited')
  time.sleep(1)
 assert (out/'capture-ready.json').exists()
 ps(HERE/'install.ps1','-Installer',exe,'-Evidence',out,timeout=1800)
 assert not listen(443) and not listen(44306) and not listen(43901) and not listen(43306)
 pair=RemoteMysqlPair(private/'mysql-pair');pair.start_database(0)
 storage=private/'cloud-storage';storage.mkdir()
 cloud=dict(pair.env,MRASIM_STORAGE=storage.as_posix(),MRASIM_DB_DSN='mysql:host=127.0.0.1;port=44306;dbname=transport;charset=utf8mb4',MRASIM_DB_USER='qa',MRASIM_DB_PASSWORD=pair.password,MRASIM_BASE_URL='https://localhost',MRASIM_TRUST_PROXY='0',MRASIM_DEMO='0',MRASIM_MAIL_ENABLED='0')
 # Arm only empty synthetic store; no institution, user or business rows until visible UI submission.
 result=quiet([pair.php,'-c',pair.ini,root/'bin'/'arm-cloud.php'],cwd=root,env=cloud)
 assert result.returncode==0
 armed=json.loads(result.stdout);assert armed['schema_tables']==21 and re.fullmatch('[a-f0-9]{64}',armed['key'])
 env['QA_CLOUD_KEY']=armed['key']
 tls=private/'tls';tls.mkdir()
 result=quiet([pair.php,'-c',pair.ini,'-r','require $argv[1];qaCreateTls($argv[2]);',REMOTE/'fixture_scope.php',tls],cwd=root,env=cloud)
 assert result.returncode==0
 cert=tls/'cert.pem';key=tls/'key.pem';assert cert.is_file() and key.is_file()
 # Exact generated synthetic trust only; no certificate bypass, cleanup exact thumbprint.
 report['fixture_preparation']['cloud-arm']={'status':'PASS'};save()
 trust=FixtureTrust(cert)
 report['fixture_preparation']['local-machine-trust']={'status':'STARTED'};save()
 trust.install()
 report['fixture_preparation']['local-machine-trust']={'status':'PASS'};save()
 report['fixture_preparation']['cloud-https-server']={'status':'STARTED'};save()
 caddy=root/'runtime'/'caddy'/'caddy.exe';cgi=root/'runtime'/'php'/'php-cgi.exe'
 cfg=private/'Caddyfile'
 cfg.write_text('{\n admin off\n auto_https disable_redirects\n}\nhttps://localhost {\n bind 127.0.0.1\n tls "'+cert.as_posix()+'" "'+key.as_posix()+'"\n root * "'+(root/'public').as_posix()+'"\n php_fastcgi 127.0.0.1:43901\n file_server\n}\n')
 service([cgi,'-c',pair.ini,'-b','127.0.0.1:43901'],cloud,'php');waitport(43901)
 service([caddy,'run','--config',cfg,'--adapter','caddyfile'],cloud,'caddy');waitport(443)
 result=quiet([pathlib.Path(os.environ['SystemRoot'])/'System32'/'curl.exe','--noproxy','localhost','--fail','--silent','https://localhost/'],env=env);assert result.returncode==0
 native=quiet(['powershell.exe','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;if((Invoke-WebRequest -UseBasicParsing 'https://localhost/').StatusCode -ne 200){throw 'Native HTTPS failed'}"],env=env);assert native.returncode==0
 report['fixture_preparation']['cloud-https-server']={'status':'PASS'};save()
 report['checks']['private_cloud_prepared']={'status':'PASS','fixture_only':True,'tls_verification':'system trust, no bypass','local_mysql_started':False};save()
 # Prepare an already-existing synthetic cloud institution as engineering precondition only.
 setup={'key':env['QA_CLOUD_KEY'],'request_id':secrets.token_hex(16),'endpoint':'https://localhost/','name':'MRASIM Cloud QA','branch':'Cloud Branch QA','owner':'Cloud Owner QA','username':'qaowner','password':env['QA_OWNER_PASSWORD'],'modules':{'customers':False,'suppliers':False},'force_password':False}
 result=quiet([pair.php,'-c',pair.ini,HERE/'prepare_existing.php',root],cwd=root,env=cloud,input=json.dumps(setup))
 assert result.returncode==0
 org=json.loads(result.stdout);assert org['mode']=='CLOUD' and org['unit_kind']=='ORG' and org['scope']=='CONNECTED_WORKSTATION'
 assert all(re.fullmatch('[a-f0-9]{32}',org[k]) for k in ('org_id','first_branch_id'))
 del setup
 report['fixture_preparation']['existing_cloud_org']={'status':'PASS','scope':'synthetic engineering precondition; no cloud-new UI credit'};save()
 env.pop('QA_CLOUD_KEY',None)
 # The actual native wizard remains fresh from actual installer. No profile rename/reset.
 assert not (data/'connected-workstation.json').exists() and not (data/'installation.json').exists() and not listen(43306)
 env['QA_CLOUD_KEY']=link_key();passed('PASS existing cloud owner visibly issued branch-scoped one-use enrollment key')
 # Exact fresh native setup is still open; no hidden enrollment or session creation.
 ps(HERE/'wizard.ps1','-Report',out/'linked-wizard.json','-Linked',env0=env)
 second=assert_client_profile('BRANCH')
 assert second['orgId']==org['org_id'] and second['unitId']==org['first_branch_id']
 # Read-only corroboration: one issue and exactly one matching redemption of that one-use key.
 result=quiet([pair.php,'-c',pair.ini,HERE/'verify_link.php',root],cwd=root,env=cloud,input=json.dumps({'org':org['org_id'],'branch':org['first_branch_id'],'key':env['QA_CLOUD_KEY']}))
 assert result.returncode==0 and json.loads(result.stdout)=={'issued':1,'redeemed':1,'same_branch':True}
 report['checks']['one_use_branch_enrollment_read_only']={'status':'PASS','issued':1,'redeemed':1,'scope':'exact visible issued and redeemed key, no extra hidden redemption'};save()
 passed('PASS fresh linked branch workstation imports exact organization/branch and authenticates through actual UI without local writer')
 env.pop('QA_CLOUD_KEY',None)
 report['completion']='PASS';code=0
except Exception as e:
 report['completion']='BLOCKED';report['reason']=type(e).__name__
 print('CLOUD VISIBLE QA BLOCKED',type(e).__name__,flush=True)
finally:
 save()
 for proc,log in reversed(procs):
  if proc.poll() is None:proc.terminate()
  try:proc.wait(timeout=15)
  except subprocess.TimeoutExpired:proc.kill();proc.wait()
  log.close()
 if pair:pair.finish()
 if trust:
  try:
   trust.remove();report['fixture_preparation']['local-machine-trust-cleanup']={'status':'PASS'}
  except Exception:
   report['fixture_preparation']['local-machine-trust-cleanup']={'status':'BLOCKED'};code=2
  save()
 if capture:
  (out/'capture.stop').touch()
  try:capture.wait(timeout=120)
  except subprocess.TimeoutExpired:capture.terminate();capture.wait()
sys.exit(code)
