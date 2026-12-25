"""Independent installed-server business and rejection tests, not GUI coverage."""
from run import BASE,OUT,atomic
import requests, os, uuid, datetime, decimal
checks={}
def case(name,fn):
    try:fn();checks[name]={'status':'PASS'}
    except Exception as e:checks[name]={'status':'FAIL','reason':type(e).__name__+': '+str(e)[:160]}
    atomic(OUT/'api-checks.json',checks)
    print(name,checks[name]['status'],flush=True)
s=requests.Session();s.trust_env=False
guest=s.get(BASE+'api.php?r=session',timeout=15).json()['data']
def call(payload,csrf,session=s):
    return session.post(BASE+'api.php?r=action',json=payload,headers={'X-CSRF-Token':csrf},timeout=30)
def guest_denied():
    assert call({'action':'branch.save','data':{}},guest['csrf']).status_code==401
case('guest mutation rejected',guest_denied)
login=call({'action':'auth.login','data':{'email':'qaowner','password':os.environ['QA_OWNER_PASSWORD']}},guest['csrf'])
assert login.ok and login.json().get('ok'),'Owner authentication for API checks failed'
owner=s.get(BASE+'api.php?r=session',timeout=15).json()['data'];csrf=owner['csrf']
def state():return s.get(BASE+'api.php?r=state',timeout=20).json()['data']
def action(name,data,rec=None,version=None,expected=200,request=None):
    body={'action':name,'data':data,'requestId':request or str(uuid.uuid4())}
    if rec:body['id']=rec
    if version is not None:body['version']=version
    r=call(body,csrf)
    assert r.status_code==expected,(name,r.status_code,expected)
    return r.json().get('data')
def bad_csrf():
    assert call({'action':'branch.save','data':{}},'invalid').status_code==419
case('CSRF rejected',bad_csrf)
def draft():
    branch=next(x['id'] for x in state()['branches'] if x['unit_kind']=='BRANCH')
    org=owner['org']['id']; req=str(uuid.uuid4())
    cmd={'action':'booking.create','requestId':req,'scope':{'account':owner['user']['id'],'org':org},'data':{'unit_id':branch,'draft':True,'source_channel':'LOCAL_SYNC','note':'B35 repeat-safe offline test'}}
    a=call(cmd,csrf);b=call(cmd,csrf)
    assert a.ok and b.ok and a.json()['data']['id']==b.json()['data']['id']
    cmd['data']['note']='altered';assert call(cmd,csrf).status_code==409
    cmd['scope']['org']='0'*32;assert call(cmd,csrf).status_code==403
case('local-draft idempotency, payload mismatch, wrong org',draft)
def overlap():
    first=next(x['id'] for x in state()['branches'] if x['unit_kind']=='BRANCH')
    second=action('branch.save',{'display_name':'B35 isolated API branch','unit_code':'B35APIB'})
    h1=action('catalog.save',{'unit_id':first,'name':'B35 API hall A','item_code':'B35APIH1','item_kind':'HALL','capacity':100,'base_price':100})
    h2=action('catalog.save',{'unit_id':second['id'],'name':'B35 API hall B','item_code':'B35APIH2','item_kind':'HALL','capacity':100,'base_price':100})
    d=datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(days=45)
    form={'resource_id':h1['id'],'start':d.strftime('%Y-%m-%dT%H:%M:%SZ'),'end':(d+datetime.timedelta(hours=3)).strftime('%Y-%m-%dT%H:%M:%SZ'),'draft':False,'source_channel':'DESK','customer_name':'B35 API synthetic customer','phone':'777000000','event_type':'WEDDING'}
    a=action('booking.create',form);b=action('booking.create',form)
    assert action('booking.hold',{},a['id'],a['row_version'])['state']=='ON_HOLD'
    action('booking.hold',{},b['id'],b['row_version'],expected=409)
    form['resource_id']=h2['id'];c=action('booking.create',form)
    assert action('booking.hold',{},c['id'],c['row_version'])['state']=='ON_HOLD'
    form['resource_ids']=[h1['id'],h2['id']]; action('booking.create',form,expected=422)
case('overlap rejected and separate branch resource allowed',overlap)
def ledgers():
    ledger=state().get('ledger',[])
    assert ledger,'No ledger rows from functional journeys'
    grouped={}
    for row in ledger:
        key=(row.get('operation_id'),row.get('currency_code'))
        debit,credit=grouped.get(key,(decimal.Decimal(0),decimal.Decimal(0)))
        amount=decimal.Decimal(str(row['amount']));direction=row['direction'];assert direction in ('DEBIT','CREDIT')
        grouped[key]=(debit+(amount if direction=='DEBIT' else decimal.Decimal(0)),credit+(amount if direction=='CREDIT' else decimal.Decimal(0)))
    assert all(a==b for a,b in grouped.values()),'Unbalanced ledger entries'
case('ledger balances by operation/currency',ledgers)
atomic(OUT/'api-checks.json',checks)
if not all(x['status']=='PASS' for x in checks.values()):raise SystemExit(2)
