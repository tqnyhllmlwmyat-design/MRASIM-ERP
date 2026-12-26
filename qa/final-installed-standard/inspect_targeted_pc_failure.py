"""Read-only actual synthetic targeted failure image and safe OCR headings."""
from pathlib import Path
import hashlib,sys,zipfile,json,subprocess
p=Path(sys.argv[1])
with p.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()=='76a1ebd498c483de1e635bce4a0e219ccfe1003a082fc36bc105379df8a4d296'
with zipfile.ZipFile(p) as z:
    names=z.namelist()
    for suffix in ['android-lan/result.json','android-lan/failure-pc-visible.png']:
        match=[n for n in names if n==suffix or n.endswith('/'+suffix)];assert len(match)==1
        if suffix.endswith('.json'):
            v=json.loads(z.read(match[0]).decode('utf-8-sig'))
            print('TARGETED_SAFE_RESULT',json.dumps({k:v.get(k) for k in ['accepted','failure','failure_phase','failure_stage_type','checks','phases']},ensure_ascii=False))
        else:
            screenshot=p.parent/'failure-pc-visible.png';screenshot.write_bytes(z.read(match[0]))
            print('EXACT_FAILURE_SCREEN_SHA256',hashlib.sha256(screenshot.read_bytes()).hexdigest())
            r=subprocess.run(['tesseract',str(screenshot),'stdout','-l','ara+eng','--psm','11'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=45,check=True)
            text=r.stdout.decode('utf-8',errors='replace')
            # Synthetic screenshot is masked; only known UI heading terms.
            for line in text.splitlines():
                if any(term in line for term in ['قاعة','الورد','الياسمين','الموارد','الاستقبال','الحجز','حجز','حساب العميل','طلب','الحجوزات','الإدارة','مراسيم','المؤسسة','تعديل','الخدمات','الفرع','الحسابات']):
                    print('VISIBLE_OCR_HEADING',line.strip()[:120])
