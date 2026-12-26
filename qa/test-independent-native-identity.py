"""Actual source-only local independent wizard through activation and release preflight.
Disposable MySQL, synthetic external owner, no installer, no local publication.
Runs the same visible UIA journey as the exact installed recorder up to a
source-fixture-only boundary. No production recorder stop flag exists.
"""
from pathlib import Path
from contextlib import contextmanager
import importlib.util,json,os,subprocess,sys,tempfile,time,hashlib
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("native_setup",ROOT/"qa/final-ui/independent-setup-recorder.py")
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class SourceBoundary(Exception):pass
class Fixture:
    def __init__(self,host,php,work,evidence):
        self.host=host;self.php=php;self.work=work;self.evidence=evidence
        self.ps=Path(os.environ["SystemRoot"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
        self.cases=[];self.current=None;self.files=[];self.events=[];self.started=time.monotonic()
    def sec(self):return round(time.monotonic()-self.started,3)
    def flush(self):
        (self.evidence/"source-ui-cases.json").write_text(json.dumps({"scope":"SOURCE_ONLY_DISPOSABLE_MYSQL_NO_INSTALLER_NO_PUBLISH","cases":self.cases,"public_file_digests":self.files,"events":self.events},ensure_ascii=False,indent=2),encoding="utf-8")
    @contextmanager
    def case(self,name):
        if name=="local:release":raise SourceBoundary()
        item={"case_id":name,"status":"FAIL","actions":[]};self.current=item
        try:
            print("SOURCE visible case",name,flush=True)
            yield item;item["status"]="PASS";print("PASS SOURCE visible case",name,flush=True)
        finally:
            self.cases.append(item);self.current=None;self.flush()
    def action(self,method,control):
        if self.current is None:raise RuntimeError("Source visible action outside case")
        self.current["actions"].append({"method":method,"control":control});print("PASS visible source UIA",method,control,flush=True)
    def public_file(self,path,kind,expected=None):
        digest=hashlib.sha256(path.read_bytes()).hexdigest()
        if expected is not None and digest!=expected:raise RuntimeError("Public source fixture digest differs")
        self.files.append({"kind":kind,"filename":path.name,"sha256":digest,"bytes":path.stat().st_size});self.flush();return digest
    def owner(self,script,*args,expect_json=False):
        # Only existing public synthetic external owner preparation/verification.
        # Never touches local branch DB or private node identity.
        self.events.append({"kind":"SYNTHETIC_EXTERNAL_OWNER_PREPARATION","script":Path(script).name});self.flush()
        env={k:v for k,v in os.environ.items() if not k.startswith("MRASIM_") and k not in {"MYSQL_PWD","GITHUB_TOKEN","GH_TOKEN"}};env["PHPRC"]=str(self.php.parent)
        result=subprocess.run([str(self.php),str(script),*[str(x) for x in args]],env=env,capture_output=True,check=True,timeout=90)
        out=result.stdout.decode("utf-8").strip()
        return json.loads(out) if expect_json else out
def run():
    host=Path(sys.argv[1]).resolve();php=Path(sys.argv[2]).resolve();evidence=Path(sys.argv[3]).resolve()
    with tempfile.TemporaryDirectory(prefix="synthetic-source-owner-") as d:
        r=Fixture(host,php,Path(d),evidence)
        try:
            module.journey_uia(r,None,None,lambda *_:None,None)
            raise RuntimeError("Source-only journey unexpectedly passed release boundary")
        except SourceBoundary:
            expected=["local:identity","local:seed-preview","local:seed-import","local:credential-request","local:credential-stage","local:physical-request","local:binding-stage","local:grant-stage","local:acceptance","local:lease-preview","local:activate"]
            assert [x["case_id"] for x in r.cases]==expected and all(x["status"]=="PASS" for x in r.cases)
        ui=module.NativeSetup(r,lambda *_:None)
        with r.case("source:release-preflight") as c:
            ip=ui.select("release-ip",r"^(?:10\\.|172\\.(?:1[6-9]|2[0-9]|3[01])\\.|192\\.168\\.)[0-9.]+$",first=True)
            ui.click("release-preflight");ui.text(ip,120,after="^التحقق من النشر الآمن$");ui.check("release-confirm")
            c["visible_result"]="Actual source private LAN selection/preflight and confirmation checked; no publish"
        root=Path(os.environ["LOCALAPPDATA"])/"MRASIM"
        assert (root/"branch-seed.pending").read_bytes()==b"STAGED" and (root/"recovery.pending").read_bytes()==b"BRANCH_SEED_STAGED" and not (root/"installation.json").exists()
        print("PASS source actual local identity, seed, credential, physical/binding/grant/receipt, lease and activation through private LAN release preflight; quarantine unchanged, no publish",flush=True)
if __name__=="__main__":run()
