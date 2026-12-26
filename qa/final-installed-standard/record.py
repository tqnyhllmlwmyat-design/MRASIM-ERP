"""Exact final installed Windows GUI segment. Runs no installer construction."""
import base64,hashlib,http.client,json,os,pathlib,re,secrets,socket,ssl,subprocess,sys,time,shutil
from urllib.parse import urlparse
from datetime import datetime,timezone
from apk_identity import inspect as verify_apks
HERE=pathlib.Path(__file__).parent
candidate=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve();lane=sys.argv[3]
assert lane in ('core','00','01','10','11','android','catalog')
assert not out.exists();out.mkdir(parents=True)
root=pathlib.Path(os.environ['ProgramFiles'])/'MRASIM';data=pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM'
exe=candidate/'MRASIM_Setup_Offline_QA.exe'
source=json.loads((candidate/'source-identity.json').read_text(encoding='utf-8'))
assert source['verified'] and source['scope']=='FINAL_INSTALLER_UI'
with exe.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==source['candidate']['exe_sha256']
assert exe.stat().st_size==source['candidate']['exe_bytes'] and not data.exists() and not root.exists(),'Isolated final runner required'
shutil.copyfile(candidate/'source-identity.json',out/'source-identity.json');shutil.copyfile(candidate/'official-delivery-receipt.json',out/'official-delivery-receipt.json')
env=dict(os.environ,PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),MRASIM_PORTAL_MATRIX='11' if lane=='catalog' else '10' if lane in ('core','android') else lane,MRASIM_FINAL_PORTAL_SESSION='1' if lane=='core' else '0',MRASIM_MATRIX_ONLY='0' if lane in ('core','android','catalog') else '1',MRASIM_REQUIRE_NON_LOOPBACK='1' if lane in ('core','android') else '0',MRASIM_TARGETED_FINAL_SUPPLEMENT='1' if lane=='android' else '0',MRASIM_TARGETED_CATALOG='1' if lane=='catalog' else '0',B35_EVIDENCE=str(out),MRASIM_QA_INSTALL=str(root),MRASIM_QA_DATA=str(data))
for key in ('GITHUB_TOKEN','GH_TOKEN','MRASIM_ARTIFACT_TOKEN'):env.pop(key,None)
report={'scope':'FINAL_INSTALLER_UI','pin_id':source['pin_id'],'lane':lane,'checks':{},'fixtureBypassUi':False}
def utc():return datetime.now(timezone.utc).isoformat()
def save(): (out/'standard-run.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
def step(name,fn):
    began=utc()
    try:r=fn();report['checks'][name]={'status':'PASS','detail':r,'utc_start':began,'utc_end':utc()}
    except Exception as e:
        reason=str(e).splitlines()[0][:180]
        if re.search(r'password|token|secret|cookie',reason,re.I):reason='Sensitive error detail omitted'
        report['checks'][name]={'status':'FAIL','reason':type(e).__name__+': '+reason,'utc_start':began,'utc_end':utc()};save();return False
    save();return True
def ps(name,*args,timeout=900):
    subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/name),*map(str,args)],env=env,check=True,timeout=timeout)
def py(name,*args,timeout=900):
    subprocess.run([sys.executable,'-u',str(HERE/name),*map(str,args)],env=env,check=True,timeout=timeout)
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
    raise RuntimeError('Managed listeners did not reach required state')
def no_worker():
    # A finite Start/probe is not a running synchronization supervisor.
    # Observe real classified process roles without exposing command lines.
    deadline=time.monotonic()+25;stable=0;samples=[]
    while time.monotonic()<deadline:
        value=subprocess.check_output(['powershell.exe','-NoProfile','-NonInteractive','-File',str(HERE/'worker-count.ps1')],text=True,timeout=20)
        counts=json.loads(value.strip().splitlines()[-1])
        assert set(counts)=={'probe','once','run','start','stop','unknown'} and all(type(x) is int and x>=0 for x in counts.values()),'Invalid read-only worker role counts'
        samples.append(counts)
        if counts['run'] or counts['once'] or counts['unknown']:
            path=out/'worker-role-failure.json';path.write_text(json.dumps(samples,indent=2),encoding='utf-8')
            raise AssertionError('Actual persistent or unclassified worker unexpectedly active')
        stable=stable+1 if not any(counts.values()) else 0
        if stable>=3:return {'persistent_worker_count':0,'stable_zero_samples':stable,'samples':samples,'finite_probe_observation':any(x['probe'] or x['start'] or x['stop'] for x in samples)}
        time.sleep(1)
    (out/'worker-role-failure.json').write_text(json.dumps(samples,indent=2),encoding='utf-8')
    raise AssertionError('Standalone readiness probes did not drain in bounded time')
def certificate():
    settings=json.loads((data/'installation.json').read_text(encoding='utf-8-sig'))
    leaf=data/'server.crt';ca=data/'server-ca.crt'
    assert leaf.is_file() and ca.is_file() and (data/'server.key').is_file() and not (data/'server-cert.pending').exists()
    exact=hashlib.sha256(ssl.PEM_cert_to_DER_cert(leaf.read_text(encoding='ascii'))).digest()
    assert base64.b64decode(settings['pin'],validate=True)==exact
    endpoint=urlparse(settings['endpoint']);assert endpoint.scheme=='https' and endpoint.port==43790
    ctx=ssl.create_default_context(cafile=str(ca));assert ctx.check_hostname and ctx.verify_mode==ssl.CERT_REQUIRED
    for name in dict.fromkeys(['localhost',endpoint.hostname]):
        c=http.client.HTTPSConnection(name,43790,context=ctx,timeout=10)
        try:
            c.connect();assert hashlib.sha256(c.sock.getpeercert(binary_form=True)).digest()==exact
            c.request('GET','/');r=c.getresponse();assert r.status==200 and r.getheader('X-Mrasim-Public-Shell')=='1';r.read()
        finally:c.close()
    return {'leaf_sha256':exact.hex(),'ca_sha256':hashlib.sha256(ca.read_bytes()).hexdigest(),'endpoint':settings['endpoint'],'local_tls_and_selected_endpoint_verified':True}
rec=subprocess.Popen([sys.executable,'-u',str(HERE/'capture.py'),'record',str(out)],env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
try:
    deadline=time.monotonic()+145
    while time.monotonic()<deadline and not (out/'capture-ready.json').exists():
        if rec.poll() is not None:raise RuntimeError('Final desktop recording exited')
        time.sleep(1)
    assert (out/'capture-ready.json').exists()
    if not step('native_installer_and_first_run',lambda:ps('native.ps1','-Installer',exe,'-Evidence',out,timeout=1800)):
        raise RuntimeError('Native installer/wizard blocked; no hidden provisioning')
    step('managed_listeners_running',lambda:ports(True))
    step('trusted_tls_endpoint_pin',certificate);step('standalone_worker_inactive_before',no_worker)
    step('visible_targeted_catalog_booking' if lane=='catalog' else 'visible_targeted_android_apk_fixtures' if lane=='android' else 'visible_business_and_role_journeys' if lane=='core' else 'visible_portal_matrix',lambda:py('browser.py',out/'browser',timeout=2400))
    if lane in ('core','android'):
        step('visible_native_management_apk_backup_stop',lambda:ps('management.ps1','-Evidence',out,timeout=1800))
        step('actual_native_apk_public_identity',lambda:verify_apks(root,out,data))
    else:step('visible_native_stop',lambda:ps('management.ps1','-Evidence',out,'-MatrixOnly',timeout=240))
    if step('actual_managed_listeners_stopped',lambda:ports(False)):
        step('standalone_worker_inactive_after_stop',no_worker)
        step('visible_shortcut_relaunch',lambda:ps('relaunch.ps1',timeout=120))
        step('actual_managed_listeners_restarted',lambda:ports(True))
        step('trusted_tls_after_restart',certificate)
        before=report['checks'].get('trusted_tls_endpoint_pin',{});after=report['checks'].get('trusted_tls_after_restart',{})
        step('same_tls_identity_after_restart',lambda:True if before.get('detail') and before.get('detail')==after.get('detail') else (_ for _ in ()).throw(RuntimeError('Certificate identity changed')))
        step('standalone_worker_inactive_after_restart',no_worker)
        step('visible_relogin_and_persisted_data',lambda:py('restart.py',out,'11' if lane in ('core','android','catalog') else lane,timeout=180))
        if lane=='android':
            if (HERE/'android_final_ui.py').is_file():
                step('actual_exported_apk_private_lan_ui',lambda:py('android_final_ui.py',out,timeout=2700))
            else:report['checks']['actual_exported_apk_private_lan_ui']={'status':'BLOCKED','reason':'Android helper not integrated; no alternate APK or endpoint substituted'}
    report['standard_segment_passed']=all(x['status']=='PASS' for x in report['checks'].values())
finally:
    save();(out/'capture.stop').touch()
    try:rec.wait(timeout=40)
    except subprocess.TimeoutExpired:rec.kill();rec.wait()
sys.exit(0 if report.get('standard_segment_passed') else 2)
