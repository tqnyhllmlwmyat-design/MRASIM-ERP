"""One immutable Expanded-Recovery actual Windows native desktop visual supplement."""
import pathlib,sys,os,json,hashlib,secrets,subprocess,time,shutil,tempfile,re
from display import change,observe
from wizard_patch import transform
HERE=pathlib.Path(__file__).resolve().parent
STD=HERE.parent/'final-installed-standard'
candidate=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve();out.mkdir()
source=json.loads((candidate/'source-identity.json').read_text(encoding='utf-8'));exe=candidate/'MRASIM_Setup_Offline_QA.exe'
with exe.open('rb') as f: assert hashlib.file_digest(f,'sha256').hexdigest()==source['candidate']['exe_sha256']
pin=json.loads((HERE/'candidate-pin.json').read_text(encoding='utf-8'))
assert source['verified'] and source['scope']=='FINAL_INSTALLER_UI' and source['candidate']==pin['candidate'] and source['recorder_commit']==pin['recorder_commit']
assert source['candidate']['build_run_id']>0
assert exe.stat().st_size==source['candidate']['exe_bytes']
assert not(pathlib.Path(os.environ['ProgramFiles'])/'MRASIM').exists()
assert not(pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM').exists()
for filename in ['source-identity.json','official-delivery-receipt.json']:shutil.copyfile(candidate/filename,out/filename)
env=dict(os.environ,PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),MRASIM_PORTAL_MATRIX='11',MRASIM_REQUIRE_NON_LOOPBACK='0')
for key in ('GITHUB_TOKEN','GH_TOKEN','MRASIM_ARTIFACT_TOKEN'):env.pop(key,None)
def dump(p,j): p.write_text(json.dumps(j,indent=2,ensure_ascii=False),encoding='utf-8')
def ps(script,*args,timeout=600):
 subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(script),*map(str,args)],env=env,timeout=timeout,check=True)
def capture_clip(folder,action):
 folder.mkdir();v_env=dict(env,MRASIM_VIDEO_NAME='MRASIM_Native_Desktop_Visual.mp4')
 ps(HERE/'minimize-consoles.ps1',timeout=30)
 capture=STD/'capture.py'
 rec=subprocess.Popen([sys.executable,'-u',str(capture),'record',str(folder)],env=v_env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 error=None
 try:
  deadline=time.monotonic()+120
  while time.monotonic()<deadline and not(folder/'capture-ready.json').exists():
   assert rec.poll() is None;time.sleep(.5)
  assert (folder/'capture-ready.json').exists()
  action(folder)
 except Exception as e:error=e
 finally:
  (folder/'capture.stop').touch()
  try:rec.wait(timeout=45)
  except subprocess.TimeoutExpired:rec.kill();rec.wait()
  subprocess.run([sys.executable,'-u',str(capture),'finalize',str(folder)],env=v_env,check=True,timeout=600)
  video=json.loads((folder/'video-summary.json').read_text())
  assert video['continuous'] and video['joined'],'Video not continuous; evidence retained honestly'
 if error:raise error
def first(folder):
 with tempfile.TemporaryDirectory(prefix='native-visual-wizard-',dir=os.environ['RUNNER_TEMP']) as td:
  t=pathlib.Path(td)
  shutil.copyfile(STD/'native.ps1',t/'native.ps1')
  wizard=transform((STD/'wizard.ps1').read_text(encoding='utf-8-sig'))
  (t/'wizard.ps1').write_text(wizard,encoding='utf-8-sig')
  ps(t/'native.ps1','-Installer',exe,'-Evidence',folder,timeout=1800)
 ps(HERE/'native-visual.ps1','-Evidence',folder,'-Tag','primary',timeout=600)
def smaller(folder):
 ps(HERE/'native-visual.ps1','-Evidence',folder,'-Tag','small',timeout=600)
result={'scope':'ACTUAL_INSTALLED_NATIVE_VISUAL_ONLY','source':source,'no_edge_substitution':True,'notes':'Representative visible observation, not full functional acceptance. No hidden app mutations. Separate video files for each real display mode.'}
before=observe();result['initial_display']=before
try:
 result['primary_display']=change(1920,1080);dump(out/'visual-run.json',result)
 if not result['primary_display']['target_confirmed']:raise RuntimeError('Actual maximum requested 1920x1080 mode unavailable; do not simulate')
 capture_clip(out/'primary',first)
 result['primary_finished']=True;dump(out/'visual-run.json',result)
 result['smaller_display']=change(1366,768);dump(out/'visual-run.json',result)
 if result['smaller_display']['target_confirmed']:
  capture_clip(out/'small',smaller);result['smaller_finished']=True
 else:result['smaller_finished']=False;result['smaller_reason']='Actual monitor does not expose requested mode or OS refused it; no simulated viewport'
finally:
 result['final_display']=observe()
 expected={'overview','booking-form','desk','bookings','calendar','documents','operations','approvals','suppliers','finance','reports','organization','resources','roles','audit','notifications','sync'}
 result['expected_cases_per_mode']=sorted(expected);result['mode_results']={}
 for folder,tag in [('primary','primary'),('small','small')]:
  report=out/folder/(tag+'-visual-cases.json')
  if report.is_file():
   observed=json.loads(report.read_text(encoding='utf-8-sig'));cases=observed['cases']
   actual={c['id'] for c in cases if c['status']=='OBSERVED'}
   lower={c['id'] for c in cases if c.get('deliberate_reveal') and c.get('lower')}
   result['mode_results'][folder]={'observed':len(actual),'expected':len(expected),'missing':sorted(expected-actual),'lower_proofs':sorted(lower),'complete':actual==expected and len(cases)==len(expected) and {'booking-form','sync'}<=lower}
  else: result['mode_results'][folder]={'complete':False,'missing':sorted(expected)}
 result['visual_scope_complete']=all(m['complete'] for m in result['mode_results'].values()) and result.get('primary_display',{}).get('target_confirmed') is True and result.get('smaller_display',{}).get('target_confirmed') is True
 # Seal only genuine public proof, without test credentials or database.
 result['evidence']=[]
 for p in sorted(out.rglob('*')):
  if p.suffix.lower() not in ('.png','.mp4','.json','.jsonl','.mkv') or p.name=='visual-run.json':continue
  with p.open('rb') as f:d=hashlib.file_digest(f,'sha256').hexdigest()
  result['evidence'].append({'path':p.relative_to(out).as_posix(),'sha256':d,'bytes':p.stat().st_size})
 dump(out/'visual-run.json',result)

if not result['visual_scope_complete']:sys.exit(2)
