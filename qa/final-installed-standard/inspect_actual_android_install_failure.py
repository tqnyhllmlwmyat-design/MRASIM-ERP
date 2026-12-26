"""Read-only exact actual Android-only failure evidence and safe OS UI labels."""
from pathlib import Path
import hashlib,sys,zipfile,json,subprocess
p=Path(sys.argv[1])
with p.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='4f3784608c6e62e9415ab03a297b0cc80cb9d6c490b7d81cf79547fe237ee9a7'
with zipfile.ZipFile(p) as z:
    names=z.namelist()
    for name in names:
        if 'android-lan/' in name:print('ANDROID_EVIDENCE_FILE',name,z.getinfo(name).file_size)
    suffix='android-lan/result.json';a=[n for n in names if n==suffix or n.endswith('/'+suffix)];assert len(a)==1
    v=json.loads(z.read(a[0]).decode('utf-8-sig'))
    print('ACTUAL_ANDROID_RESULT_SAFE',json.dumps({k:v.get(k) for k in ['accepted','failure','failure_reason','failure_phase','failure_stage_type','actual_verified_apk_ids','system_ui_wait_events','phases','android_frame_capture']},ensure_ascii=False))
    for suffix in ['android-lan/failure-android-visible.png','android-lan/installer-venue-a-first-opened.png','android-lan/installer-venue-a-first-source-permission.png','android-lan/installer-venue-a-first-installed.png']:
        a=[n for n in names if n==suffix or n.endswith('/'+suffix)]
        if len(a)!=1:continue
        shot=p.parent/Path(suffix).name;shot.write_bytes(z.read(a[0]));print('EXACT_SCREEN',suffix,hashlib.sha256(shot.read_bytes()).hexdigest())
        proc=subprocess.run(['tesseract',str(shot),'stdout','-l','eng','--psm','11'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=45,check=True)
        for line in proc.stdout.decode('utf-8',errors='replace').splitlines():
            if any(k in line.lower() for k in ['install','app','settings','unknown','source','downloads','file','security','problem','parsing','package','wait','close','respond','allow','cancel','update','done','open','error','google','play protect','failed','blocked','not installed']):print('VISIBLE_OS_LABEL',line.strip()[:160])
