"""Keep recorder and journey inside a single Windows Actions step, preserving all segments."""
import subprocess,sys,time,os,pathlib,json
from run import OUT,HERE
OUT.mkdir(parents=True,exist_ok=True)
p=subprocess.Popen([sys.executable,'-u',str(HERE/'capture.py'),'record',str(OUT)],creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
try:
    end=time.monotonic()+145
    while time.monotonic()<end and not (OUT/'capture-ready.json').exists():
        if p.poll() is not None:raise RuntimeError('Recorder exited before actual frame checkpoint')
        time.sleep(1)
    if not (OUT/'capture-ready.json').exists():raise RuntimeError('No desktop recording verified')
    print('CAPTURE_CONFIRMED: same-step recorder is active before native installation',flush=True)
    r=subprocess.run([sys.executable,'-u',str(HERE/'run.py'),'run',sys.argv[1]])
    if r.returncode:raise RuntimeError('Journey runner returned '+str(r.returncode))
finally:
    (OUT/'capture.stop').touch()
    try:p.wait(timeout=40)
    except subprocess.TimeoutExpired:p.kill();p.wait()
