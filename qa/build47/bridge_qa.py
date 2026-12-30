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
# T08: exact persisted setup/cleanup units, including zero and full-day boundaries.
for minutes in (0,1,2,4,59,60,1440,0):
    hall=next(x for x in ok(call(owner,"modular-db"))["catalog_items"] if x["id"]==saved["id"])
    ok(call(owner,"modular-sync",{"command":"catalog.save","requestId":uuid.uuid4().hex,
       "id":hall["id"],"version":int(hall["row_version"]),"data":{"setup_minutes":minutes,"cleanup_minutes":minutes}},token))
    hall=next(x for x in ok(call(owner,"modular-db"))["catalog_items"] if x["id"]==saved["id"])
    check(int(hall["setup_minutes"])==minutes and int(hall["cleanup_minutes"])==minutes,f"T08 persisted setup/cleanup {minutes} minutes")



# Regression: T01/T02 exact persisted organization policy and a fresh session read.
def root_org(c):
    return next(u for u in ok(call(c,"modular-db"))["org_units"] if u["unit_kind"]=="ORG")
original_org=root_org(owner)
for value in (0,15,40,0):
    org=root_org(owner)
    changed=ok(call(owner,"modular-sync",{"command":"org.update","id":org["id"],"version":int(org["row_version"]),
       "requestId":uuid.uuid4().hex,"data":{"deposit_mode":"PERCENT","deposit_value":value}},token))
    current=root_org(owner)
    check(int(current["row_version"])>int(org["row_version"]),"deposit row version advances")
    check(float(current["booking_policy"]["deposit_value"])==value and "deposit_percent" not in current["booking_policy"],"canonical deposit persisted")
    check(float(changed["organization"]["booking_policy"]["deposit_value"])==value,"mutation returns persisted deposit")
org=root_org(owner)
ok(call(owner,"modular-sync",{"command":"org.update","id":org["id"],"version":int(org["row_version"]),
   "requestId":uuid.uuid4().hex,"data":{"deposit_mode":"FIXED","deposit_value":"1200","deposit_currency":"SAR"}},token))
org=root_org(owner)
ok(call(owner,"modular-sync",{"command":"org.update","id":org["id"],"version":int(org["row_version"]),
   "requestId":uuid.uuid4().hex,"data":{"display_name":org["display_name"]+" QA"}},token))
separate=client()
st=ok(call(separate,"session"))
ok(call(separate,"action",{"action":"auth.login","data":{"email":"qaowner","password":os.environ["QA_OWNER_PASSWORD"]},"requestId":uuid.uuid4().hex},st["csrf"]))
org=root_org(separate)
check(org["booking_policy"]["deposit_mode"]=="FIXED" and float(org["booking_policy"]["deposit_value"])==1200 and org["booking_policy"]["deposit_currency"]=="SAR","fixed deposit survives unrelated settings and separate session")
# T03/T04/T05: read values from a second authenticated session.
changed_org=root_org(owner)
ok(call(owner,"modular-sync",{"command":"org.update","id":changed_org["id"],"version":int(changed_org["row_version"]),
   "requestId":uuid.uuid4().hex,"data":{"contract_required":True,"hold_minutes":95,"max_days":180,"phone":"+967777000005","email":"qa-contact@example.invalid","address":"QA address"}},token))
fresh=root_org(separate)
check(fresh["booking_policy"]["confirm_with_contract"] is True and fresh["booking_policy"]["max_future_days"]==180 and int(fresh["hold_minutes"])==95,"T03/T04 policy read across sessions")
check(fresh["public_contact"]["phone"]=="+967777000005" and fresh["public_contact"]["email"]=="qa-contact@example.invalid" and fresh["public_contact"]["address"]=="QA address","T05 contact read across sessions")
changed_org=root_org(owner)
ok(call(owner,"modular-sync",{"command":"org.update","id":changed_org["id"],"version":int(changed_org["row_version"]),
   "requestId":uuid.uuid4().hex,"data":{"contract_required":False}},token))
check(root_org(separate)["booking_policy"]["confirm_with_contract"] is False,"T03 contract switched off")
# T53: use a disposable QA owner fixture, not real identity data.
profile=ok(call(owner,"session"))["user"]
old_phone=profile.get("phone_e164")
new_phone="+967777888991" if old_phone!="+967777888991" else "+967777888992"
def profile_action(data):
    return call(owner,"action",{"action":"auth.profile","data":data,"requestId":uuid.uuid4().hex},token)
check(profile_action({"phone":new_phone})[0]==403,"T53 phone edit requires current password")
ok(profile_action({"phone":new_phone,"current_password":os.environ["QA_OWNER_PASSWORD"]}))
check(ok(call(owner,"session"))["user"]["phone_e164"]==new_phone,"T53 verified phone edit persisted")
ok(profile_action({"phone":old_phone or "","current_password":os.environ["QA_OWNER_PASSWORD"]}))

audit_page=ok(call(owner,"modular-audit-page",{"page":1},token))
check(audit_page["total"]>=len(audit_page["rows"]) and audit_page["page_size"]==50,"T51 audit paging metadata")
check(call(guest,"modular-audit-page",{"page":1},token)[0] in (401,403),"T51 unauthenticated audit blocked")
report=ok(call(owner,"modular-audit-verify"))
check(report["total"]>=report["valid"]>0 and report["broken"]==0,"server recalculates new audit event digests")
# Restore a neutral deposit fixture for subsequent domain groups.
org=root_org(owner)
ok(call(owner,"modular-sync",{"command":"org.update","id":org["id"],"version":int(org["row_version"]),
   "requestId":uuid.uuid4().hex,"data":{"deposit_mode":"NONE","deposit_value":0,"display_name":original_org["display_name"]}},token))
