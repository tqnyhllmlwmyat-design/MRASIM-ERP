"""Desktop recording supervisor, independent of the installed application and test steps."""
import json, os, pathlib, subprocess, sys, time, hashlib
from datetime import datetime, timezone
import imageio_ffmpeg
def clock(): return datetime.now(timezone.utc).isoformat()
def atomic(path, data):
    tmp=path.with_suffix(path.suffix+'.tmp')
    tmp.write_text(json.dumps(data,indent=2),encoding='utf-8'); os.replace(tmp,path)
def event(out, status, **extra):
    with (out/'capture-events.jsonl').open('a',encoding='utf-8') as f:
        f.write(json.dumps(dict(utc=clock(),status=status,**extra))+'\n'); f.flush()
def capture(out):
    out.mkdir(parents=True,exist_ok=True)
    stop=out/'capture.stop'; ff=imageio_ffmpeg.get_ffmpeg_exe()
    for attempt in range(1,5):
        if stop.exists(): break
        videos=out/'segments'; videos.mkdir(exist_ok=True)
        pat=videos/f'capture-{attempt:02d}-%04d.mkv'
        log=(out/f'ffmpeg-{attempt:02d}.log').open('wb')
        p=subprocess.Popen([ff,'-hide_banner','-loglevel','warning','-y','-thread_queue_size','512',
            '-f','gdigrab','-framerate','15','-draw_mouse','1','-i','desktop','-an',
            '-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-c:v','libx264','-preset','ultrafast',
            '-crf','22','-pix_fmt','yuv420p','-g','450','-force_key_frames','expr:gte(t,n_forced*60)',
            '-flush_packets','1','-f','segment','-segment_time','60','-reset_timestamps','1',
            '-segment_format','matroska',str(pat)],stdin=subprocess.PIPE,stdout=log,stderr=log,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        event(out,'capture_process_started',attempt=attempt,pid=p.pid)
        began=time.monotonic()
        ready=False
        while p.poll() is None and not stop.exists():
            segments=list(videos.glob(f'capture-{attempt:02d}-*.mkv'))
            if not ready and any(x.stat().st_size>2048 for x in segments):
                ready=True
                atomic(out/'capture-ready.json',{'utc':clock(),'pid':p.pid,'attempt':attempt,'bytes':sum(x.stat().st_size for x in segments)})
                event(out,'CAPTURE_CONFIRMED',attempt=attempt)
            if not ready and time.monotonic()-began>45:
                event(out,'capture_start_timeout',attempt=attempt); p.terminate(); break
            time.sleep(1)
        if stop.exists() and p.poll() is None:
            try: p.stdin.write(b'q\n');p.stdin.flush();p.wait(timeout=25)
            except Exception: p.kill();p.wait(timeout=10)
        elif p.poll() is None:
            p.kill();p.wait(timeout=10)
        log.close()
        event(out,'capture_segment_exit',attempt=attempt,exit=p.returncode,expected=stop.exists())
        if stop.exists(): break
        time.sleep(3)
    atomic(out/'capture-stopped.json',{'utc':clock(),'intentional':stop.exists()})
def finalize(out):
    (out/'capture.stop').touch()
    end=time.monotonic()+45
    while not (out/'capture-stopped.json').exists() and time.monotonic()<end: time.sleep(1)
    ff=imageio_ffmpeg.get_ffmpeg_exe(); videos=sorted((out/'segments').glob('*.mkv'))
    valid=[]; invalid=[]
    for p in videos:
        try:
            ret=subprocess.run([ff,'-hide_banner','-v','error','-xerror','-i',str(p),'-map','0:v:0','-f','null','-'],capture_output=True,timeout=180)
            (valid if ret.returncode==0 and p.stat().st_size>2048 else invalid).append(p)
        except (subprocess.TimeoutExpired,OSError):
            invalid.append(p)
    recap={'validSegments':[p.name for p in valid],'invalidSegments':[p.name for p in invalid],
           'totalSegments':len(videos),'captureConfirmed':(out/'capture-ready.json').exists(),
           'continuous':False,'joined':False}
    # Recovered capture processes are explicitly marked as gaps; keep every original segment.
    events=[json.loads(l) for l in (out/'capture-events.jsonl').read_text().splitlines()] if (out/'capture-events.jsonl').exists() else []
    recap['continuous']=bool(valid) and not invalid and len([x for x in events if x['status']=='capture_process_started'])==1 and any(x.get('expected') and x.get('exit')==0 for x in events)
    if valid:
        listing=out/'concat.txt'; listing.write_text(''.join("file '"+p.relative_to(out).as_posix()+"'\n" for p in valid),encoding='utf-8')
        v=out/'MRASIM_B35_Recorded_Journey.mp4'
        ret=subprocess.run([ff,'-hide_banner','-v','error','-y','-f','concat','-safe','0','-i',str(listing),'-c','copy','-movflags','+faststart',str(v)],capture_output=True,timeout=600)
        recap['joined']=ret.returncode==0 and v.exists() and v.stat().st_size>2048
        if recap['joined']:
            with v.open('rb') as f: recap['sha256']=hashlib.file_digest(f,'sha256').hexdigest()
    atomic(out/'video-summary.json',recap)
    print(json.dumps(recap),flush=True)
if __name__=='__main__':
    mode=sys.argv[1]; out=pathlib.Path(sys.argv[2]).resolve()
    (capture if mode=='record' else finalize)(out)
