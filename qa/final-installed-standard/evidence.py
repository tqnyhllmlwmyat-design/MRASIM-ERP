"""Case evidence from real rendered windows; no mutation or fabricated proof."""
import json,time,hashlib
from datetime import datetime,timezone
from pathlib import Path
def utc():return datetime.now(timezone.utc).isoformat()
def capture(page,path):
    try:
        page.bring_to_front()
        page.screenshot(path=str(path),full_page=False,timeout=10000,mask=[page.locator('input[type=password],input[name=token],.erp-copy-value')])
        return str(path.name)
    except Exception:return None
def visible_start(page,out,title,kind):
    d=Path(out)/'case-frames';d.mkdir(exist_ok=True)
    key=kind+'-'+str(time.time_ns());p=d/(key+'-before.png')
    return {'id':key,'title':title,'kind':kind,'utc_start':utc(),'before':capture(page,p)}
def visible_end(page,out,entry,passed,actions,proof):
    d=Path(out)/'case-frames';p=d/(entry['id']+'-after.png')
    entry.update({'utc_end':utc(),'after':capture(page,p),'status':'PASS' if passed else 'FAIL',
                  'visible_actions':actions,'supplemental_readback':{k:proof[k] for k in actions if k in proof}})
    if not entry['before'] or not entry['after']:
        entry['status']='INCOMPLETE_EVIDENCE'
    with (Path(out)/'case-evidence.jsonl').open('a',encoding='utf-8') as f:f.write(json.dumps(entry,ensure_ascii=False)+'\n')
