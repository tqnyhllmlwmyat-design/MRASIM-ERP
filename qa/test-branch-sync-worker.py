import os, pathlib, shutil, subprocess, sys, tempfile, time, threading, json
php, ps=sys.argv[1:3]
repo=pathlib.Path(__file__).resolve().parents[1]
def check(v,msg):
    if not v: raise AssertionError(msg)
    print('PASS',msg,flush=True)
def wait_for(test,timeout=30):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        if test(): return True
        time.sleep(.25)
    return False
def run(cmd,**kw): return subprocess.run(cmd,capture_output=True,text=True,**kw)
with tempfile.TemporaryDirectory(prefix='MRASIM worker QA ') as tmp:
    root=pathlib.Path(tmp).resolve(); install=root/'install';data=root/'data';store=data/'storage'
    for d in [install/'bin',install/'app',install/'sync',install/'deployment/windows',data]: d.mkdir(parents=True)
    cli=install/'bin/branch-sync-worker.php'
    shutil.copy2(repo/'src/bin/branch-sync-worker.php',cli)
    shutil.copy2(repo/'src/sync/BranchSyncRunLock.php',install/'sync')
    for name in ['Branch-Sync-Worker.ps1','Branch-Sync-Lifecycle.ps1','Runtime-NativePowerShell.ps1']: shutil.copy2(repo/'src/deployment/windows'/name,install/'deployment/windows')
    # Model the protected DataRoot DACL established by managed setup.
    acl_env=os.environ.copy();acl_env['MRASIM_FIXTURE_DATA']=str(data)
    setup_acl="$p=$env:MRASIM_FIXTURE_DATA;$a=Get-Acl -LiteralPath $p;$a.SetAccessRuleProtection($true,$false);foreach($r in $a.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){$a.RemoveAccessRuleSpecific($r)};$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;foreach($v in @($sid,'S-1-5-18','S-1-5-32-544')){$s=[Security.Principal.SecurityIdentifier]::new($v);$r=[Security.AccessControl.FileSystemAccessRule]::new($s,'FullControl','ContainerInherit,ObjectInherit','None','Allow');$a.AddAccessRule($r)};Set-Acl -LiteralPath $p -AclObject $a"
    run([ps,'-NoProfile','-Command',setup_acl],env=acl_env,check=True)
    store.mkdir()
    (data/'installation.json').write_text('{}')
    (store/'app.key').write_text('f'*64)
    state=data/'test-mode';state.write_text('BRANCH_ACTIVE')
    events=data/'test-events';events.write_text('')
    # Test-only stand-in isolates launcher and gate; real sender has independent HTTPS+MySQL tests.
    (install/'app/config.php').write_text("""<?php return ['storage'=>getenv('MRASIM_STORAGE'),'db_dsn'=>getenv('MRASIM_DB_DSN'),'db_user'=>getenv('MRASIM_DB_USER'),'db_password'=>getenv('MRASIM_DB_PASSWORD'),'secret'=>trim(file_get_contents(getenv('MRASIM_STORAGE').'/app.key'))];""")
    (install/'sync/BranchRuntimeBootstrap.php').write_text("""<?php
class Database {function __construct(array $cfg){if($cfg['db_password']!=='engineering-fixture-dpapi-secret-X')throw new RuntimeException('wrong fixture credential');}}
class BranchRuntimeBootstrap {
 static function open(Database $db):?self{if(self::state()==='EXPIRED')throw new RuntimeException('fixture secret must not leak');return self::state()==='STANDALONE'?null:new self;}
 private static function state():string{return trim(file_get_contents(dirname(getenv('MRASIM_STORAGE')).'/test-mode'));}
 function mode():string{return in_array(self::state(),['RETRY','MORE'],true)?'BRANCH_ACTIVE':self::state();}
 function sender():self{return $this;}
 function synchronize(int $n):array {if($n!==1)throw new RuntimeException('unbounded flush');file_put_contents(dirname(getenv('MRASIM_STORAGE')).'/test-events',"tick\\n",FILE_APPEND|LOCK_EX);return ['policy'=>['status'=>self::state()==='RETRY'?'RETRY':'UNCHANGED'],'delivered'=>self::state()==='MORE'?1:0,'retry'=>self::state()==='RETRY'?1:0,'pending'=>self::state()==='MORE'||self::state()==='RETRY'?1:0];}
}
""")
    env=os.environ.copy();env.update(MRASIM_STORAGE=str(store),MRASIM_DB_DSN='mysql:host=127.0.0.1;port=43306;dbname=mrasim;charset=utf8mb4',MRASIM_DB_USER='mrasim_app',MRASIM_DB_PASSWORD='engineering-fixture-dpapi-secret-X')
    env.pop('MRASIM_APP_KEY',None)
    def call(mode,code): 
        r=run([php,'-d','display_errors=0','-d','log_errors=0',str(cli),mode],env=env)
        if r.returncode!=code:
            import re
            idx=iter(range(31,80))
            diagnostic=install/'bin/fixture-diagnostic.php'
            src=cli.read_text().replace("catch(Throwable $e){return 10;}","catch(Throwable $e){fwrite(STDERR,get_class($e).' @ '.basename($e->getFile()).':'.$e->getLine());return 89;}")
            src=re.sub(r'return 10;',lambda m:'return '+str(next(idx))+';',src)
            diagnostic.write_text(src)
            d=run([php,str(diagnostic),mode],env=env)
            diagnostic.unlink()
            print('fixture-only guard diagnostic',r.returncode,d.returncode,d.stderr,flush=True)
        check(r.returncode==code and not r.stdout.strip() and not r.stderr.strip(),f'actual CLI {mode} expected safe status {code}, got {r.returncode}')
    def ticks(): return len(events.read_text().splitlines())
    call('probe',0);check(ticks()==0,'verified probe never flushes')
    call('once',0);check(ticks()==1,'active CLI flush exactly one batch')
    state.write_text('MORE');call('once',20)
    state.write_text('RETRY');call('once',21)
    for mode in ('STANDALONE','CENTRAL_FENCED','EXPIRED'):
        before=ticks();state.write_text(mode);call('probe',10);call('once',10);check(ticks()==before,'no work for runtime '+mode)
    state.write_text('BRANCH_ACTIVE')
    for marker in (data/'branch-seed.pending',data/'recovery.pending',store/'.migration-quarantine'):
        marker.write_text('quarantine');before=ticks();call('probe',10);call('once',10);check(ticks()==before,'quarantine marker blocks work '+marker.name);marker.unlink()
    stop=data/'.branch-sync-stop';stop.write_text('stop');before=ticks();call('probe',0);call('once',10);check(ticks()==before,'stop marker allows verification probe only, never delivery');stop.unlink()
    holder=root/'hold.php';holder.write_text("""<?php $f=fopen($argv[1],'c+b');flock($f,LOCK_EX);file_put_contents($argv[2],'ready');sleep(30);""")
    for name in ('.maintenance.lock','.branch-sync-flush.lock'):
        ready=root/'ready';p=subprocess.Popen([php,str(holder),str(store/name),str(ready)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            check(wait_for(ready.exists,10),'isolated lock acquired '+name)
            before=ticks();call('once',22);check(ticks()==before,'cooperative locked work never overlaps')
        finally:
            p.terminate();p.wait(timeout=10);ready.unlink(missing_ok=True)
    # Test actual PowerShell managed process startup and stop using same PHP
    # executable + mock DB-listener identity (no actual MySQL data touched).
    runtime=install/'runtime';shutil.copytree(pathlib.Path(php).parent,runtime/'php')
    php_run=runtime/'php/php.exe'
    fake_mysql=runtime/'mysql/bin';shutil.copytree(pathlib.Path(php).parent,fake_mysql)
    shutil.copy2(fake_mysql/'php.exe',fake_mysql/'mysqld.exe')
    ctrl=install/'deployment/windows/Branch-Sync-Worker.ps1'
    DP=run([ps,'-NoProfile','-Command',"'engineering-fixture-dpapi-secret-X' | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString"],check=True)
    (data/'database.dpapi').write_text(DP.stdout.strip())
    e=os.environ.copy();e['PHPRC']=str(fake_mysql)
    listener=subprocess.Popen([str(fake_mysql/'mysqld.exe'),'-S','127.0.0.1:43306','-t',str(root)],env=e,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    def control(mode):
        q=run([ps,'-NoProfile','-File',str(ctrl),'-InstallRoot',str(install),'-DataRoot',str(data),'-Mode',mode])
        if q.returncode: raise RuntimeError('Control '+mode+' failed: '+q.stdout+q.stderr)
    def worker_count():
        return int(run([ps,'-NoProfile','-Command',f"@(Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object {{$_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.Contains('{ctrl}') -and $_.CommandLine.Contains('-Mode Run')}}).Count"],check=True).stdout.strip())
    try:
        check(wait_for(lambda: (r:=run([ps,'-NoProfile','-Command',"(Get-NetTCPConnection -LocalPort 43306 -State Listen -ErrorAction SilentlyContinue | Measure-Object).Count"])).stdout.strip()=='1',20),'isolated fixture listener ready')
        state.write_text('STANDALONE');before=ticks();control('Start');time.sleep(2);check(worker_count()==0 and ticks()==before,'standalone server does not start a worker process')
        state.write_text('BRANCH_ACTIVE');control('Start')
        started=wait_for(lambda:ticks()>before,20)
        if not started:
            old=ctrl.read_text()
            diagnostic=old.replace("if((Test-BranchSyncBlocked ($Tick -eq 'once')) -or !(Test-BranchSyncDatabaseOwner)){return 10}","Write-Host ('fixture blocked='+(Test-BranchSyncBlocked ($Tick -eq 'once'))+' owner='+(Test-BranchSyncDatabaseOwner));if((Test-BranchSyncBlocked ($Tick -eq 'once')) -or !(Test-BranchSyncDatabaseOwner)){return 10}")
            diagnostic=diagnostic.replace("if(!(Test-BranchSyncPrivateAcl $root $true) -or !(Test-BranchSyncPrivateAcl $storage $false) -or !(Test-BranchSyncPrivateAcl $secret.FullName $false)){return 10}","Write-Host ('fixture rootACL='+(Test-BranchSyncPrivateAcl $root $true)+' storageACL='+(Test-BranchSyncPrivateAcl $storage $false)+' secretACL='+(Test-BranchSyncPrivateAcl $secret.FullName $false));if(!(Test-BranchSyncPrivateAcl $root $true) -or !(Test-BranchSyncPrivateAcl $storage $false) -or !(Test-BranchSyncPrivateAcl $secret.FullName $false)){return 10}")
            diagnostic=diagnostic.replace("return [int]$LASTEXITCODE","Write-Host ('fixture php exit='+$LASTEXITCODE);return [int]$LASTEXITCODE").replace("if($code -ne 0){return}","Write-Host ('fixture probe exit='+$code);return").replace("$lease=Open-BranchSyncFileLock $root '.branch-sync-worker.lock'\n if(!$lease){return}","$lease=Open-BranchSyncFileLock $root '.branch-sync-worker.lock'\n Write-Host ('fixture lifetime available='+[bool]$lease);if(!$lease){return}")
            try:
                ctrl.write_text(diagnostic)
                q=run([ps,'-NoProfile','-File',str(ctrl),'-InstallRoot',str(install),'-DataRoot',str(data),'-Mode','Start'],timeout=25)
                print('fixture-only controller diagnostic',q.returncode,q.stdout,q.stderr,flush=True)
            finally: ctrl.write_text(old)
        check(started,'background verified worker uses DPAPI and runs automatic pass')
        control('Start');check(wait_for(lambda:worker_count()==1,8),'repeat startup does not spawn overlapping worker')
        # No duplicate worker can flush even when launched directly; strict
        # lifetime FileShare.None lock acquired inside Run.
        before=ticks()
        extra=subprocess.Popen([ps,'-NoProfile','-File',str(ctrl),'-InstallRoot',str(install),'-DataRoot',str(data),'-Mode','Run'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        extra.wait(timeout=10);check(worker_count()==1,'second Run process exits without obtaining lifetime lock')
        control('Stop');check(wait_for(lambda:worker_count()==0,15) and stop.exists(),'stop marker and cooperative lifetime release verified')
        before=ticks();time.sleep(3);check(ticks()==before,'no delivery after stop acknowledgement')
        control('Start');check(wait_for(lambda:ticks()>before,20) and not stop.exists(),'service restart re-verifies and resumes work')
        state.write_text('EXPIRED');check(wait_for(lambda:worker_count()==0,20),'expired activation exits worker')
        before=ticks();control('Start');time.sleep(2);check(worker_count()==0 and ticks()==before,'expired runtime will not restart')
    finally:
        try: control('Stop')
        except Exception: pass
        listener.terminate();listener.wait(timeout=10)
for name in ('Server.ps1','Stop-ManagedServer.ps1','Branch-Sync-Worker.ps1','Branch-Sync-Lifecycle.ps1'):
    path=repo/'src/deployment/windows'/name
    e=os.environ.copy();e['MRASIM_PARSE_FILE']=str(path)
    q=run([ps,'-NoProfile','-Command',"$t=$null;$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile($env:MRASIM_PARSE_FILE,[ref]$t,[ref]$e);if($e.Count){$e|Out-String|Write-Error;exit 1}"],env=e)
    check(q.returncode==0,'PowerShell parser accepted actual managed lifecycle '+name)
print('Windows local branch scheduler contract verified; fixture not a production DB or peer.')
