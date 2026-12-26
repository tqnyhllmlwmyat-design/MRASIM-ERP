"""Source-only real native setup and smoke. Never creates or invokes installer."""
import base64,hashlib,http.client,json,os,pathlib,secrets,socket,ssl,subprocess,sys,time,traceback
from urllib.parse import urlparse
from inspect_org_apks import inspect
from PIL import Image,ImageDraw
HERE=pathlib.Path(__file__).parent
stage=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve();out.mkdir(parents=True,exist_ok=True)
data=pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM';host=stage/'deployment/windows/MRASIM.Desktop.exe'
assert not data.exists(),'Runner not isolated'
env=dict(os.environ,PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),MRASIM_PORTAL_MATRIX='11',MRASIM_QA_ORG_NAME=('مؤسسة الهوية الحمراء التجريبية' if os.environ['ORG_FIXTURE']=='A' else 'مؤسسة الهوية الزرقاء التجريبية'))
env.pop('GITHUB_TOKEN',None);env.pop('GH_TOKEN',None)
# The workflow validated this actual checkout using either the isolated
# baseline match or the exact integrated reviewed source graph. Independently
# compare the recorded provenance before launching any staged native UI.
repo=HERE.parents[1]
def git_text(*args):
    return subprocess.check_output(['git',*args],cwd=repo,text=True,timeout=20).strip()
head=git_text('rev-parse','HEAD')
tree=git_text('rev-parse','HEAD^{tree}')
guard=os.environ.get('MRASIM_QA_SOURCE_GUARD','')
assert len(head)==len(tree)==40 and all(c in '0123456789abcdef' for c in head+tree),'Actual checkout fingerprint invalid'
assert head==os.environ.get('GITHUB_SHA')==os.environ.get('MRASIM_QA_SOURCE_COMMIT') and tree==os.environ.get('MRASIM_QA_SOURCE_TREE'),'Validated actual checkout provenance mismatch'
assert guard in ('REVIEWED_INTEGRATED_GRAPH','ISOLATED_SOURCE_TREE_MATCH') and not git_text('status','--porcelain','--untracked-files=all','--','src'),'Source checkout is not verified and clean'
report={'source_scope':'ENGINEERING_SOURCE','source_commit':head,'source_tree':tree,'source_guard':guard,'installer_constructed':False,'installer_executed':False,'checks':{}}
def save(): (out/'source-smoke.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
def step(name,fn):
    try:r=fn();report['checks'][name]={'status':'PASS','detail':r}
    except Exception as e:report['checks'][name]={'status':'FAIL','reason':type(e).__name__+': '+str(e)[:180]};save();raise
    save();return r
def ps(name,*args,timeout=900):
    subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/name),*map(str,args)],env=env,check=True,timeout=timeout)
def launch():subprocess.Popen([str(host),'--launch'],env=env)
def listening(port):
    try:
        with socket.create_connection(('127.0.0.1',port),timeout=1):return True
    except OSError:return False
def ports(want):
    deadline=time.monotonic()+120
    while time.monotonic()<deadline:
        states={str(p):listening(p) for p in (43306,43900,43789,43790)}
        if all(v==want for v in states.values()):return states
        time.sleep(1)
    raise RuntimeError('Managed listener state timeout')
def no_worker():
    # Passive process count only; never export command lines or credentials.
    code="$p=@(Get-CimInstance Win32_Process|Where-Object {$_.CommandLine -match 'branch-sync-worker\\.php' -or ($_.CommandLine -match 'Branch-Sync-Worker\\.ps1' -and $_.CommandLine -match '-Mode\\s+(Loop|Run)') }); $p.Count"
    # Exclude the inspector itself (its command line contains the pattern).
    code="$self=$PID;"+code.replace("Where-Object {","Where-Object {$_.ProcessId -ne $self -and (").replace("}); $p.Count",")}); $p.Count").replace("') });","') });")
    # Use a separate fixed script to avoid counting our own command string.
    value=subprocess.check_output(['powershell.exe','-NoProfile','-NonInteractive','-File',str(HERE/'worker-count.ps1')],text=True,timeout=20)
    count=int(value.strip().splitlines()[-1]);assert count==0,'standalone worker unexpectedly active';return {'worker_process_count':count}
def certificate():
    settings=json.loads((data/'installation.json').read_text(encoding='utf-8-sig'))
    leaf=data/'server.crt';ca=data/'server-ca.crt'
    assert leaf.is_file() and ca.is_file() and (data/'server.key').is_file() and not (data/'server-cert.pending').exists()
    exact=hashlib.sha256(ssl.PEM_cert_to_DER_cert(leaf.read_text(encoding='ascii'))).digest()
    assert base64.b64decode(settings['pin'],validate=True)==exact,'Installed public certificate pin mismatch'
    endpoint=urlparse(settings['endpoint']);assert endpoint.scheme=='https' and endpoint.port==43790
    ctx=ssl.create_default_context(cafile=str(ca));assert ctx.check_hostname and ctx.verify_mode==ssl.CERT_REQUIRED
    for name in dict.fromkeys(['localhost',endpoint.hostname]):
        c=http.client.HTTPSConnection(name,43790,context=ctx,timeout=10)
        try:
            c.connect();assert hashlib.sha256(c.sock.getpeercert(binary_form=True)).digest()==exact
            c.request('GET','/');r=c.getresponse();assert r.status==200 and r.getheader('X-Mrasim-Public-Shell')=='1';r.read()
        finally:c.close()
    return {'leaf_sha256':exact.hex(),'ca_sha256':hashlib.sha256(ca.read_bytes()).hexdigest(),'local_tls_and_selected_endpoint_verified':True}
rec=subprocess.Popen([sys.executable,'-u',str(HERE/'capture.py'),'record',str(out)],env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
try:
    deadline=time.monotonic()+145
    while time.monotonic()<deadline and not (out/'capture-ready.json').exists():
        if rec.poll() is not None:raise RuntimeError('Source smoke desktop capture exited')
        time.sleep(1)
    assert (out/'capture-ready.json').exists(),'No verified desktop frames'
    step('native_standard_first_run_and_login',lambda:(launch(),ps('wizard.ps1','-Report',out/'wizard.json',timeout=1200)) and 'visible native overview')
    step('managed_listeners_running',lambda:ports(True))
    before=step('actual_trusted_tls_pin_and_endpoint',certificate)
    step('standalone_worker_inactive',no_worker)
    org=os.environ['ORG_FIXTURE'];logo=pathlib.Path(os.environ['RUNNER_TEMP'])/('org-brand-'+org+'.png')
    image=Image.new('RGBA',(240,120),(0,0,0,0));draw=ImageDraw.Draw(image)
    color=(185,36,28,255) if org=='A' else (20,75,190,255)
    draw.rounded_rectangle((20,12,220,108),radius=16,fill=color)
    draw.rectangle((35,35,70,85),fill=(255,255,255,255));image.save(logo)
    first=out/('org-'+org.lower()+'-first');first.mkdir()
    step('visible_default_organization_logo_upload_and_export',lambda:ps('management.ps1','-Evidence',first,'-NativeHost',host,'-Logo',logo,'-Label',first.name,timeout=650))
    chosen=[first]
    if org=='A':
        update=out/'org-a-update';update.mkdir()
        step('visible_fresh_management_no_logo_update_export',lambda:ps('management.ps1','-Evidence',update,'-NativeHost',host,'-Label',update.name,timeout=650))
        chosen.append(update)
    step('actual_exported_apk_public_branding_identity',lambda:inspect(stage,out,data,chosen,env['MRASIM_QA_ORG_NAME']))
    step('standalone_worker_inactive_after_exports',no_worker)
    after=step('trusted_tls_pin_after_exports',certificate)
    step('public_certificate_identity_preserved',lambda:before==after or (_ for _ in ()).throw(RuntimeError('TLS identity changed during native exports')))
    report['source_smoke_passed']=True
finally:
    save();(out/'capture.stop').touch()
    try:rec.wait(timeout=40)
    except subprocess.TimeoutExpired:rec.kill();rec.wait()
