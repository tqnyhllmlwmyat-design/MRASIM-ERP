"""Run real APK installation/update in emulator without claiming a live Windows-server connection."""
import json,pathlib,re,subprocess,sys,time
root=pathlib.Path(sys.argv[1]);out=pathlib.Path('android-evidence');out.mkdir(exist_ok=True)
result={}
def adb(*args):return subprocess.check_output(['adb',*args],stderr=subprocess.STDOUT,text=True,timeout=120)
def meta(name):return json.loads((root/(name+'.apk.json')).read_text(encoding='utf-8-sig'))
def install(name):
    assert 'Success' in adb('install','-r',str(root/(name+'.apk')))
    return meta(name)
def info(package):
    text=adb('shell','dumpsys','package',package)
    uid=re.search(r'userId=(\d+)',text);first=re.search(r'firstInstallTime=([^\r\n]+)',text);ver=re.search(r'versionCode=(\d+)',text)
    assert uid and first and ver,package
    return {'uid':uid[1],'firstInstallTime':first[1].strip(),'versionCode':int(ver[1])}
def save(): (out/'runtime.json').write_text(json.dumps(result,indent=2))
try:
    a=install('hall-a-v1');before=info(a['package'])
    b=install('hall-b-v1');branch=install('branch-a-v1')
    bbefore=info(b['package']);brbefore=info(branch['package'])
    assert len({before['uid'],bbefore['uid'],brbefore['uid']})==3
    updated=install('hall-a-v2');after=info(updated['package'])
    assert before['uid']==after['uid'] and before['firstInstallTime']==after['firstInstallTime'] and after['versionCode']>before['versionCode']
    assert info(b['package'])==bbefore and info(branch['package'])==brbefore
    result.update(sideBySide=True,updatePreservesIdentity=True,otherTargetsUnchanged=True,before=before,after=after)
    save()
    for m in (updated,b,branch):
        try:
            adb('logcat','-c')
            launch=adb('shell','am','start','-W','-n',m['package']+'/org.mrasim.app.MainActivity')
            assert 'Error' not in launch, launch
            time.sleep(4)
            assert m['package'] in adb('shell','dumpsys','activity','activities')
            assert 'FATAL EXCEPTION' not in adb('logcat','-d','-s','AndroidRuntime:E')
            (out/(m['package']+'.png')).write_bytes(subprocess.check_output(['adb','exec-out','screencap','-p'],timeout=30))
            result[m['package']]='LAUNCHED'
        except Exception as e:result[m['package']]='FAILED: '+type(e).__name__
        save()
    assert all(result[m['package']]=='LAUNCHED' for m in (updated,b,branch))
    result['liveWindowsServerConnection']='NOT_TESTED: isolated emulator job'
finally:save()
