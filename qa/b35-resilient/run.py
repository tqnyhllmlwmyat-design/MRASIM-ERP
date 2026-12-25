"""One Windows QA session against the exact installed Build 35. No production files are edited."""
import hashlib, json, os, pathlib, secrets, subprocess, sys, time, traceback, zipfile
from datetime import datetime, timezone
import requests
HERE=pathlib.Path(__file__).resolve().parent
OUT=pathlib.Path(os.environ.get('B35_EVIDENCE','evidence')).resolve()
ROOT=pathlib.Path(os.environ.get('ProgramFiles',r'C:\Program Files'))/'MRASIM'
DATA=pathlib.Path(os.environ.get('LOCALAPPDATA','.'))/'MRASIM'
BASE='http://127.0.0.1:43789/'
SOURCE_RUN='50918333326'; ARTIFACT_ID='17488628948'
ZIP_HASH='bc7b194da309c0a30e4a6d9846cbcd7c015d2b6f43fbac1d898c338a7e13040d'
EXE_HASH='be3873f0dd92655b1b5ea190faf768b7c06a86d48caec308fae68166d77054d2'
SOURCE_SHA='3fc6a1a8c96202f9993bfd46a182ec6878489c3a'
def atomic(p,data):
    p.parent.mkdir(parents=True,exist_ok=True); tmp=p.with_suffix(p.suffix+'.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8'); os.replace(tmp,p)
def event(stage,status,**extra):
    OUT.mkdir(parents=True,exist_ok=True)
    obj=dict(utc=datetime.now(timezone.utc).isoformat(),stage=stage,status=status,**extra)
    with (OUT/'journey.jsonl').open('a',encoding='utf-8') as f:f.write(json.dumps(obj,ensure_ascii=False)+'\n');f.flush()
    print(json.dumps(obj,ensure_ascii=False),flush=True)
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def verify_extract(archive, extracted):
    assert archive.stat().st_size==1195666220 and digest(archive)==ZIP_HASH,'ZIP fingerprint mismatch'
    extracted.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(archive) as z:
        # Only materialize installer and its official build metadata, never execute arbitrary archive entries.
        exes=[n for n in z.namelist() if pathlib.PurePosixPath(n).name=='MRASIM_Setup_Offline_QA.exe']
        assert len(exes)==1,'Expected exactly one installer'
        names=[exes[0],str(pathlib.PurePosixPath(exes[0]).parent/'offline-installer-build.json')]
        for n in names:
            dst=extracted/pathlib.PurePosixPath(n).name
            with z.open(n) as src,dst.open('wb') as dest:
                import shutil;shutil.copyfileobj(src,dest,4*1024*1024)
    exe=extracted/'MRASIM_Setup_Offline_QA.exe'; meta=json.loads((extracted/'offline-installer-build.json').read_text(encoding='utf-8-sig'))
    assert exe.stat().st_size==1149233152 and digest(exe)==EXE_HASH,'EXE fingerprint mismatch'
    assert str(meta['runId'])==SOURCE_RUN and meta['commit']==SOURCE_SHA and meta['sha256'].lower()==EXE_HASH and int(meta['bytes'])==exe.stat().st_size,'Build metadata mismatch'
    atomic(OUT/'source-identity.json',{'runId':SOURCE_RUN,'artifactId':ARTIFACT_ID,'commit':SOURCE_SHA,'zipSha256':ZIP_HASH,'exeSha256':EXE_HASH,'verified':True})
    print('B35 original ZIP and EXE verified',flush=True)
def ps(script,*args,timeout=1200,env=None,stdin=None):
    return subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(script),*map(str,args)],input=stdin,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout,env=env)
def record_output(label,p):
    # Native/bridge diagnostics have synthetic identities only. Never persist password payloads.
    for suffix,buf in [('stdout',p.stdout),('stderr',p.stderr)]:
        txt=buf.decode('utf-8-sig',errors='replace')
        for key in ['QA_TEMP_PASSWORD','QA_OWNER_PASSWORD']:
            secret=os.environ.get(key)
            if secret:txt=txt.replace(secret,'[REDACTED]')
        (OUT/f'{label}.{suffix}.log').write_text(txt,encoding='utf-8')
def server_alive():
    try:
        with requests.Session() as s:
            s.trust_env=False
            return s.get(BASE+'api.php?r=session',timeout=5).status_code==200
    except requests.RequestException:return False
def wait_server(seconds):
    until=time.monotonic()+seconds
    while time.monotonic()<until:
        if server_alive():return True
        time.sleep(2)
    return False
def active_provisioning():
    # No commands or credentials from other processes are emitted.
    script="@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -match 'Setup-Bridge\\.ps1.*-Action provision' }).Count"
    p=subprocess.run(['powershell.exe','-NoProfile','-Command',script],capture_output=True,text=True,timeout=30)
    return int(p.stdout.strip() or '0')>0 if p.returncode==0 else True
def bridge_setup():
    # Re-enter exactly the same first-run identity if the real native setup did not finish.
    if not (ROOT/'runtime/ready.json').exists():raise RuntimeError('Installed runtime not ready; not reinstalling or overwriting')
    end=time.monotonic()+600
    while active_provisioning() and time.monotonic()<end:time.sleep(3)
    if active_provisioning():raise RuntimeError('Existing provisioning still active; refusing concurrent writer')
    settings=DATA/'installation.json'
    if not settings.exists():
        payload=dict(kind='INSTITUTION',mode='LOCAL',remote=False,cloudNew=False,ip='127.0.0.1',endpoint='',key='',name='مؤسسة مراسيم التجريبية',branch='الفرع الرئيسي',city='تعز',owner='مدير تجريبي',username='qaowner',logo='',customers=False,suppliers=False,password=os.environ['QA_TEMP_PASSWORD'],confirm=os.environ['QA_TEMP_PASSWORD'])
        pending=DATA/'first-run.pending.json'
        if pending.exists():
            prior=json.loads(pending.read_text(encoding='utf-8-sig'))
            for k in ('name','branch','city','owner','username','kind','mode','ip','endpoint','customers','suppliers'):
                if k in prior:payload[k]=prior[k]
            assert payload['username']=='qaowner' and payload['kind']=='INSTITUTION' and payload['mode']=='LOCAL','Pending identity differs; refusing unsafe overwrite'
        p=ps(ROOT/'deployment/windows/Setup-Bridge.ps1','-Action','provision','-DataRoot',DATA,stdin=json.dumps(payload,ensure_ascii=False).encode(),timeout=600)
        record_output('provision-recovery',p)
        if p.returncode or not settings.exists():raise RuntimeError('Installed setup bridge did not complete; inspect evidence')
        event('setup-recovery','RECOVERED',surface='installed native bridge, not a UI success')
    if not wait_server(20):
        p=ps(ROOT/'deployment/windows/Server.ps1','-InstallRoot',ROOT,'-DataRoot',DATA,timeout=120)
        record_output('server-recovery',p)
    if not wait_server(60):raise RuntimeError('Installed server unavailable after local recovery')
def authenticate_owner():
    # Only localhost synthetic account. First check new credential; recover forced password in-place only if still pending.
    for key in ('QA_OWNER_PASSWORD','QA_TEMP_PASSWORD'):
        s=requests.Session();s.trust_env=False
        try:
            session=s.get(BASE+'api.php?r=session',timeout=10).json()['data']
            response=s.post(BASE+'api.php?r=action',json={'action':'auth.login','data':{'email':'qaowner','password':os.environ[key]}},headers={'X-CSRF-Token':session['csrf']},timeout=20)
            if not response.ok or not response.json().get('ok'):continue
            owner=s.get(BASE+'api.php?r=session',timeout=15).json()['data']
            if not owner.get('staff') or 'OWNER' not in owner.get('roles',[]):continue
            if owner.get('mustChangePassword'):
                res=s.post(BASE+'api.php?r=action',json={'action':'auth.password','data':{'current_password':os.environ[key],'password':os.environ['QA_OWNER_PASSWORD']}},headers={'X-CSRF-Token':owner['csrf']},timeout=20)
                if not res.ok or not res.json().get('ok'):raise RuntimeError('Forced password recovery rejected')
                event('owner-password','RECOVERED',surface='installed API; native password step not counted as pass')
            elif key=='QA_TEMP_PASSWORD':
                # Unexpected state: use the known valid synthetic credential but identify missing forced-password evidence.
                os.environ['QA_OWNER_PASSWORD']=os.environ[key]
                event('owner-password','BLOCKED',reason='temporary password remained valid without forced change')
            return
        finally:s.close()
    raise RuntimeError('Could not verify owner on installed local server')
def child(label,args,timeout=2400):
    event(label,'STARTED')
    try:
        # Keep writes visible in the step log; no automatic restart of a child that may have committed writes.
        p=subprocess.run(args,env=os.environ.copy(),timeout=timeout)
        event(label,'PASS' if p.returncode==0 else 'FAIL',exit=p.returncode)
        return p.returncode==0
    except subprocess.TimeoutExpired:
        event(label,'FAIL',reason='bounded timeout; later independent stages continue')
        return False
def main(exe):
    OUT.mkdir(parents=True,exist_ok=True)
    assert (OUT/'source-identity.json').exists() and digest(exe)==EXE_HASH
    os.environ.update(PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),MRASIM_QA_INSTALL=str(ROOT),MRASIM_QA_DATA=str(DATA),MRASIM_QA_MANAGEMENT_REPORT=str(OUT/'management-bridge.json'))
    if DATA.exists() or (ROOT/'runtime/ready.json').exists() or server_alive():
        raise RuntimeError('Runner not isolated: existing MRASIM data or service; no mutation allowed')
    ok=child('native-install-and-wizard',['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/'native.ps1'),'-Installer',str(exe),'-Evidence',str(OUT)],timeout=2100)
    # Recovery is explicitly distinguished from a successful native GUI.
    if not ok:
        try:bridge_setup()
        except Exception as e:
            event('native-recovery','BLOCKED',reason=type(e).__name__+': '+str(e)[:180]);return
    if not wait_server(40):
        try:bridge_setup()
        except Exception as e:
            event('server','BLOCKED',reason=type(e).__name__);return
    try:authenticate_owner()
    except Exception as e:
        event('owner-login','BLOCKED',reason=str(e)[:180]);return
    event('installed-owner','PASS')
    child('visible-browser-functional-and-inventory',[sys.executable,str(HERE/'browser.py'),str(OUT/'browser')],timeout=3300)
    # Test real installed bridge, separately from GUI, regardless of earlier browser results.
    child('independent-api-scenarios',[sys.executable,str(HERE/'api_checks.py')],timeout=600)
    child('target-list-original-and-recovery',[sys.executable,str(HERE/'bridge_recovery.py')],timeout=360)
    child('native-management-bridge',[sys.executable,str(HERE.parent/'test-management-bridge.py')],timeout=1800)
    child('per-target-android-export',[sys.executable,str(HERE/'targets.py'),str(OUT/'venue-apks')],timeout=1800)
    child('isolated-database-backup-restore',['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/'db-recovery.ps1'),'-Evidence',str(OUT)],timeout=1800)
    event('windows-journey','COMPLETED')
if __name__=='__main__':
    if sys.argv[1]=='verify':verify_extract(pathlib.Path(sys.argv[2]),pathlib.Path(sys.argv[3]))
    elif sys.argv[1]=='run':
        try:main(pathlib.Path(sys.argv[2]).resolve())
        except Exception as e:event('orchestrator','FAIL',reason=type(e).__name__+': '+str(e)[:180])
