"""Read-only inspection of exact recorded synthetic core evidence; no product or APK mutation."""
from pathlib import Path
import hashlib,json,sys,zipfile
p=Path(sys.argv[1]);expected='94ac4b32b2817101fca4abc15b85d721e0a15a9e0fb97d429ae891dde324ee32'
with p.open('rb') as f:actual=hashlib.file_digest(f,'sha256').hexdigest()
if actual!=expected:raise SystemExit('Exact core evidence digest differs')
with zipfile.ZipFile(p) as z:
    names=z.namelist()
    def one(suffix):
        matches=[n for n in names if n==suffix or n.endswith('/'+suffix)]
        if len(matches)!=1:print('ENTRY COUNT',suffix,len(matches));return None
        info=z.getinfo(matches[0]);assert info.file_size<=100000,'Oversized safe receipt'
        return json.loads(z.read(info).decode('utf-8-sig'))
    result=one('android-lan/result.json')
    if result:
        print('ANDROID_RESULT_SAFE',json.dumps({k:result.get(k) for k in ['accepted','failure','failure_reason','checks','phases','actual_verified_apk_ids']},ensure_ascii=False))
    pub=one('apk-public-identity.json')
    if isinstance(pub,dict):
        print('PUBLIC_IDENTITY_ROOT_KEYS',sorted(pub))
        if isinstance(pub.get('exports'),list):pub=pub['exports']
        elif isinstance(pub.get('apks'),list):pub=pub['apks']
        elif isinstance(pub.get('results'),list):pub=pub['results']
    if isinstance(pub,list):
        for e in pub:print('PUBLIC_IDENTITY_SAFE',json.dumps({k:e.get(k) for k in ['id','path','sha256','bytes','package_id','signer_sha256','version_code','endpoint_leaf_sha256','provenance','endpoint','name']},ensure_ascii=False))
    else:print('PUBLIC_IDENTITY_TYPE',type(pub).__name__)
    for name in ['venue-a-first','venue-a-update','venue-b-first']:
        native=one('apk-exports/'+name+'.apk.json')
        if native:print('NATIVE_RECEIPT_SAFE',name,json.dumps({k:native.get(k) for k in ['package','name','versionCode','targetId','kind','certificateSha256','sha256','bytes']},ensure_ascii=False))
        found=[n for n in names if n.endswith('/apk-exports/'+name+'.apk') or n=='apk-exports/'+name+'.apk']
        if len(found)==1:
            import io
            with zipfile.ZipFile(io.BytesIO(z.read(found[0]))) as apk:
                value=json.loads(apk.read('assets/site/installation.json'))
                print('APK_PUBLIC_META_SAFE',name,json.dumps({k:value.get(k) for k in ['name','orgId','targetId','targetKind','package','endpoint','pin']},ensure_ascii=False))
