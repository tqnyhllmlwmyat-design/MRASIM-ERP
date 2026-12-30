"""One live organization, four currencies at once, independent bank verification."""
from http_client import Client
from decimal import Decimal
from datetime import datetime,timedelta,timezone
admin=Client();admin.login("qaowner")
reviewer=Client();reviewer.login("qaverifier")
branch=next(u["id"] for u in admin.db()["org_units"] if u["unit_kind"]=="BRANCH")
currencies=("YER-OLD","YER-NEW","SAR","USD")
banks={}; operations={}
for i,c in enumerate(currencies):
    created=admin.command("finance.account",{"unit_id":branch,"account_kind":"BANK","account_code":"QA48B"+str(i),"account_name":"Bank "+c,"currency_code":c,"display_reference":"SYNTHETIC-"+c})
    bank=admin.row("financial_accounts",created["id"])
    admin.command("finance.account",{"account_name":"Edited Bank "+c},bank["id"],bank["row_version"])
    bank=admin.row("financial_accounts",bank["id"])
    assert bank["currency_code"]==c and bank["account_name"]=="Edited Bank "+c
    banks[c]=bank["id"]
    h=admin.command("catalog.save",{"unit_id":branch,"item_kind":"HALL","name":"Hall "+c,"item_code":"QA48H"+str(i),"capacity":100,"base_price":1000,"currency_code":c,"price_unit":"FIXED","state":"ACTIVE"})["id"]
    start=datetime.now(timezone.utc)+timedelta(days=9+i)
    fmt=lambda x:x.strftime("%Y-%m-%dT%H:%M:%SZ")
    b=admin.command("booking.create",{"resource_id":h,"start":fmt(start),"end":fmt(start+timedelta(hours=2)),"source_channel":"DESK","draft":False,"customer_name":"QA customer "+c,"phone":"777000001","event_type":"WEDDING"})["id"]
    transaction_date=(datetime.now(timezone.utc)-timedelta(days=1)).date().isoformat()
    def receive(ref,amount="125.1250"):
        return admin.command("finance.receive",{"booking_id":b,"purpose":"DEPOSIT","currency":c,"channel":"BANK","account_id":bank["id"],"reference":ref,"amount":amount,"transaction_date":transaction_date,"proof_reference":"QA proof reference","notes":"QA capture note"})["id"]
    rejected=receive("QA48-REJECT-"+c)
    op=admin.row("financial_operations",rejected)
    reviewer.command("finance.verify",{"decision":"reject","note":"Synthetic bank statement mismatch"},rejected,op["row_version"])
    assert admin.row("financial_operations",rejected)["state"]=="REJECTED"
    assert not [x for x in admin.db()["ledger_entries"] if x["operation_id"]==rejected]
    ref="QA48-MATCH-"+c; op_id=receive(ref)
    op=admin.row("financial_operations",op_id)
    assert op["transaction_date"]==transaction_date and op["proof_reference"]=="QA proof reference" and op["notes"]=="QA capture note"
    admin.command("finance.verify",{"decision":"verify","note":"Self approval prohibited"},op_id,op["row_version"],expected=403)
    reviewer.command("finance.verify",{"decision":"verify","note":"QA synthetic bank statement verified","amount":"124","currency":c,"reference":ref},op_id,op["row_version"])
    op=admin.row("financial_operations",op_id);assert op["state"]=="REQUIRES_REVIEW"
    assert not [x for x in admin.db()["ledger_entries"] if x["operation_id"]==op_id]
    reviewer.command("finance.verify",{"decision":"verify","note":"QA synthetic bank statement verified","amount":"125.1250","currency":c,"reference":ref},op_id,op["row_version"])
    posted=admin.row("financial_operations",op_id)
    assert posted["state"]=="POSTED" and posted["transaction_date"]==transaction_date
    assert posted["proof_reference"]=="QA proof reference" and posted["notes"]=="QA capture note"
    balances=admin.row("bookings",b)["financial_by_currency"][c]
    assert Decimal(str(balances["deposit_balance"]))==Decimal("125.1250")
    assert Decimal(str(balances["received_amount"]))==0, "security deposit must not be counted as rent/advance"
    advance_ref="QA48-ADVANCE-"+c
    advance=admin.command("finance.receive",{"booking_id":b,"purpose":"ADVANCE","currency":c,"channel":"BANK","account_id":bank["id"],"reference":advance_ref,"amount":"25"})["id"]
    advance_row=admin.row("financial_operations",advance)
    reviewer.command("finance.verify",{"decision":"verify","note":"QA booking advance verified","amount":"25","currency":c,"reference":advance_ref},advance,advance_row["row_version"])
    balances=admin.row("bookings",b)["financial_by_currency"][c]
    assert Decimal(str(balances["received_amount"]))==Decimal("25") and Decimal(str(balances["deposit_balance"]))==Decimal("125.1250")
    op=admin.row("financial_operations",op_id)
    reviewer.command("finance.verify",{"decision":"verify","note":"Duplicate not permitted"},op_id,op["row_version"],expected=409)
    admin.command("finance.receive",{"booking_id":b,"purpose":"DEPOSIT","currency":c,"channel":"BANK","account_id":bank["id"],"reference":ref,"amount":"125.1250"},expected=409)
    operations[c]=op_id
db=admin.db()
for c,op in operations.items():
    lines=[l for l in db["ledger_entries"] if l["operation_id"]==op]
    assert len(lines)==2 and {l["currency_code"] for l in lines}=={c}
    assert sum(Decimal(str(l["amount"]))*(1 if l["direction"]=="DEBIT" else -1) for l in lines)==0
    assert any(l["account_id"]==banks[c] and l["direction"]=="DEBIT" and Decimal(str(l["amount"]))==Decimal("125.1250") for l in lines)
    docs=[d for d in db["documents"] if d.get("source_operation_id")==op]
    # Existing document schema links receipt by operation; verify all created receipt currencies on projection.
    if docs: assert all(d["currency_code"]==c for d in docs)
    print("PASS bank create/edit/reject/mismatch/verify/replay and balanced ledger",c)
for c in currencies[1:]:
    source=admin.row("financial_accounts",banks["YER-OLD"])
    admin.command("finance.transfer",{"destination_account_id":banks[c],"amount":"1","reason":"Cross currency forbidden"},source["id"],source["row_version"],expected=422)
print("PASS four simultaneously isolated currencies in one organization; no external bank transaction claimed")
