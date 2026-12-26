"""Visible first-run seed import with simulated native bridge, not installer acceptance."""
from pathlib import Path
from urllib.parse import urlparse
import json,mimetypes,os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'src/public'
ORG='a'*32;BRANCH='b'*32;NODE='c'*32;TOKEN='test-selection'
IDENTITY={'org':ORG,'branch':BRANCH,'node':NODE,'public_key':'A'*43+'=','proof':'A'*86+'=='}
KEY='B'*43+'=';FP='d'*64;SHA='e'*64
SUMMARY={'org':ORG,'branch':BRANCH,'recipient_node':NODE,'expires_at':9999999999,'sha256':SHA,'counts':{'org_units':2,'users':1,'roles':1,'role_permissions':1,'role_grants':1}}
BRIDGE="""window.calls=[];window.chrome={webview:{addEventListener(n,h){window.reply=h},postMessage(m){calls.push(m);let data=m.command==='status'?window.statusData:m.command==='choose-branch-seed'?{selectionToken:'test-selection',fileName:'branch.seed.json'}:m.command==='preflight-branch-seed'?window.summary:{...window.summary,state:'IMPORTED',write_authority:false,replication_enabled:false};setTimeout(()=>reply({data:{id:m.id,ok:true,data}}),10)}}};"""
def serve(route):
    f=ROOT/urlparse(route.request.url).path.lstrip('/')
    if f.is_file():route.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    else:route.fulfill(status=404,body='Not found')
def page_for(browser,w,h,state='READY'):
    page=browser.new_page(viewport={'width':w,'height':h})
    status={'runtimeReady':True,'configured':False,'branchPreparationEligible':False,'preparedBranchIdentity':IDENTITY,'branchSeedState':state,'branchSeedResult':SUMMARY if state=='IMPORTED' else None,'addresses':['127.0.0.1']}
    page.add_init_script('window.statusData='+json.dumps(status)+';window.summary='+json.dumps(SUMMARY)+';'+BRIDGE)
    page.route('**/*',serve)
    page.goto('http://127.0.0.1:43184/setup/index.html')
    page.locator('#install-next').click();page.locator('#setup-app').wait_for(state='visible')
    return page
with sync_playwright() as p:
    browser=p.chromium.launch(**({'channel':'msedge'} if os.name=='nt' else {}))
    for w,h in [(1440,1000),(1024,697),(430,932)]:
        page=page_for(browser,w,h)
        page.locator('#seed-choose').click(timeout=3000)
        page.locator('#seed-filename').get_by_text('branch.seed.json',exact=True).wait_for()
        page.locator('#seed-root-key').fill(KEY)
        page.locator('#seed-root-fingerprint').fill(FP)
        page.locator('#seed-sha256').fill('invalid')
        page.locator('#seed-verify').click()
        assert page.locator('#error').is_visible()
        assert not page.evaluate("calls.some(x=>x.command==='preflight-branch-seed')")
        page.locator('#seed-sha256').fill(SHA)
        page.locator('#seed-verify').click()
        page.locator('#seed-review').wait_for()
        assert SHA in page.locator('#seed-review').inner_text()
        assert page.locator('#seed-import').is_disabled()
        page.locator('#seed-confirm').check()
        assert page.locator('#seed-import').is_enabled()
        page.locator('#seed-sha256').fill('f'*64)
        assert page.locator('#seed-import').is_disabled()
        page.locator('#seed-sha256').fill(SHA);page.locator('#seed-verify').click()
        page.locator('#seed-review').wait_for()
        page.locator('#seed-confirm').check()
        page.locator('#seed-import').click()
        page.locator('#seed-imported').wait_for()
        assert not page.locator('#seed-import').count()
        assert not page.evaluate("calls.some(x=>['open','provision','prepare-branch'].includes(x.command))")
        request=page.evaluate("calls.find(x=>x.command==='import-branch-seed').payload")
        assert request=={'selectionToken':TOKEN,'rootPublicKey':KEY,'rootFingerprint':FP,'seedSha256':SHA,'confirmed':True}
        assert page.evaluate('localStorage.length')==0
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.close()
        print('PASS visible independent seed import remains quarantined',w,h)
    for status in ['QUARANTINED','IMPORTED','UNAVAILABLE']:
        page=page_for(browser,1024,697,status)
        assert not page.locator('#seed-import').count()
        assert not page.locator('#seed-choose').count()
        assert not page.locator('button[form=wizard]').is_visible()
        page.close()
    browser.close()
    print('PASS persisted quarantine/import states never enable login or repeat import')
