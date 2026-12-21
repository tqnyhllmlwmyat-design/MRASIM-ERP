"""Install distinct real APKs side by side and update the same signed app."""
from pathlib import Path
import json,re,subprocess,sys
root=Path(sys.argv[1]);out=Path('reports/android-runtime');out.mkdir(parents=True,exist_ok=True)
def adb(*args):return subprocess.check_output(['adb',*args],stderr=subprocess.STDOUT,text=True)
def meta(name):return json.loads((root/(name+'.apk.json')).read_text(encoding='utf-8-sig'))
def install(name):
    result=adb('install','-r',str(root/(name+'.apk')))
    assert 'Success' in result,result
    return meta(name)
def package_info(package):
    text=adb('shell','dumpsys','package',package)
    uid=re.search(r'userId=(\d+)',text);first=re.search(r'firstInstallTime=([^\r\n]+)',text)
    version=re.search(r'versionCode=(\d+)',text)
    assert uid and first and version,text
    return {'uid':uid[1],'firstInstallTime':first[1].strip(),'versionCode':int(version[1])}
a=install('hall-a-v1');before=package_info(a['package'])
b=install('hall-b-v1');branch=install('branch-a-v1')
assert len({package_info(m['package'])['uid'] for m in [a,b,branch]})==3
updated=install('hall-a-v2');after=package_info(a['package'])
assert before['uid']==after['uid'] and before['firstInstallTime']==after['firstInstallTime'] and after['versionCode']==2
restored=install('hall-a-restored');after_restore=package_info(a['package'])
assert after_restore['uid']==before['uid'] and after_restore['firstInstallTime']==before['firstInstallTime'] and after_restore['versionCode']>after['versionCode']
for m in [restored,b,branch]:
    result=adb('shell','am','start','-W','-n',m['package']+'/org.mrasim.app.MainActivity')
    assert 'Error' not in result,result
    text=adb('shell','dumpsys','activity','activities');assert m['package'] in text
    screenshot=subprocess.check_output(['adb','exec-out','screencap','-p'])
    (out/(m['kind'].lower()+'-'+m['targetId'][:8]+'.png')).write_bytes(screenshot)
    assert 'Unable to start activity' not in adb('logcat','-d','-s','AndroidRuntime:E')
(out/'android-runtime.json').write_text(json.dumps({'sideBySide':True,'separateAppUids':True,'updateRetainsInstallIdentity':True,'before':before,'after':after,'afterRestore':after_restore,'devices':adb('shell','getprop','ro.build.version.release')},indent=2))
print('PASS: independently signed apps installed together; hall update kept its UID and original install time; activities launched.')
