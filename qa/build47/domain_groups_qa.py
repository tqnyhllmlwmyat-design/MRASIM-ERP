"""Independent HTTP checks; every CI group receives a fresh database."""
import os, json, uuid, urllib.request, urllib.error
from http.cookiejar import CookieJar
import datetime as dt

BASE=f"http://127.0.0.1:{os.environ['QA_HTTP']}/api.php?r="
GROUP=os.environ['QA_VIEWPORT_GROUP']
http=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
def call(route, body=None, token=None):
    headers={"Accept":"application/json"}
    if body is not None: headers.update({"Content-Type":"application/json","X-CSRF-Token":token or ""})
    req=urllib.request.Request(BASE+route, None if body is None else json.dumps(body).encode(), headers)
    try:
        with http.open(req,timeout=45) as response: return response.status,json.load(response)
    except urllib.error.HTTPError as error: return error.code,json.load(error)
def good(response):
    status,result=response
    assert status==200 and result["ok"],response
    return result["data"]
def command(name,data,id=None,version=None):
    return good(call("modular-sync",{"command":name,"data":data,"id":id,"version":version,"requestId":uuid.uuid4().hex},csrf))
def blocked(name,data,id=None,version=None,status=409):
    actual=call("modular-sync",{"command":name,"data":data,"id":id,"version":version,"requestId":uuid.uuid4().hex},csrf)
    assert actual[0]==status,actual
def db():return good(call("modular-db"))
def row(collection,id):return next(r for r in db()[collection] if r["id"]==id)
def check(condition,label):
    assert condition,label
    print("PASS",label,flush=True)
session=good(call("session"))
good(call("action",{"action":"auth.login","data":{"email":"qaowner","password":os.environ["QA_OWNER_PASSWORD"]},"requestId":uuid.uuid4().hex},session["csrf"]))
csrf=good(call("session"))["csrf"]
branch=next(u["id"] for u in db()["org_units"] if u["unit_kind"]=="BRANCH")
currency=os.environ.get("QA_CURRENCY","YER-OLD")

def make_booking():
    hall=command("catalog.save",{"unit_id":branch,"item_kind":"HALL","name":"QA Domain Hall","item_code":"QA-DOMAIN","capacity":100,"base_price":1000,"currency_code":currency,"price_unit":"FIXED","state":"ACTIVE"})["id"]
    start=(dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=9)).replace(microsecond=0)
    fmt=lambda t:t.strftime("%Y-%m-%dT%H:%M:%SZ")
    return command("booking.create",{"resource_id":hall,"start":fmt(start),"end":fmt(start+dt.timedelta(hours=2)),"source_channel":"DESK","draft":False,"customer_name":"QA customer","phone":"777000001","event_type":"WEDDING"})["id"]

if GROUP=="crm":
    result=command("customer.save",{"unit_id":branch,"name":"CRM test","phone_e164":"+967777000003","segment":"INDIVIDUAL","preferred_currency":currency,"national_id_or_cr":"QA-123456"})
    customer=row("customers",result["id"])
    check(customer["name"]=="CRM test" and "QA-123456" not in json.dumps(customer),"scoped CRM write with masked identifier")
    command("customer.save",{"unit_id":branch,"name":"CRM edited","phone_e164":"+967777000003"},customer["id"],customer["row_version"])
    check(row("customers",customer["id"])["name"]=="CRM edited","CRM edit persisted")
    blocked("customer.save",{"unit_id":branch,"name":"stale","phone_e164":"+967777000003"},customer["id"],customer["row_version"])
    complaint=command("complaint.save",{"unit_id":branch,"summary":"QA complaint","severity":"HIGH"})["id"]
    c=row("complaints",complaint)
    check(c["state"]=="OPEN" and c["sla_due_at"],"complaint persisted with SLA")
    command("complaint.save",{"state":"RESOLVED","resolution_note":"Verified resolution"},complaint,c["row_version"])
    check(row("complaints",complaint)["state"]=="RESOLVED","complaint resolved")
elif GROUP=="booking":
    booking=make_booking()
    check(row("bookings",booking)["state"] not in ("DRAFT","CANCELLED"),"booking persisted")
    due=(dt.datetime.now()+dt.timedelta(days=2)).strftime("%Y-%m-%dT23:59")
    result=command("document.createIssue",{"booking_id":booking,"doc_kind":"QUOTE","currency_code":currency,"due_at":due})
    doc=row("documents",result["id"])
    check(doc["state"]=="ISSUED" and doc["content_digest"],"atomic quote issue with digest")
    check(command("document.verifyDigest",{},doc["id"],doc["row_version"])["valid"],"quote content digest recomputed")
elif GROUP=="operations":
    booking=make_booking()
    due=(dt.datetime.now()+dt.timedelta(days=5)).strftime("%Y-%m-%dT12:00")
    result=command("work.create",{"booking_id":booking,"work_kind":"INTERNAL_TASK","title":"QA task","due_at":due,"department":"Operations","priority":"HIGH","lines":[{"description":"Check equipment","quantity":1,"line_kind":"TASK"}],"draft":True})
    current=row("work_orders",result["id"])
    check(current["task_priority"]=="HIGH" and current["title"]=="QA task","task persisted in work_orders")
    lines=[l for l in db()["work_order_lines"] if l["work_order_id"]==current["id"]]
    check(len(lines)==1 and lines[0]["description"]=="Check equipment","task checklist persisted in work_order_lines")
elif GROUP=="finance":
    account=command("finance.account",{"unit_id":branch,"account_kind":"CASH","account_code":"QA-CASH","account_name":"QA treasury","currency_code":currency})["id"]
    check(row("financial_accounts",account)["currency_code"]==currency,"treasury SQL account persisted")
    op=command("finance.expense",{"unit_id":branch,"currency":currency,"channel":"CASH","account_id":account,"amount":"20.0000","reason":"QA expense"})["id"]
    operation=row("financial_operations",op)
    check(operation["state"]=="AWAITING_APPROVAL","expense pending review, not posted")
    blocked("finance.approve",{"decision":"APPROVED"},op,operation["row_version"],403)
    check(not [x for x in db()["ledger_entries"] if x["operation_id"]==op],"self approval did not write ledger")
    # Separate real actors exercise approval/execution and double-entry postings.
    def login(name):
        global http,csrf
        http=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
        token=good(call("session"))["csrf"]
        good(call("action",{"action":"auth.login","data":{"email":name,"password":os.environ["QA_OWNER_PASSWORD"]},"requestId":uuid.uuid4().hex},token))
        csrf=good(call("session"))["csrf"]
    def post(op_id,reference=None):
        login("qareviewer")
        current=row("financial_operations",op_id)
        command("finance.approve",{"decision":"APPROVED"},op_id,current["row_version"])
        current=row("financial_operations",op_id)
        blocked("finance.execute",{"reference":reference or "QA-NONE"},op_id,current["row_version"],403)
        login("qaexecutor")
        current=row("financial_operations",op_id)
        command("finance.execute",{"reference":reference or "QA-NONE"},op_id,current["row_version"])
        login("qaowner")
        check(row("financial_operations",op_id)["state"]=="POSTED","operation posted after independent maker-reviewer-executor")
        from decimal import Decimal
        lines=[l for l in db()["ledger_entries"] if l["operation_id"]==op_id]
        check(len(lines)>=2 and all(l["currency_code"]==currency for l in lines) and sum(Decimal(str(l["amount"]))*(1 if l["direction"]=="DEBIT" else -1) for l in lines)==0,"balanced currency-isolated ledger")
    opening=command("finance.opening",{"account_id":account,"amount":"1000","reason":"Opening treasury"})["id"]
    post(opening)
    owner=next(u["id"] for u in db()["users"] if u.get("display_name")=="QA Owner")
    advance=command("finance.staffAdvance",{"unit_id":branch,"currency":currency,"channel":"CASH","account_id":account,"staff_user_id":owner,"amount":"100","due_date":(dt.date.today()+dt.timedelta(days=10)).isoformat(),"reason":"QA field expense"})["id"]
    post(advance,"QA-ADVANCE-1")
    check(row("staff_advances",advance)["state"]=="ACTIVE","staff custody projected from posted operation")
    settlement=command("finance.staffSettle",{"expense_amount":"70","channel":"CASH","account_id":account,"reason":"QA receipts and cash return"},advance,row("financial_operations",advance)["row_version"])["id"]
    post(settlement,"QA-SETTLE-1")
    check(row("staff_advances",advance)["state"]=="SETTLED","settlement closed custody")
    control=[a for a in db()["financial_accounts"] if a["unit_id"]==branch and a["currency_code"]==currency]
    expense=next(a for a in control if a["account_kind"]=="OPERATING_EXPENSE")
    equity=next(a for a in control if a["account_kind"]=="OPENING_EQUITY")
    manual=command("finance.manual",{"unit_id":branch,"currency":currency,"reason":"QA controlled adjustment","lines":[{"account_id":expense["id"],"direction":"DEBIT","amount":"10"},{"account_id":equity["id"],"direction":"CREDIT","amount":"10"}]})["id"]
    post(manual)
elif GROUP=="maintenance":
    diag=command("settings.diagnostic",{})
    check(diag["result"]["database"] and diag["result"]["storage_writable"],"actual SQL and storage diagnostic")
    check(any(d["id"]==diag["id"] for d in db()["diagnostic_runs"]),"diagnostic saved to audit events")
    if os.environ["QA_DRIVER"]=="sqlite":
        snap=command("backup.create",{})
        check(command("backup.verify",{"name":snap["name"]})["valid"],"SQLite archive verified from persisted SHA-256")
else:
    raise ValueError(GROUP)
