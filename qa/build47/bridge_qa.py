"""Actual HTTP/PDO checks, shared by SQLite and MySQL; no simulated database."""
import os, json, uuid, urllib.request, urllib.error, http.cookiejar
PORT=int(os.environ["QA_HTTP"])
BASE=f"http://127.0.0.1:{PORT}/api.php?r="
def client():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(c, route, body=None, token=None):
    headers={"Accept":"application/json"}
    if body is not None:
        headers.update({"Content-Type":"application/json","X-CSRF-Token":token or ""})
    req=urllib.request.Request(BASE+route, None if body is None else json.dumps(body).encode(), headers)
    try:
        with c.open(req,timeout=30) as res:return res.status,json.load(res)
    except urllib.error.HTTPError as e:return e.code,json.load(e)
def ok(result):
    status, obj=result
    assert status==200 and obj.get("ok"),result
    return obj["data"]
def check(condition, label):
    assert condition,label
    print("PASS:",label,flush=True)
guest=client()
check(call(guest,"modular-db")[0] in (401,403),"anonymous projection blocked")
owner=client()
session=ok(call(owner,"session"))
ok(call(owner,"action",{"action":"auth.login","data":{"email":"qaowner","password":os.environ["QA_OWNER_PASSWORD"]},"requestId":uuid.uuid4().hex},session["csrf"]))
session=ok(call(owner,"session"))
token=session["csrf"]
data=ok(call(owner,"modular-db"))
check(data["meta"]["actorUserId"]==session["user"]["id"],"projection bound to authenticated user")
check(not any('secret_digest' in row or 'secret_ciphertext' in row for row in data["auth_records"]),"credential secrets never exposed")
check(not data["catalog_items"],"no demo catalog injected")
health=ok(call(owner,"modular-health"))
check(health["core_23_ready"] and health["driver"]==os.environ["QA_DRIVER"],"live SQL schema")
branch=next(u["id"] for u in data["org_units"] if u["unit_kind"]=="BRANCH")
command={"command":"catalog.save","requestId":uuid.uuid4().hex,"data":{"unit_id":branch,"item_kind":"HALL","item_code":"QA-HALL","name":"Real SQL Hall","capacity":100,"base_price":100,"currency_code":"SAR","price_unit":"FIXED","state":"ACTIVE"}}
check(call(owner,"modular-sync",command,"wrong")[0]==419,"CSRF blocked")
check(call(owner,"modular-sync",{"entity":"workspace_sync","record":{}},token)[0]==422,"generic fake persistence rejected")
saved=ok(call(owner,"modular-sync",command,token))
check(ok(call(owner,"modular-sync",command,token))["id"]==saved["id"],"idempotent retry")
row=next(x for x in ok(call(owner,"modular-db"))["catalog_items"] if x["id"]==saved["id"])
check(row["name"]=="Real SQL Hall" and row["currency_code"]=="SAR","actual SQL insert and read")
update={"command":"catalog.save","requestId":uuid.uuid4().hex,"id":row["id"],"version":int(row["row_version"]),"data":{"name":"Updated SQL Hall","currency_code":"USD"}}
ok(call(owner,"modular-sync",update,token))
row=next(x for x in ok(call(owner,"modular-db"))["catalog_items"] if x["id"]==saved["id"])
check(row["name"]=="Updated SQL Hall" and row["currency_code"]=="USD","actual SQL update, distinct currency")
update["requestId"]=uuid.uuid4().hex
check(call(owner,"modular-sync",update,token)[0]==409,"stale version rejected")
bad={"command":"catalog.save","requestId":uuid.uuid4().hex,"data":dict(command["data"],currency_code="BAD")}
check(call(owner,"modular-sync",bad,token)[0]==422,"unsupported currency rejected")
