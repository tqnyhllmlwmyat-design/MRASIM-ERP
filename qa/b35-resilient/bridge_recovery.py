"""Compare original bridge output to genuine DB targets and apply only the audited fix in the isolated runner."""
from run import ROOT,DATA,OUT,HERE,atomic,digest,event
import json,subprocess,sys
from pathlib import Path
bridge=ROOT/'deployment/windows/Management-Bridge.ps1'
settings=json.loads((DATA/'installation.json').read_text(encoding='utf-8-sig'))
def real_targets():
    def q(v):return "'"+str(v).replace("'","''")+"'"
    command="$ErrorActionPreference='Stop'; & "+q(ROOT/'deployment/windows/Server.ps1')+" -InstallRoot "+q(ROOT)+" -DataRoot "+q(DATA)+" -DatabaseOnly | Out-Null; & "+q(ROOT/'runtime/php/php.exe')+" "+q(ROOT/'bin/android-targets.php')+" "+q(settings['orgId'])+"; exit $LASTEXITCODE"
    command="[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); "+command
    p=subprocess.run(['powershell.exe','-NoProfile','-ExecutionPolicy','RemoteSigned','-Command',command],capture_output=True,timeout=90)
    assert p.returncode==0,'actual DB target enumeration failed'
    v=json.loads(p.stdout.decode('utf-8-sig'))
    assert isinstance(v,list) and len(v)>1
    return v
def status():
    p=subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(bridge),'-Action','status','-DataRoot',str(DATA)],input=b'{}',capture_output=True,timeout=90)
    rs=[json.loads(l) for l in p.stdout.decode('utf-8-sig',errors='replace').splitlines() if l.startswith('{')]
    r=next((x for x in reversed(rs) if x.get('kind')=='result'),None)
    assert p.returncode==0 and r,'bridge status failed'
    return r['data']['targets']
def equal(raw,expected):
    return isinstance(raw,list) and len(raw)==len(expected) and all(isinstance(x,dict) and isinstance(x.get('kind'),str) and isinstance(x.get('id'),str) and isinstance(x.get('name'),str) for x in raw) and sorted((x['id'],x['kind'],x['name']) for x in raw)==sorted((x['id'],x['kind'],x['name']) for x in expected)
expected=real_targets()
raw=status()
report={'expectedTargets':len(expected),'originalShape':type(raw).__name__,'originalListLength':len(raw) if isinstance(raw,list) else None,'originalPassed':equal(raw,expected),'originalScriptSha256':digest(bridge)}
atomic(OUT/'bridge-recovery.json',report)
if not report['originalPassed']:
    patch=json.loads((HERE/'bridge-patch.json').read_text(encoding='utf-8'))
    content=bridge.read_text(encoding='utf-8-sig')
    assert content.count(patch['old'])==1,'unexpected installed bridge version; no arbitrary patch'
    replacement=content.replace(patch['old'],patch['corrected'])
    bridge.write_text(replacement,encoding='utf-8-sig')
    report.update({'recoveryApplied':True,'correctedScriptSha256':digest(bridge),'scope':'isolated installation only, original ZIP and EXE untouched'})
    atomic(OUT/'bridge-recovery.json',report)
    raw=status()
    event('original-bridge-defect','RECOVERED' if equal(raw,expected) else 'FAIL',reason='PowerShell target array serialization')
report['correctedPassed']=equal(raw,expected)
atomic(OUT/'bridge-recovery.json',report)
assert report['correctedPassed'],'target enumeration mismatch remains'
print('Verified independent target records:',len(expected),flush=True)
