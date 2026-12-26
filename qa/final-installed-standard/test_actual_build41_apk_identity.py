"""Read-only actual exported APK public verification; no install or live TLS claim."""
from pathlib import Path
import hashlib,os,sys,tempfile,zipfile
from android_final_ui import public_identity
p=Path(sys.argv[1])
with p.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='94ac4b32b2817101fca4abc15b85d721e0a15a9e0fb97d429ae891dde324ee32'
sdk=Path(os.environ.get('ANDROID_SDK_ROOT') or os.environ['ANDROID_HOME'])
with tempfile.TemporaryDirectory() as t,zipfile.ZipFile(p) as z:
    dest=Path(t);(dest/'apk-exports').mkdir()
    paths=['apk-public-identity.json']
    for label in ('venue-a-first','venue-a-update','venue-b-first'):paths.extend(['apk-exports/'+label+'.apk','apk-exports/'+label+'.apk.json'])
    for relative in paths:
        candidates=[n for n in z.namelist() if n==relative or n.endswith('/'+relative)]
        assert len(candidates)==1
        (dest/relative).write_bytes(z.read(candidates[0]))
    items=public_identity(dest,sdk)
    assert len(items)==3
    for item in items:
        print('PASS actual original exported APK public identity',item['apk'].name,item['version'],item['signer'])
print('All exact native/public receipt hashes, sizes, package IDs, version codes, independent actual signature and embedded TLS leaf pin metadata verified; no APK install or live TLS tested.')
