"""Real HTTP/SQL, scope and role coverage; private fixture keys stay outside repo."""
from http_client import Client,PASSWORD
import json,os,subprocess,sys,tempfile,time
from pathlib import Path
from nacl.public import PrivateKey
from nacl.signing import SigningKey
from concurrent.futures import ThreadPoolExecutor
import copy
import base64
def enc(x):return base64.urlsafe_b64encode(x).decode().rstrip("=")
def dec(x):return base64.urlsafe_b64decode(x+"="*(-len(x)%4))
admin=Client();owner=admin.login("qaowner"); assert owner
org=admin.action("auth.recoveryKeys")
with tempfile.TemporaryDirectory(prefix="mrasim48-testkeys-") as temp:
    keys=Path(temp)/"keys"
    issuer=Path("tools/MRASIM_Recovery.py").resolve()
    subprocess.run([sys.executable,str(issuer),"--keys",str(keys),"--init-keys"],check=True,capture_output=True,text=True)
    for kind in ("encryption","signing"):
        name=f"developer_{kind}_public.key"
        (Path("src/config/recovery")/name).write_text((keys/name).read_text().strip())
    # Explicit remembered-device flow, not an anonymous account guess.
    for name,field in (("qaemployee","staff"),("qasupplier","supplier")):
        user=Client();original=user.login(name,remember=True); assert original
        assert user.session()[field] is True,field
        other=Client();assert other.login(name)
        user.action("auth.logout")
        wrong=Client();wrong.action("auth.recoveryRequest",{"identity":""},expected=422)
        req=user.action("auth.recoveryRequest",{"identity":""})["request"]
        if name=="qaemployee":
            subprocess.run(["php","qa/build48/comprehensive/expire_fixture.php",name],check=True,capture_output=True)
            admin.action("auth.recoveryInspect",{"request":req},expected=410)
            req=user.action("auth.recoveryRequest",{"identity":""})["request"]
        admin.action("auth.recoveryInspect",{"request":req})
        approval=admin.action("auth.recoveryApprove",{"request":req,"confirm_identity":True})["approval"]
        admin.action("auth.recoveryApprove",{"request":req,"confirm_identity":True},expected=409)
        user.action("auth.recoveryVerify",{"approval":approval})
        user.action("auth.recoveryComplete",{"approval":approval,"username":"qaowner","password":"QA-NewPassword-2026!"},expected=409)
        wrong.action("auth.recoveryComplete",{"approval":approval,"password":"QA-NewPassword-2026!"},expected=403)
        if name=="qasupplier":
            csrf=user.session()["csrf"]
            clones=[Client(),Client()]
            for c in clones:
                for cookie in user.cookies:c.cookies.set_cookie(copy.copy(cookie))
            def redeem(c):
                return c.request("action",{"action":"auth.recoveryComplete","data":{"approval":approval,"username":name+"new","password":"QA-NewPassword-2026!"}},csrf)[0]
            with ThreadPoolExecutor(2) as pool:results=sorted(pool.map(redeem,clones))
            assert results==[200,409],results
        else:
            user.action("auth.recoveryComplete",{"approval":approval,"username":name+"new","password":"QA-NewPassword-2026!"})
        user.action("auth.recoveryComplete",{"approval":approval,"password":"QA-NewPassword-2026!"},expected=409)
        assert not other.session().get("user"),"old session survived recovery"
        assert user.login(name+"new","QA-NewPassword-2026!")["id"]==original["id"]
        assert user.session()[field] is True,"role changed"
        print("PASS",name,"remembered device, duplicate username, role preservation, session renewal")
    # Actual Python CLI issuer, not an imitation. Reject unrelated trusted org file.
    guest=Client(); assert guest.login("qaowner",remember=True)
    guest.action("auth.logout")
    req=guest.action("auth.recoveryRequest",{"identity":""})["request"]
    trusted=Path(temp)/"trusted.json";trusted.write_text(json.dumps(org))
    wrong=Path(temp)/"wrong.json";wrong.write_text(json.dumps({**org,"org_sign":enc(bytes(SigningKey.generate().verify_key))}))
    args=[sys.executable,str(issuer),"--keys",str(keys),"--approve","--trusted-org"]
    bad=subprocess.run(args+[str(wrong)],input=req+"\nAPPROVE\n",text=True,capture_output=True)
    assert bad.returncode!=0 and "MRASIM-R48A." not in bad.stdout
    result=subprocess.run(args+[str(trusted)],input=req+"\nAPPROVE\n",text=True,capture_output=True,check=True)
    approval=next(line for line in result.stdout.splitlines() if "MRASIM-R48A." in line).split("MRASIM-R48A.",1)[1].strip()
    approval="MRASIM-R48A."+approval
    # Independent organization uses distinct key material and cannot consume this approval.
    other_storage=Path(temp)/"other-org";other_storage.mkdir()
    other_env=dict(os.environ,MRASIM_STORAGE=str(other_storage),MRASIM_DB_DSN="sqlite:"+str(other_storage/"db.sqlite"),MRASIM_DEMO="0")
    other_env.pop("MRASIM_APP_KEY",None)
    subprocess.run(["php","qa/build47/provision.php"],env=other_env,check=True,capture_output=True)
    port=subprocess.check_output([sys.executable,"qa/free-test-ports.py","1"],text=True).strip()
    other_proc=subprocess.Popen(["php","-S","127.0.0.1:"+port,"-t","src/public"],env=other_env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    other=Client("http://127.0.0.1:"+port+"/api.php?r=")
    try:
        for _ in range(40):
            try:other.session();break
            except OSError:time.sleep(.25)
        else:raise AssertionError("independent org server unavailable")
        other.action("auth.recoveryVerify",{"approval":approval},expected=403)
    finally:
        other_proc.terminate();other_proc.wait(timeout=10)
    guest.action("auth.recoveryVerify",{"approval":approval})
    guest.action("auth.recoveryComplete",{"approval":approval,"password":"QA-OwnerChanged-2026!"})
    guest.action("auth.recoveryComplete",{"approval":approval,"password":"QA-OwnerChanged-2026!"},expected=409)
    assert guest.login("qaowner","QA-OwnerChanged-2026!")["id"]==owner["id"]
    print("PASS real external CLI key creation and approval interoperability; wrong organization rejected")
