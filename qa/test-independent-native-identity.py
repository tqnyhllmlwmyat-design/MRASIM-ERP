"""Actual source-only native wizard, local publication, staff access and renewal.
Disposable MySQL/Caddy, synthetic external owner and source-only Start Menu
fixture; no installer build, no actual multi-host or production deployment.
Executes the same visible UIA journey as the exact installed recorder.
"""
from pathlib import Path
from contextlib import contextmanager
import importlib.util,json,os,subprocess,sys,tempfile,time,hashlib
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("native_setup",ROOT/"qa/final-ui/independent-setup-recorder.py")
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
driver_spec=importlib.util.spec_from_file_location("native_recorder_driver",ROOT/"qa/final-ui/record-independent-branch.py")
driver=importlib.util.module_from_spec(driver_spec);driver_spec.loader.exec_module(driver)
class Fixture:
    def __init__(self,host,php,work,evidence):
        self.host=host;self.php=php;self.work=work;self.evidence=evidence;self.install=ROOT/'src';self.port=9333
        self.ps=Path(os.environ["SystemRoot"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
        self.cases=[];self.current=None;self.files=[];self.events=[];self.started=time.monotonic()
    def sec(self):return round(time.monotonic()-self.started,3)
    def flush(self):
        (self.evidence/"source-ui-cases.json").write_text(json.dumps({"scope":"SOURCE_ONLY_DISPOSABLE_MYSQL_CADDY_LOCAL_PUBLICATION_RENEWAL_NO_INSTALLER","cases":self.cases,"public_file_digests":self.files,"events":self.events},ensure_ascii=False,indent=2),encoding="utf-8")
    @contextmanager
    def case(self,name):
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
        with driver.sync_playwright() as p:
            module.journey_uia(r,p,driver.wait_page,driver.foreground_maximize,driver.load_renewal)
        expected=["local:identity","local:seed-preview","local:seed-import","local:credential-request","local:credential-stage","local:physical-request","local:binding-stage","local:grant-stage","local:acceptance","local:lease-preview","local:activate","local:release","local:staff-login","local:renewal-expired","local:renewal-preview","local:renewal-commit","local:renewal-staff-login"]
        assert [x["case_id"] for x in r.cases]==expected and all(x["status"]=="PASS" for x in r.cases)
        root=Path(os.environ["LOCALAPPDATA"])/"MRASIM"
        assert (root/"installation.json").is_file() and (root/"storage"/"branch-release-complete.json").is_file()
        assert not (root/"branch-seed.pending").exists() and not (root/"recovery.pending").exists()
        print("PASS source actual local wizard, local publication, staff login, real-clock expiry and renewal, fresh staff scope; 17 source-only cases, no installer",flush=True)
if __name__=="__main__":run()
