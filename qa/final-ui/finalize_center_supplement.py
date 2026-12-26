"""Finalize the expressly partial single installed center evidence, never gate."""
import hashlib,json,pathlib,sys
from center_owner_visible import FIXTURE_SCOPE,digest
root=pathlib.Path(sys.argv[1]);summary=root/'video-summary.json';video=root/'MRASIM_Final_Installed_Center_Partial.mp4';report=root/'center-supplement-status.json'
if not report.is_file():raise SystemExit('Center supplement never started')
r=json.loads(report.read_text(encoding='utf-8'))
assert r['source_scope']==FIXTURE_SCOPE and r['native_or_physical_lan_credit'] is False
s=json.loads(summary.read_text(encoding='utf-8')) if summary.is_file() else {}
p=root/'center-owner-partial.json'
if p.is_file():
    partial=json.loads(p.read_text(encoding='utf-8'));assert partial['source_scope']==FIXTURE_SCOPE
    # File references and timelines only from actual recorded files.
    for c in partial['cases']:
        for phase in ['before','after']:
            x=c[phase];f=root/x['path'];assert f.resolve().is_relative_to(root.resolve()) and f.stat().st_size==x['bytes'] and digest(f)==x['sha256']
    valid=bool(s.get('continuous') and s.get('joined') and video.is_file() and digest(video)==s.get('sha256') and s.get('decodedSeconds',0)>0)
    if valid:
        duration=s['decodedSeconds']
        valid=all(0<=c['video_start_seconds']<c['video_end_seconds']<=duration+1 for c in partial['cases'])
    if valid:partial['video']={'path':video.name,'sha256':digest(video),'bytes':video.stat().st_size,'duration_seconds':s['decodedSeconds'],'continuous':True}
    else:partial['video_status']='BLOCKED_OR_DISCONTINUOUS'
    partial['native_or_physical_lan_credit']=False
    p.write_text(json.dumps(partial,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Installed center partial evidence only; video continuous:',valid)
else:print('No installed center partial cases finished; retain actual installer capture only.')
