"""Recorder supervisor for the UI-only candidate; never replays backend writes."""
import subprocess,sys,time,pathlib
from run import OUT,HERE
from ui_run import verify_candidate
OUT.mkdir(parents=True,exist_ok=True)
exe=verify_candidate(pathlib.Path(sys.argv[1]).resolve())
p=subprocess.Popen([sys.executable,'-u',str(HERE/'capture.py'),'record',str(OUT)],creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
try:
    stop=time.monotonic()+145
    while time.monotonic()<stop and not (OUT/'capture-ready.json').exists():
        if p.poll() is not None:raise RuntimeError('Recorder exited without confirmed frame')
        time.sleep(1)
    if not (OUT/'capture-ready.json').exists():raise RuntimeError('No verified desktop frame')
    print('CAPTURE_CONFIRMED: UI-only recording; verified new installer',flush=True)
    subprocess.run([sys.executable,'-u',str(HERE/'ui_run.py'),'run',str(exe)],check=True)
finally:
    (OUT/'capture.stop').touch()
    try:p.wait(timeout=40)
    except subprocess.TimeoutExpired:p.kill();p.wait()
