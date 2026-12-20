import concurrent.futures
import hashlib
import secrets
import subprocess
import datetime as dt
import http.cookiejar
import json
import os
import time
import urllib.error
import urllib.request
import uuid

def check(condition, name):
    if not condition:
        raise AssertionError(name)
    print("PASS", name, flush=True)

class Client:
    def __init__(self, port):
        self.base = f"http://127.0.0.1:{port}/api.php"
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.session = self.call("session")[1]["data"]
    def call(self, route, body=None, csrf=None):
        headers = {"Accept": "application/json"}
        if body is not None:
            headers["Content-Type"] = "application/json"
            if csrf is not None:
                headers["X-CSRF-Token"] = csrf
        request = urllib.request.Request(self.base+"?r="+route, None if body is None else json.dumps(body).encode(), headers)
        try:
            with self.opener.open(request, timeout=25) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)
    def action(self, name, data=None, record=None, version=None, request_id=None):
        body={"action":name,"data":data or {},"requestId":request_id or uuid.uuid4().hex}
        if record: body["id"]=record
        if version is not None: body["version"]=version
        return self.call("action",body,self.session["csrf"])
    def require(self, name, data=None, record=None, version=None, request_id=None):
        status,result=self.action(name,data,record,version,request_id)
        if status!=200 or not result.get("ok"): raise AssertionError(f"{name}: {status} {result.get('error','')}")
        return result["data"]
    def refresh(self):
        self.session=self.call("session")[1]["data"]
    def login(self):
        self.require("auth.login",{"email":"qaowner","password":os.environ["QA_OWNER_PASSWORD"]})
        self.refresh()

HTTP_PORTS=[int(os.getenv("QA_HTTP_A","18081")),int(os.getenv("QA_HTTP_B","18082"))]
owner=Client(HTTP_PORTS[0])
owner.login()
org=owner.session["org"]["id"]
branch=next(i for i in owner.session["units"] if i!=org)
guest=Client(HTTP_PORTS[1])
check(guest.action("branch.save",{"display_name":"Unauthorized"})[0]==401,"guest business operation rejected")
check(guest.call("action",{"action":"auth.login","data":{"email":"qaowner","password":os.environ["QA_OWNER_PASSWORD"]}},"bad")[0]==419,"CSRF forgery rejected")
check(guest.action("auth.login",{"email":"qaowner","password":"wrong-password"})[0]==401,"invalid login rejected")
check(guest.action("auth.login",{"email":"' OR 1=1 --","password":"irrelevant"})[0] in (401,422),"injection-shaped username rejected")
other=owner.require("branch.save",{"display_name":"Branch B","unit_code":"QAB"})["id"]
h1=owner.require("catalog.save",{"unit_id":branch,"name":"Hall A","item_code":"QAHA","item_kind":"HALL","capacity":100,"base_price":100})["id"]
h2=owner.require("catalog.save",{"unit_id":other,"name":"Hall B","item_code":"QAHB","item_kind":"HALL","capacity":100,"base_price":100})["id"]
role=owner.require("role.save",{"label":"QA Branch operator","role_code":"QABRANCH","audience":"STAFF","permissions":["catalog","bookings"],"scope_allowed":"UNIT_ONLY","unit_kind_allowed":"BRANCH"})["id"]
inv=owner.require("auth.invite",{"email":"qaoperator","display_name":"QA operator","unit_id":branch,"role_id":role,"scope_mode":"UNIT"})
staff=Client(HTTP_PORTS[1])
staff.require("auth.invite",{"token":inv["token"],"password":"Synthetic-operator-2026!"})
staff.refresh()
check(staff.session["staff"] and set(staff.session["units"])=={branch},"branch-scoped staff grant")
check(staff.action("catalog.save",{"unit_id":other,"name":"Forbidden Hall","item_code":"DENIED","item_kind":"HALL"})[0]==403,"cross-branch writes rejected")
check(staff.action("role.save",{"label":"Escalation","permissions":["roles"]})[0]==403,"privilege escalation rejected")
check(staff.action("backup.create")[0]==403,"non-owner backup rejected")
import tempfile
with tempfile.TemporaryDirectory() as nd:
    p=subprocess.run(["php","src/bin/prepare-branch-node.php",org,branch,nd],capture_output=True,text=True,check=True,timeout=15)
    node=json.loads(p.stdout)
    check("secret" not in node,"node enrollment exports only public identity and proof")
    check(staff.action("settings.branchNode",node)[0]==403,"non-owner branch node registration rejected")
    bad=dict(node,branch=other)
    check(owner.action("settings.branchNode",bad)[0]==403,"proof bound to exact branch")
    staged=owner.require("settings.branchNode",node)
    check(staged["state"]=="STAGED" and not staged["write_authority"] and not staged["replication_enabled"],"branch node staged without granting duplicate writer")
    check(owner.require("settings.branchNode",node)==staged,"branch registration retry preserves node identity")
    p=subprocess.run(["php","src/bin/prepare-branch-node.php",org,branch,nd],capture_output=True,text=True,timeout=15)
    check(p.returncode!=0,"existing private branch key never overwritten")

token=secrets.token_hex(32)
digest=hashlib.sha256(token.encode()).hexdigest()
check(staff.action("settings.enrollment",{"unit_id":branch,"digest":digest})[0]==403,"non-owner enrollment issuance rejected")
ticket=owner.require("settings.enrollment",{"unit_id":branch,"digest":digest})
check(ticket["unit_id"]==branch and token not in json.dumps(ticket),"owner issues scoped ticket without returning plaintext key")
# Test redemption against the same real DB from a trusted QA CLI, separate from TLS tests.
def redeem(k,rid):
    p=subprocess.run(["php","-r",'require "src/app/Enrollment.php"; try{echo packJson(Enrollment::redeem(new Database(require "src/app/config.php"),$argv[1],$argv[2]));}catch(Fault $e){fwrite(STDERR,(string)$e->status);exit(1);}',k,rid],capture_output=True,text=True,timeout=15)
    return (p.returncode,json.loads(p.stdout) if p.returncode==0 else p.stderr)
rid=uuid.uuid4().hex
code,profile=redeem(token,rid)
check(code==0 and profile["org_id"]==org and profile["unit_id"]==branch and profile["login_required"],"enrollment imports only branch identity, not session or authority")
check(redeem(token,rid)==(0,profile),"same request can resume after lost response")
check(redeem(token,uuid.uuid4().hex)==(1,"409"),"used enrollment ticket rejected for different device request")
check(redeem(secrets.token_hex(32),uuid.uuid4().hex)==(1,"403"),"unknown enrollment ticket rejected")
req=urllib.request.Request(f"http://127.0.0.1:{HTTP_PORTS[0]}/enroll.php",json.dumps({"key":token,"request_id":rid}).encode(),{"Content-Type":"application/json"})
try:
    urllib.request.urlopen(req,timeout=5)
    raise AssertionError("plaintext enrollment accepted")
except urllib.error.HTTPError as e:
    check(e.code==403,"plaintext enrollment rejected")

check(staff.action("settings.deployment",{"revision":0,"mode":"HYBRID","cloud_url":"https://example.invalid/","sync_seconds":60})[0]==403,"only owner can stage deployment changes")
check(owner.action("settings.deployment",{"revision":0,"mode":"CLOUD","cloud_url":"http://example.invalid/","sync_seconds":60})[0]==422,"insecure cloud endpoint rejected")
check(owner.action("settings.deployment",{"revision":0,"mode":"CLOUD","cloud_url":"https://user:password@example.invalid/","sync_seconds":60})[0]==422,"credentials in URL rejected")
plan=owner.require("settings.deployment",{"revision":0,"mode":"HYBRID","cloud_url":"https://example.invalid/mrasim/","sync_seconds":60})
check(plan["active_mode"]=="LOCAL" and plan["requested_mode"]=="HYBRID" and plan["status"]=="AWAITING_MIGRATION_VERIFICATION","staging does not activate unverified cloud or duplicate writers")
check(owner.call("state")[1]["data"]["deployment"]["revision"]==1,"deployment plan persisted")
check(staff.call("state")[1]["data"]["deployment"] is None,"deployment configuration hidden from non-owner")
check(owner.action("settings.deployment",{"revision":0,"mode":"LOCAL","sync_seconds":60})[0]==409,"stale deployment revision rejected")
cancel=owner.require("settings.deployment",{"revision":1,"mode":"LOCAL","sync_seconds":60})
check(cancel["active_mode"]=="LOCAL" and cancel["requested_mode"]=="LOCAL" and cancel["revision"]==2,"cancel migration plan without changing data")

check(staff.call("action",{"action":"catalog.save","data":{"unit_id":branch,"name":"CSRF","item_code":"DENIED"},"requestId":uuid.uuid4().hex})[0]==419,"missing CSRF rejected after login")
start=(dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=3)).replace(microsecond=0)
end=start+dt.timedelta(hours=3)
fmt=lambda v:v.strftime("%Y-%m-%dT%H:%M:%SZ")
payload={"resource_id":h1,"start":fmt(start),"end":fmt(end),"source_channel":"DESK","draft":False,"customer_name":"QA Client","phone":"777000000","event_type":"WEDDING"}
records=[owner.require("booking.create",payload) for _ in range(6)]
clients=[Client(HTTP_PORTS[i%2]) for i in range(6)]
for client in clients: client.login()
def hold(args):
    client,record=args
    return client.action("booking.hold",{},record["id"],record["row_version"])[0]
beg=time.perf_counter()
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    codes=list(pool.map(hold,zip(clients,records)))
elapsed=time.perf_counter()-beg
check(codes.count(200)==1 and codes.count(409)==5,"concurrent booking race: exactly one hold succeeds")
print(f"MEASURE 6 competing hold requests, 2 server processes, {elapsed:.3f} seconds",flush=True)
payload["resource_id"]=h2
second=owner.require("booking.create",payload)
check(owner.require("booking.hold",{},second["id"],second["row_version"])["state"]=="ON_HOLD","separate branch resource remains available")
rid=uuid.uuid4().hex
draft={"unit_id":branch,"draft":True,"source_channel":"LOCAL_SYNC","note":"QA retry"}
one=owner.require("booking.create",draft,request_id=rid)
two=owner.require("booking.create",draft,request_id=rid)
check(one["id"]==two["id"],"idempotent request replay")
draft["note"]="modified"
check(owner.action("booking.create",draft,request_id=rid)[0]==409,"modified replay rejected")
check(staff.action("booking.edit",{"note":"unauthorized"},second["id"],second["row_version"])[0]==403,"other branch booking protected")
from domain_acceptance import exercise
exercise(owner,branch)
owner.require("auth.logout")
owner.refresh()
check(owner.action("branch.save",{"display_name":"Logged out"})[0]==401,"logout invalidates authorization")
print("All API security and concurrency regressions passed.",flush=True)
