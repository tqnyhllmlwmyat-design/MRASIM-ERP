"""Supervisor: continuous desktop capture of the exact, already verified Build 47 EXE."""
import hashlib,json,os,pathlib,secrets,subprocess,sys,time
HERE=pathlib.Path(__file__).resolve().parent;ROOT=HERE.parents[2];OLD=ROOT/'qa/b35-resilient'
OUT=pathlib.Path(sys.argv[2]).resolve();OUT.mkdir(parents=True,exist_ok=True)
SOURCE_RUN='52389667702';SOURCE_ARTIFACT='18089293560';SOURCE_SHA='cf6c0c6891ce9c7e264145618e47183638e8e934'
STATUS={'sourceRun':SOURCE_RUN,'sourceArtifact':SOURCE_ARTIFACT,'sourceCommit':SOURCE_SHA,'stages':{},'limitations':['QA synthetic data. No direct API or SQL writes in recorded journeys.','Rendered screens or opened dialogs do not prove all business actions.','Legacy and modular scopes are reported independently. Physical phone and multi-PC synchronization are not part of this one-VM video.']}
def save():
 p=OUT/'recording-status.json';t=p.with_suffix('.tmp');t.write_text(json.dumps(STATUS,ensure_ascii=False,indent=2),encoding='utf-8');t.replace(p)
def verify(folder):
 files=list(folder.rglob('offline-installer-build.json'));assert len(files)==1
 m=json.loads(files[0].read_text(encoding='utf-8-sig'));exe=files[0].with_name('MRASIM_Setup_Offline_QA.exe');assert exe.is_file()
 assert str(m['runId'])==SOURCE_RUN and m['commit']==SOURCE_SHA and m['build']==47 and m['distributionApproved'] is False and m['published'] is False
 with exe.open('rb') as f:h=hashlib.file_digest(f,'sha256').hexdigest()
 assert h==m['sha256'].lower() and exe.stat().st_size==m['bytes']
 STATUS['exactInstaller']={'verified':True,'sha256':h,'bytes':exe.stat().st_size};save();return exe

def stage(label,cmd,timeout,env):
 STATUS['stages'][label]={'status':'STARTED'};save();print('STAGE START',label,flush=True)
 try:
  result=subprocess.run(cmd,timeout=timeout,env=env)
  STATUS['stages'][label]={'status':'PASS' if result.returncode==0 else 'INCOMPLETE','exit':result.returncode}
 except subprocess.TimeoutExpired:STATUS['stages'][label]={'status':'TIMEOUT'}
 save();return STATUS['stages'][label]['status']=='PASS'

exe=verify(pathlib.Path(sys.argv[1]));os.environ['MRASIM_VIDEO_NAME']='MRASIM_Build47_Independent_Recorded_Journey.mp4'
env=os.environ.copy();env.update(PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility --remote-debugging-port=9222')
if (pathlib.Path(env['LOCALAPPDATA'])/'MRASIM'/'installation.json').exists():raise RuntimeError('Fresh Windows runner required')
rec=subprocess.Popen([sys.executable,'-u',str(OLD/'capture.py'),'record',str(OUT)],env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
try:
 until=time.monotonic()+145
 while time.monotonic()<until and not (OUT/'capture-ready.json').exists():
  if rec.poll() is not None:raise RuntimeError('Desktop recorder exited before frame confirmation')
  time.sleep(1)
 assert (OUT/'capture-ready.json').exists(),'No actual desktop frame confirmation'
 print('CAPTURE_CONFIRMED — exact installer; no backend recovery',flush=True)
 if not stage('actual-visible-native-installer',['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/'native-install.ps1'),'-Installer',str(exe),'-Evidence',str(OUT)],1250,env):raise RuntimeError('Installer GUI not verified; stopping without backend fallback')
 native=OUT/'native';native.mkdir(exist_ok=True)
 ok=stage('three-step-wizard-and-modular-UI',[sys.executable,'-u',str(HERE/'journey.py'),str(native)],1600,env)
 if not ok:raise RuntimeError('Native journey failed; no backend provisioning/login fallback')
 report=json.loads((native/'native-modular.json').read_text(encoding='utf-8'));env['MRASIM_RECORD_NATIVE_PORT']=str(report.get('cdpPort',9222));env['MRASIM_MANAGEMENT_ALREADY_OPEN']='1'
 stage('native-management-visible-backup-and-Android',['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(OLD/'management-ui.ps1'),'-Evidence',str(OUT)],650,env)
 stage('retained-legacy-owner-customer-supplier-and-finance-visible-journey',[sys.executable,'-u',str(OLD/'browser.py'),str(OUT/'legacy')],1900,env)
 STATUS['completedJourneys']=True;save()
finally:
 (OUT/'capture.stop').touch()
 try:rec.wait(timeout=45)
 except subprocess.TimeoutExpired:rec.kill();rec.wait()
