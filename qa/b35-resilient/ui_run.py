"""Record only actual UI actions on a newly built, verified Windows candidate."""
import json,os,pathlib,secrets,subprocess,sys,socket
from datetime import datetime, timezone
from run import OUT,ROOT,DATA,HERE,atomic,digest,event,child

def verify_candidate(folder):
    metas=list(folder.rglob('offline-installer-build.json'))
    assert len(metas)==1,'Expected exactly one official installer metadata file'
    meta=json.loads(metas[0].read_text(encoding='utf-8-sig'))
    exe=metas[0].with_name('MRASIM_Setup_Offline_QA.exe')
    assert exe.is_file() and exe.stat().st_size==int(meta['bytes'])
    expected_run=os.environ.get('MRASIM_PINNED_BUILD_RUN',os.environ['GITHUB_RUN_ID'])
    expected_sha=os.environ.get('MRASIM_PINNED_BUILD_SHA',os.environ['GITHUB_SHA'])
    assert str(meta['runId'])==expected_run and meta['commit']==expected_sha
    actual=digest(exe);assert actual==meta['sha256'].lower()
    if os.environ.get('MRASIM_PINNED_BUILD_RUN'):
        assert actual==os.environ['MRASIM_PINNED_EXE_SHA256']
        assert exe.stat().st_size==int(os.environ['MRASIM_PINNED_EXE_BYTES'])
    atomic(OUT/'source-identity.json',{'runId':str(meta['runId']),'commit':meta['commit'],'exeSha256':actual,'bytes':exe.stat().st_size,'verified':True,'newCandidate':True})
    return exe

def runtime_snapshot(stage):
    # Read-only connectivity and log metadata, not a transaction, API command,
    # restart, or substitute for a visible functional action.
    result={'utc':datetime.now(timezone.utc).isoformat(),'stage':stage,'listeners':{},'logMetadata':{}}
    for name,port in [('mysql',43306),('php',43900),('caddy',43789)]:
        try:
            with socket.create_connection(('127.0.0.1',port),timeout=1): result['listeners'][name]='OPEN'
        except OSError as error:result['listeners'][name]=type(error).__name__
    for name in ['caddy.log','php-cgi.log','mysql-start.log']:
        path=DATA/name
        if not path.is_file():continue
        try:
            # Do not export raw logs, which might contain credentials or tokens.
            with path.open('rb') as f:
                stat=path.stat();f.seek(max(0,stat.st_size-65536));tail=f.read().lower()
            result['logMetadata'][name]={'bytes':stat.st_size,'modifiedUtc':datetime.fromtimestamp(stat.st_mtime,timezone.utc).isoformat(),
               'diagnosticCounts':{k:tail.count(k.encode()) for k in ('fatal','panic','shutdown','stopping','connection refused','access denied','error','out of memory')}}
        except OSError as error:result['logMetadata'][name]={'readError':type(error).__name__}
    with (OUT/'runtime-diagnostics.jsonl').open('a',encoding='utf-8') as f:f.write(json.dumps(result)+'\n')
def main(exe):
    ident=json.loads((OUT/'source-identity.json').read_text(encoding='utf-8'))
    assert ident['verified'] and ident['exeSha256']==digest(exe)
    os.environ.update(PYTHONUTF8='1',PYTHONIOENCODING='utf-8',QA_TEMP_PASSWORD='QaT!'+secrets.token_hex(18),QA_OWNER_PASSWORD='QaN!'+secrets.token_hex(18),MRASIM_QA_INSTALL=str(ROOT),MRASIM_QA_DATA=str(DATA))
    if DATA.exists() or (ROOT/'runtime/ready.json').exists():
        raise RuntimeError('Runner not isolated; abort without mutation')
    ok=child('native-install-and-wizard',['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/'native.ps1'),'-Installer',str(exe),'-Evidence',str(OUT)],timeout=1500)
    if not ok:
        event('recorded-ui','BLOCKED',reason='Native GUI did not complete; no non-UI provisioning fallback')
        return
    # Owner login/password change verified via real wizard, not a direct request.
    event('installed-owner','PASS',source='native wizard user-visible overview')
    runtime_snapshot('before-browser')
    child('visible-browser-functional-and-inventory',[sys.executable,str(HERE/'browser.py'),str(OUT/'browser')],timeout=1600)
    runtime_snapshot('after-browser')
    if os.environ.get('MRASIM_PORTAL_SESSION_ONLY')=='1':
        event('windows-journey','COMPLETED')
        return
    # Native control center via installed shortcut, all operations via UIA controls.
    child('native-management-ui',['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/'management-ui.ps1'),'-Evidence',str(OUT)],timeout=1000)
    runtime_snapshot('after-management')
    event('windows-journey','COMPLETED')

if __name__=='__main__':
    try:
        if sys.argv[1]=='verify':
            exe=verify_candidate(pathlib.Path(sys.argv[2]).resolve());print(str(exe),flush=True)
        elif sys.argv[1]=='run':main(pathlib.Path(sys.argv[2]).resolve())
        else:raise ValueError('unknown mode')
    except Exception as e:event('orchestrator','FAIL',reason=type(e).__name__+': '+str(e)[:160]);raise
