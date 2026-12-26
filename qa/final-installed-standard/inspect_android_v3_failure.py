"""Read only V3 actual synthetic Android failure and stage-evidence filenames."""
from pathlib import Path
import hashlib,sys,zipfile,json
p=Path(sys.argv[1])
with p.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='66cc81bd9506b2212afe5763d135b4c76a1850ce94eb7bd3a1dc8a3bafee9719'
with zipfile.ZipFile(p) as z:
    names=z.namelist()
    for name in names:
        if 'android-lan/' in name:print('ANDROID_EVIDENCE_FILE',name,z.getinfo(name).file_size)
    for suffix in ['android-lan/result.json','android-lan/case-evidence.jsonl','apk-public-identity.json']:
        a=[n for n in names if n==suffix or n.endswith('/'+suffix)]
        print('ENTRY_COUNT',suffix,len(a))
        if len(a)==1 and z.getinfo(a[0]).file_size<100000:
            raw=z.read(a[0]).decode('utf-8-sig')
            if suffix.endswith('result.json'):
                v=json.loads(raw);print('ANDROID_RESULT_SAFE',json.dumps({k:v.get(k) for k in ['accepted','failure','failure_reason','checks','phases','actual_verified_apk_ids','android_frame_capture','system_ui_wait_events']},ensure_ascii=False))
            elif suffix.endswith('case-evidence.jsonl'):print('ANDROID_CASES_SAFE',raw[:20000])
            else:print('PUBLIC_APK_IDENTITY_COUNT',len(json.loads(raw)))
