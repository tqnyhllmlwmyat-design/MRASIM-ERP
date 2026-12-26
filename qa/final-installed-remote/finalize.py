"""Final actual capture checks; no promotion of same-host fixture to physical acceptance."""
import hashlib,json,os,pathlib,sys
root=pathlib.Path(sys.argv[1]);report_path=root/'remote-supplement-status.json'
if not report_path.is_file():raise SystemExit('Remote supplement report missing')
report=json.loads(report_path.read_text(encoding='utf-8'));video_path=root/os.environ['MRASIM_VIDEO_NAME']
summary=json.loads((root/'video-summary.json').read_text(encoding='utf-8'))
def digest(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
complete=summary.get('continuous') is True and summary.get('joined') is True and video_path.is_file() and video_path.stat().st_size>2048 and digest(video_path)==summary.get('sha256')
report['video']={'scope':'engineering source-overlay same-host recording only','continuous':bool(complete),'path':video_path.name,'bytes':video_path.stat().st_size if video_path.is_file() else 0,'sha256':summary.get('sha256'),'seconds':summary.get('decodedSeconds')}
if not complete:report['completion']='BLOCKED';report['checks']['continuous_capture']={'status':'BLOCKED'}
else:report['checks']['continuous_capture']={'status':'PASS'}
assert report.get('native_branch_or_physical_lan_credit') is False and report.get('final_installed_acceptance_credit') is False
p=report_path.with_suffix('.tmp');p.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');p.replace(report_path)
if report['completion']!='PASS':raise SystemExit('Partial source-overlay engineering evidence preserved; no final acceptance')
