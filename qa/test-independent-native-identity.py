"""Actual source-only native wizard UIA identity/seed/credential exercise with disposable MySQL; no installer."""
from pathlib import Path
import importlib.util,json,os,subprocess,sys,tempfile
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("native_setup",ROOT/"qa/final-ui/independent-setup-recorder.py")
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class Fixture:
    def __init__(self,host,work,evidence):
        self.host=host;self.work=work;self.evidence=evidence
        self.ps=Path(os.environ["SystemRoot"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
        self.actions=[];self.files=[];self.current={}
    def action(self,method,control):
        self.actions.append((method,control));print("PASS visible source UIA",method,control,flush=True)
    def public_file(self,path,kind):
        self.files.append((kind,path.name));return __import__("hashlib").sha256(path.read_bytes()).hexdigest()
def run():
    host=Path(sys.argv[1]).resolve();php=Path(sys.argv[2]).resolve();evidence=Path(sys.argv[3]).resolve()
    with tempfile.TemporaryDirectory(prefix="public-source-identity-") as d:
        r=Fixture(host,Path(d),evidence);ui=module.NativeSetup(r,lambda *_:None)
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
        # External synthetic owner prepares an encrypted public test package.
        # Local stage remains actual visible first-run UI plus real native chooser.
        seed=r.work/"branch.mrasimseed";wrong=r.work/"wrong.mrasimseed"
        fixture=subprocess.run([str(php),str(ROOT/"qa/branch-seed-windows-fixture.php"),"make",str(public),str(seed),str(wrong)],check=True,capture_output=True,text=True,timeout=30)
        s=json.loads(fixture.stdout)
        ui.picker("seed-choose",seed,"SeedOpen");ui.text(seed.name)
        ui.fill("seed-root-key",s["rootPublicKey"]);ui.fill("seed-root-fingerprint",s["rootFingerprint"]);ui.fill("seed-sha256","0"*64)
        ui.click("seed-verify");ui.text("تعذر التحقق",120);ui.disabled("seed-import")
        print("PASS actual native source seed wrong SHA entered/read back and visible denial; Import remains disabled",flush=True)
        ui.fill("seed-sha256",s["seedSha256"]);ui.click("seed-verify");ui.text(s["seedSha256"],120);ui.text(s["rootFingerprint"])
        print("PASS actual native source seed correct SHA and signer preview; no import or DB",flush=True)
        assert not (Path(os.environ["LOCALAPPDATA"])/"MRASIM").exists(),"Preview unexpectedly created DataRoot"
        ui.check("seed-confirm");ui.click("seed-import");ui.text("تم استيراد بيانات الفرع الأولية",180);ui.text(s["seedSha256"])
        print("PASS actual native source seed import into disposable quarantined MySQL",flush=True)
        ui.fill("staged-root-key",s["rootPublicKey"]);ui.click("staged-refresh");ui.text("MySQL UUID",120)
        staff=ui.select("staged-staff",r"^Synthetic worker.*[a-f0-9]{32}$")
        user=__import__("re").search(r"[a-f0-9]{32}$",staff).group()
        ui.check(name="Synthetic branch role",kind="CheckBox")
        ui.fill("staged-username","localqa");ui.click("credential-prepare")
        ui.visible("credential-request",kind="Edit",timeout=120)
        request=r.work/"credential-request.json";ui.copy_file("credential-request",request,"visible-node-signed-credential-request")
        verified=subprocess.run([str(php),str(ROOT/"qa/final-ui/independent-owner-fixture.php"),"credential",str(public),str(request),s["seedSha256"],user],check=True,capture_output=True,text=True,timeout=20)
        assert verified.stdout.strip()=="PUBLIC_CREDENTIAL_REQUEST_VERIFIED"
        print("PASS actual native source selected staff exact visible readback, checked exact grant, signed public request independently verified; no credential activation",flush=True)
if __name__=="__main__":run()
