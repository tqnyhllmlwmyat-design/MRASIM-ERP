"""Export actual hall/branch targets from the installed management bridge, preserving signer identities."""
from run import ROOT,DATA,OUT,atomic
import json, pathlib, shutil, subprocess,sys
out=pathlib.Path(sys.argv[1]).resolve();out.mkdir(parents=True,exist_ok=True)
report={}
def invoke(action,payload=None):
    proc=subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(ROOT/'deployment/windows/Management-Bridge.ps1'),'-Action',action,'-DataRoot',str(DATA)],input=json.dumps(payload or {},ensure_ascii=False).encode(),capture_output=True,timeout=360)
    m=[json.loads(l) for l in proc.stdout.decode('utf-8-sig',errors='replace').splitlines() if l.startswith('{')]
    r=next((x for x in reversed(m) if x.get('kind') in ('result','error')),None)
    assert proc.returncode==0 and r and r['kind']=='result',action+' failed'
    return r['data']
def export(label,target):
    res=invoke('export',{'destination':str(out/'raw'),'targetKind':target['kind'],'targetId':target['id']})
    source=pathlib.Path(res['file']);meta=source.with_suffix('.apk.json')
    assert source.is_file() and meta.is_file()
    final=out/(label+'.apk');shutil.copyfile(source,final);shutil.copyfile(meta,out/(label+'.apk.json'))
    m=json.loads(meta.read_text(encoding='utf-8-sig'))
    assert m.get('kind')==target['kind'] and m.get('targetId')==target['id'] and m.get('name')==target['name'],'Export target identity/name mismatch'
    report[label]={'status':'PASS','package':m['package'],'cert':m['certificateSha256'],'version':m['versionCode'],'target':target['id']}
    atomic(out/'export-report.json',report)
    return m
targets=invoke('status')['targets']
assert isinstance(targets,list) and all(isinstance(x,dict) and isinstance(x.get('kind'),str) and isinstance(x.get('id'),str) for x in targets),'Malformed target list: do not export ambiguous targets'
halls=[x for x in targets if x['kind']=='HALL'];branches=[x for x in targets if x['kind']=='BRANCH']
# No fabricated target IDs. If the fixture generation failed, use valid actual active records if available.
if len(halls)<2 or not branches:
    report['status']='BLOCKED';report['reason']='Fewer than two active real halls or one real branch';atomic(out/'export-report.json',report);sys.exit(2)
jobs=[('hall-a-v1',halls[0]),('hall-b-v1',halls[1]),('branch-a-v1',branches[0]),('hall-a-v2',halls[0])]
meta={}
for label,target in jobs:
    try:meta[label]=export(label,target)
    except Exception as e:report[label]={'status':'FAIL','reason':type(e).__name__+': '+str(e)[:180]};atomic(out/'export-report.json',report)
try:
    a,b,br,v2=[meta[k] for k in ('hall-a-v1','hall-b-v1','branch-a-v1','hall-a-v2')]
    assert len({a['package'],b['package'],br['package']})==3 and len({a['certificateSha256'],b['certificateSha256'],br['certificateSha256']})==3
    assert a['package']==v2['package'] and a['certificateSha256']==v2['certificateSha256'] and v2['versionCode']>a['versionCode']
    report['identityComparison']='PASS'
except Exception:report['identityComparison']='FAIL'
finally:atomic(out/'export-report.json',report)
if report['identityComparison']!='PASS':sys.exit(2)
