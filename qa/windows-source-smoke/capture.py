"""Continuous same-step recording with FFmpeg frame heartbeat, bounded recovery and validated evidence."""
import json, os, pathlib, subprocess, sys, time, hashlib, re
from datetime import datetime, timezone
import imageio_ffmpeg
def clock():return datetime.now(timezone.utc).isoformat()
def atomic(path,data):
    tmp=path.with_suffix(path.suffix+'.tmp')
    tmp.write_text(json.dumps(data,indent=2),encoding='utf-8');os.replace(tmp,path)
def event(out,status,**extra):
    with (out/'capture-events.jsonl').open('a',encoding='utf-8') as f:
        f.write(json.dumps(dict(utc=clock(),status=status,**extra))+'\n');f.flush()
def frames(path):
    try:
        v=re.findall(r'^frame=(\d+)\s*$',path.read_text(errors='replace'),re.M)
        return int(v[-1]) if v else 0
    except OSError:return 0
def capture(out):
    out.mkdir(parents=True,exist_ok=True);stop=out/'capture.stop';ff=imageio_ffmpeg.get_ffmpeg_exe()
    videos=out/'segments';videos.mkdir(exist_ok=True)
    try:
        for attempt in range(1,7):
            if stop.exists():break
            pat=videos/f'capture-{attempt:02d}-%04d.mkv';progress=out/f'ffmpeg-{attempt:02d}.progress'
            with (out/f'ffmpeg-{attempt:02d}.log').open('wb') as log:
                p=subprocess.Popen([ff,'-hide_banner','-loglevel','warning','-y','-thread_queue_size','512','-stats_period','1','-progress',str(progress),
                    '-f','gdigrab','-framerate','15','-draw_mouse','1','-i','desktop','-an',
                    '-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-c:v','libx264','-preset','ultrafast','-crf','22','-pix_fmt','yuv420p','-g','450','-force_key_frames','expr:gte(t,n_forced*60)',
                    '-flush_packets','1','-f','segment','-segment_time','60','-reset_timestamps','1','-segment_format','matroska',str(pat)],
                    stdin=subprocess.PIPE,stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                event(out,'capture_process_started',attempt=attempt,pid=p.pid)
                last=0;lastchange=time.monotonic();ready=False
                while p.poll() is None and not stop.exists():
                    n=frames(progress)
                    if n>last:
                        last=n;lastchange=time.monotonic()
                        atomic(out/'capture-heartbeat.json',{'utc':clock(),'attempt':attempt,'pid':p.pid,'frames':n})
                    if not ready and n>=30 and any(x.stat().st_size>2048 for x in videos.glob(f'capture-{attempt:02d}-*.mkv')):
                        ready=True
                        if not (out/'capture-ready.json').exists():atomic(out/'capture-ready.json',{'utc':clock(),'pid':p.pid,'attempt':attempt,'frames':n})
                        event(out,'CAPTURE_CONFIRMED',attempt=attempt,frames=n)
                        print('CAPTURE_CONFIRMED: desktop frame counter =',n,flush=True)
                    if time.monotonic()-lastchange>22:
                        event(out,'capture_stalled',attempt=attempt,lastFrame=last);break
                    time.sleep(1)
                if p.poll() is None:
                    try:p.stdin.write(b'q\n');p.stdin.flush();p.wait(timeout=20)
                    except Exception:p.kill();p.wait(timeout=10)
                event(out,'capture_segment_exit',attempt=attempt,exit=p.returncode,expected=stop.exists(),frames=last)
            if stop.exists():break
            time.sleep(2)
    finally:atomic(out/'capture-stopped.json',{'utc':clock(),'intentional':stop.exists()})
def elapsed(a,b):
    return (datetime.fromisoformat(b)-datetime.fromisoformat(a)).total_seconds()
def finalize(out):
    (out/'capture.stop').touch();end=time.monotonic()+35
    while not (out/'capture-stopped.json').exists() and time.monotonic()<end:time.sleep(1)
    ff=imageio_ffmpeg.get_ffmpeg_exe();videos=sorted((out/'segments').glob('*.mkv'))
    valid=[];invalid=[];seconds=0;segment_reports=[]
    for p in videos:
        try:
            ret=subprocess.run([ff,'-hide_banner','-v','warning','-xerror','-i',str(p),'-map','0:v:0','-progress','pipe:1','-f','null','-'],capture_output=True,timeout=180)
            progress=ret.stdout.decode(errors='replace');times=re.findall(r'^out_time_us=(\d+)\s*$',progress,re.M);dur=int(times[-1])/1e6 if times else 0
            n=re.findall(r'^frame=(\d+)\s*$',progress,re.M)
            complete=ret.returncode==0 and dur>0 and b'File ended prematurely' not in ret.stderr and n and int(n[-1])>0
            (valid if complete else invalid).append(p)
            segment_reports.append({'name':p.name,'seconds':dur,'frames':int(n[-1]) if n else 0,'valid':bool(complete)})
            if complete:seconds+=dur
        except (subprocess.TimeoutExpired,OSError):invalid.append(p)
    events=[json.loads(l) for l in (out/'capture-events.jsonl').read_text().splitlines()] if (out/'capture-events.jsonl').exists() else []
    starts=[x for x in events if x['status']=='capture_process_started'];exits=[x for x in events if x['status']=='capture_segment_exit']
    wall=elapsed(starts[0]['utc'],exits[-1]['utc']) if starts and exits else 0
    recap={'validSegments':[p.name for p in valid],'invalidSegments':[p.name for p in invalid],'totalSegments':len(videos),'captureConfirmed':(out/'capture-ready.json').exists(),'segments':segment_reports,'decodedSeconds':round(seconds,2),'wallSeconds':round(wall,2),'continuous':bool(valid) and not invalid and len(starts)==1 and bool(exits) and exits[-1]['expected'] and exits[-1]['exit']==0 and wall>=5 and seconds>=max(1,wall-12),'joined':False}
    if valid:
        listing=out/'concat.txt';listing.write_text(''.join("file '"+p.relative_to(out).as_posix()+"'\n" for p in valid),encoding='utf-8')
        v=out/os.environ.get('MRASIM_VIDEO_NAME','MRASIM_B35_Recorded_Journey.mp4')
        ret=subprocess.run([ff,'-hide_banner','-v','error','-y','-f','concat','-safe','0','-i',str(listing),'-c','copy','-movflags','+faststart',str(v)],capture_output=True,timeout=600)
        recap['joined']=ret.returncode==0 and v.exists() and v.stat().st_size>2048
        if recap['joined']:
            with v.open('rb') as f:recap['sha256']=hashlib.file_digest(f,'sha256').hexdigest()
    atomic(out/'video-summary.json',recap);print(json.dumps(recap),flush=True)
if __name__=='__main__':
    mode=sys.argv[1];out=pathlib.Path(sys.argv[2]).resolve();(capture if mode=='record' else finalize)(out)
