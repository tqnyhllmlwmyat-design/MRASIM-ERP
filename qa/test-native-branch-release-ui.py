"""Visible explicit native branch release after verified local activation; simulated bridge only."""
from pathlib import Path
from urllib.parse import urlparse
import json,mimetypes,os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'src/public'
ORG='a'*32;BRANCH='b'*32;NODE='c'*32;USER='d'*32;SHA='1'*64
KEY='A'*43+'=';CENTER='B'*43+'=';FP='2'*64;TOPO='3'*64;LEASE='4'*64
IDENTITY={'org':ORG,'branch':BRANCH,'node':NODE,'public_key':KEY,'proof':'A'*86+'=='}
SEED={'org':ORG,'branch':BRANCH,'recipient_node':NODE,'sha256':SHA,'counts':{'org_units':2,'users':1,'roles':1,'role_permissions':1,'role_grants':1},'expires_at':9999999999}
PHYSICAL={'server_uuid':'12345678-1234-1234-1234-123456789abc','database_name':'mrasim'}
BASE={'org':ORG,'partition':BRANCH,'node':NODE,'user':USER,'role_ids':['e'*32],'grant_ids':['f'*32],'lease_id':'5'*32,'issued_at':12345,'expires_at':13245,**PHYSICAL}
REVIEW={**BASE,'state':'LEASE_VERIFIED_FOR_ACTIVATION','write_authority':False,'replication_enabled':False,'login_enabled':False,'topology_sha256':TOPO,'lease_sha256':LEASE,'seed_sha256':SHA,'profile_sha256':'6'*64,'receipt_sha256':'7'*64,'endpoint':'https://center.example.invalid:43790/branch-sync.php','certificate_sha256':'8'*64}
RESULT={**BASE,'state':'LOCAL_ACTIVE','write_authority':True,'replication_enabled':False,'session_created':False,'quarantine_retained':True,'service_started':False,'bootstrap_verified':True,'sender_bound':True,'topology_sha256':TOPO,'lease_sha256':LEASE,'seed_sha256':SHA}
PAYLOADS={'status':{'runtimeReady':True,'configured':False,'branchPreparationEligible':False,'preparedBranchIdentity':IDENTITY,'branchSeedState':'IMPORTED','branchSeedResult':SEED,'addresses':['127.0.0.1','10.0.0.5','8.8.8.8'],'branchReleaseAddresses':['10.0.0.5']},'activation-preflight':REVIEW,'activation-commit':RESULT,'activation-status':RESULT,'release-preflight':{**RESULT,'state':'RELEASE_READY','local_ip':'10.0.0.5','org_name':'Demo org','branch_name':'Demo branch'},'release-commit':{**RESULT,'state':'RELEASED','local_ip':'10.0.0.5','org_name':'Demo org','branch_name':'Demo branch','endpoint':'https://10.0.0.5:43790/','pin':KEY,'quarantine_retained':False,'service_started':True,'worker_started':True,'login_url':'http://127.0.0.1:43789/#/login?mode=staff'}}
BRIDGE="""window.calls=[];window.chrome={webview:{addEventListener(n,h){window.reply=h},postMessage(m){calls.push(m);let data=m.command==='choose-stage-package'?{selectionToken:'token-'+m.payload.kind,fileName:m.payload.kind+'.mrasim'}:window.payloads[m.command];setTimeout(()=>reply({data:{id:m.id,ok:true,data}}),10)}}};"""
def serve(route):
    f=ROOT/urlparse(route.request.url).path.lstrip('/')
    if f.is_file():route.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    else:route.fulfill(status=404,body='Not found')
with sync_playwright() as p:
    browser=p.chromium.launch(**({'channel':'msedge'} if os.name=='nt' else {}))
    for w,h in [(1440,1000),(1024,697),(430,932)]:
        page=browser.new_page(viewport={'width':w,'height':h})
        page.add_init_script('window.payloads='+json.dumps(PAYLOADS)+';'+BRIDGE);page.route('**/*',serve)
        page.goto('http://127.0.0.1:43184/setup/index.html');page.locator('#install-next').click();page.locator('#setup-app').wait_for(state='visible')
        page.locator('#staged-root-key').fill(KEY)
        page.locator('#activation-center-key').fill(CENTER,timeout=3000)
        page.locator('#activation-center-fingerprint').fill(FP)
        page.locator('#topology-choose').click();page.locator('#topology-filename').get_by_text('topology.mrasim',exact=True).wait_for()
        page.locator('#topology-sha').fill(TOPO)
        page.locator('#lease-choose').click();page.locator('#lease-filename').get_by_text('lease.mrasim',exact=True).wait_for()
        page.locator('#lease-sha').fill('invalid')
        page.locator('#activation-preflight').click()
        assert not page.evaluate("calls.some(x=>x.command==='activation-preflight')")
        page.locator('#lease-sha').fill(LEASE);page.locator('#activation-preflight').click();page.locator('#activation-review').wait_for()
        assert USER in page.locator('#activation-review').inner_text() and LEASE in page.locator('#activation-review').inner_text()
        assert page.locator('#activation-commit').is_disabled()
        page.locator('#activation-confirm').check();assert page.locator('#activation-commit').is_enabled()
        page.locator('#lease-sha').fill('9'*64);assert page.locator('#activation-commit').is_disabled()
        page.locator('#lease-sha').fill(LEASE);page.locator('#activation-preflight').click();page.locator('#activation-review').wait_for()
        page.locator('#activation-confirm').check();page.locator('#activation-commit').click();page.locator('#activation-result').wait_for()
        payload=page.evaluate("calls.find(x=>x.command==='activation-commit').payload")
        assert payload=={'rootPublicKey':KEY,'centralPublicKey':CENTER,'centralFingerprint':FP,'topologyToken':'token-topology','topologySha256':TOPO,'leaseToken':'token-lease','leaseSha256':LEASE,'confirmed':True}
        assert not page.evaluate("calls.some(x=>['open','provision','release','start-server'].includes(x.command))")
        assert not page.locator('button[form=wizard]').is_visible()
        page.locator('#activation-status').click();page.locator('#activation-result').wait_for()
        page.locator('#release-ip').wait_for(timeout=3000)
        assert page.locator('#release-ip option').all_text_contents()==['اختر عنوان الشبكة المحلية','10.0.0.5']
        page.locator('#release-ip').select_option('10.0.0.5')
        page.locator('#release-preflight').click();page.locator('#release-review').wait_for()
        assert page.locator('#release-commit').is_disabled()
        page.locator('#release-confirm').check();page.locator('#release-commit').click();page.locator('#release-result').wait_for()
        calls=page.evaluate("calls.filter(x=>x.command.startsWith('release-'))")
        assert calls[0]['payload']=={'rootPublicKey':KEY,'centralPublicKey':CENTER,'centralFingerprint':FP,'localIp':'10.0.0.5'}
        assert calls[1]['payload']=={**calls[0]['payload'],'expectedLeaseSha256':LEASE,'confirmed':True}
        assert page.locator('#release-open').is_visible() and '10.0.0.5' in page.locator('#release-result').inner_text()
        assert page.evaluate('localStorage.length')==0 and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.close()
        print('PASS exact topology/lease preview, explicit local activation, quarantine retained/no service launch',w,h)
    browser.close()
