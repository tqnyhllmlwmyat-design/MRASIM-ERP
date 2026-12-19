"""Exercise the installed native management bridge against the real QA institution."""
import json
import os
from pathlib import Path
import secrets
import subprocess

install=Path(os.environ['MRASIM_QA_INSTALL'])
data=Path(os.environ['MRASIM_QA_DATA'])
report=Path(os.environ['MRASIM_QA_MANAGEMENT_REPORT'])
destination=report.parent/'management-outputs'
phrase='Synthetic-recovery-'+secrets.token_hex(16)
checks={}
def invoke(action,payload=None,accepted=True):
    result=subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned',
        '-File',str(install/'deployment/windows/Management-Bridge.ps1'),'-Action',action,'-DataRoot',str(data)],
        input=json.dumps(payload or {}).encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=360)
    messages=[]
    for line in result.stdout.decode('utf-8-sig',errors='replace').splitlines():
        if line.startswith('{'):
            messages.append(json.loads(line))
    terminal=next((m for m in reversed(messages) if m.get('kind') in ['result','error']),None)
    assert terminal,(action,'no terminal response')
    if accepted:
        assert result.returncode==0 and terminal['kind']=='result',(action,terminal)
        return terminal['data']
    assert result.returncode!=0 and terminal['kind']=='error',(action,'unexpected acceptance')

try:
    assert invoke('status')['name'];checks['status']=True
    invoke('backup',{'destination':str(destination),'passphrase':'short','confirm':'short'},False)
    checks['shortRecoveryPhraseRejected']=True
    payload={'destination':str(destination),'passphrase':phrase,'confirm':phrase,'time':'23:58'}
    backup=invoke('backup',payload)
    assert Path(backup['file']).is_file() and len(backup['sha256'])==64
    checks['realEncryptedBackup']=True
    invoke('schedule',payload)
    assert invoke('status')['scheduled'];checks['realSchedule']=True
    invoke('disable')
    assert not invoke('status')['scheduled'];checks['disableSchedule']=True
    exported=invoke('export',{'destination':str(destination)})
    assert Path(exported['file']).is_file() and len(exported['sha256'])==64
    checks['realApkExport']=True
    invoke('stop',{'confirmStop':False},False);checks['stopRequiresConfirmation']=True
finally:
    report.write_text(json.dumps({'source':'installed PowerShell/MySQL','checks':checks},indent=2))
    phrase=None
print('PASS native management backup, scheduling, APK export and validation')
