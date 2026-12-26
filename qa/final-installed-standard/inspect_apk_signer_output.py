"""Read-only official Windows SDK output comparison for exact exported APK artifacts."""
from pathlib import Path
import hashlib,os,re,subprocess,sys,tempfile,zipfile
p=Path(sys.argv[1]);expected='94ac4b32b2817101fca4abc15b85d721e0a15a9e0fb97d429ae891dde324ee32'
with p.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==expected
sdk=Path(os.environ.get('ANDROID_SDK_ROOT') or os.environ['ANDROID_HOME'])
bt=sorted((sdk/'build-tools').glob('*/aapt2.exe'),reverse=True)
assert bt
aapt=bt[0];signer=aapt.parent/'apksigner.bat';jar=aapt.parent/'lib'/'apksigner.jar'
print('SDK build tools version',aapt.parent.name)
def invoke(args):
    r=subprocess.run([str(x) for x in args],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=90)
    print('exit',r.returncode)
    return r.stdout.decode('utf-8',errors='replace')
with tempfile.TemporaryDirectory() as t,zipfile.ZipFile(p) as z:
    for label in ('venue-a-first','venue-a-update','venue-b-first'):
        n=next(x for x in z.namelist() if x.endswith('apk-exports/'+label+'.apk'))
        apk=Path(t)/(label+'.apk');apk.write_bytes(z.read(n));print('APK',label)
        badging=invoke([aapt,'dump','badging',apk])
        for l in badging.splitlines():
            if l.startswith('package:'):print('AAPT_PUBLIC',repr(l))
        m=re.search(r"package: name='([^']+)' versionCode='(\d+)'",badging)
        print('LEGACY_AAPT_MATCH',bool(m))
        sig=invoke([signer,'verify','--verbose','--print-certs',apk])
        for l in sig.splitlines():
            if 'Signer' in l and ('digest' in l or 'certificate' in l):print('BAT_SIGNER_PUBLIC',repr(l))
        matches=re.findall(r'Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})',sig)
        print('LEGACY_BAT_SIGNERS',len(matches))
        sig2=invoke(['java','-jar',jar,'verify','--verbose','--print-certs',apk])
        for l in sig2.splitlines():
            if 'Signer' in l and ('digest' in l or 'certificate' in l):print('JAR_SIGNER_PUBLIC',repr(l))
        matches2=re.findall(r'Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})',sig2)
        print('JAR_MATCHES',len(matches2))
