"""Actual source-only native wizard UIA identity exercise, no DB/install."""
from pathlib import Path
import importlib.util,json,os,subprocess,sys,tempfile
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("native_setup",ROOT/"qa/final-ui/independent-setup-recorder.py")
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class Fixture:
    def __init__(self,host,work):
        self.host=host;self.work=work
        self.ps=Path(os.environ["SystemRoot"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
        self.actions=[];self.files=[];self.current={}
    def action(self,method,control):
        self.actions.append((method,control));print("PASS visible source UIA",method,control,flush=True)
    def public_file(self,path,kind):
        self.files.append((kind,path.name));return __import__("hashlib").sha256(path.read_bytes()).hexdigest()
def run():
    host=Path(sys.argv[1]).resolve();php=Path(sys.argv[2]).resolve()
    with tempfile.TemporaryDirectory(prefix="public-source-identity-") as d:
        r=Fixture(host,Path(d));ui=module.NativeSetup(r,lambda *_:None)
        org="a"*32;branch="b"*32
        ui.visible("title",name="^معرّفات الربط$",kind="Text")
        ui.fill(None,org,name="^معرّف المؤسسة");ui.fill(None,branch,name="^معرّف الفرع")
        ui.click(name="^متابعة$");ui.visible("title",name="^حماية الهوية$",kind="Text")
        ui.click(name="^متابعة$");ui.visible("title",name="^راجع إعداد هوية الفرع$",kind="Text")
        ui.text(org);ui.text(branch)
        ui.click(name="^إعداد الهوية$",timeout=120)
        ui.visible("branch-public-identity",kind="Edit",timeout=120)
        public=r.work/"public-identity.json";ui.copy_file("branch-public-identity",public,"visible-public-identity")
        x=json.loads(public.read_text(encoding="utf-8"));assert x["org"]==org and x["branch"]==branch and set(x)=={"org","branch","node","public_key","proof"}
        result=subprocess.run([str(php),str(ROOT/"qa/final-ui/independent-owner-fixture.php"),"identity",str(public)],check=True,capture_output=True,text=True,timeout=20)
        assert result.stdout.strip()=="PUBLIC_IDENTITY_VERIFIED"
        print("PASS actual visible source wizard identity public signature and exact pairing verified; no private read, no DB/install",flush=True)
if __name__=="__main__":run()
