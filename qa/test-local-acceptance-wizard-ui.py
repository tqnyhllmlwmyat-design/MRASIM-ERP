"""Visible signed physical request, binding proof and acceptance receipt export, simulated native bridge."""
from pathlib import Path
from urllib.parse import urlparse
import json,mimetypes,os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'src/public'
ORG='a'*32;BRANCH='b'*32;NODE='c'*32;USER='d'*32;SHA='1'*64
KEY='A'*43+'=';CENTER='B'*43+'=';FP='2'*64;FILESHA='3'*64
IDENTITY={'org':ORG,'branch':BRANCH,'node':NODE,'public_key':KEY,'proof':'A'*86+'=='}
SEED={'org':ORG,'branch':BRANCH,'recipient_node':NODE,'sha256':SHA,'counts':{'org_units':2,'users':1,'roles':1,'role_permissions':1,'role_grants':1},'expires_at':9999999999}
PHYSICAL={'server_uuid':'12345678-1234-1234-1234-123456789abc','database_name':'mrasim'}
STATUS={'org':ORG,'branch':BRANCH,'node':NODE,'seed_sha256':SHA,'physical':PHYSICAL,'node_public_key':KEY,'root_key_sha256':FP,'staff':[],'binding':None}
REQUEST={'v':1,'purpose':'MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST','org':ORG,'branch':BRANCH,'node':NODE,'node_public_key':KEY,'root_key_sha256':FP,'seed_sha256':SHA,**PHYSICAL,'issued_at':12345,'expires_at':13245,'request_id':'e'*32}
BINDING={'state':'STAGED','org':ORG,'partition':BRANCH,'node':NODE,'write_authority':False,'replication_enabled':False,'revision':1,'epoch':1,**PHYSICAL,'manifest_sha256':'7'*64,'binding_sha256':'8'*64}
GRANT={'state':'GRANT_STAGED','org':ORG,'partition':BRANCH,'node':NODE,'seed_sha256':SHA,'write_authority':False,'replication_enabled':False,'grant_sha256':'9'*64}
RECEIPT={'state':'ACTIVATION_RECORDED','org':ORG,'partition':BRANCH,'node':NODE,'seed_sha256':SHA,'user':USER,'credential_authorization_sha256':FILESHA,'write_authority':False,'replication_enabled':False,'login_enabled':False,'grant_sha256':'9'*64,'grant_id':'f'*32}
PAYLOADS={'status':{'runtimeReady':True,'configured':False,'branchPreparationEligible':False,'preparedBranchIdentity':IDENTITY,'branchSeedState':'IMPORTED','branchSeedResult':SEED,'addresses':['127.0.0.1']},'staged-branch-status':STATUS,'physical-binding-request':{'summary':REQUEST,'sha256':FILESHA,'filename':'physical.mrasimbindrequest'},'binding-stage':{'summary':BINDING,'bindingWire':'{"body":"binding","issuer_sig":"root","node_sig":"node"}','summarySha256':'8'*64,'proofSha256':FILESHA,'proofFilename':'binding.mrasimbindproof'},'grant-stage':GRANT,'acceptance-stage':{'summary':RECEIPT,'receiptSha256':FILESHA,'receiptFilename':'receipt.mrasimaccept'},'acceptance-current':{'summary':RECEIPT,'receiptSha256':FILESHA,'receiptFilename':'receipt.mrasimaccept'}}
BRIDGE="""window.calls=[];window.chrome={webview:{addEventListener(n,h){window.reply=h},postMessage(m){calls.push(m);let data=m.command==='choose-stage-package'?{selectionToken:'token-'+m.payload.kind,fileName:m.payload.kind+'.json'}:m.command==='save-stage-public'?{fileName:m.payload.kind+'.signed',sha256:'3'.repeat(64)}:window.payloads[m.command];setTimeout(()=>reply({data:{id:m.id,ok:true,data}}),10)}}};"""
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
        page.locator('#staged-root-key').fill(KEY);page.locator('#staged-refresh').click();page.locator('#staged-store').wait_for()
        page.locator('#physical-binding-request').click(timeout=3000)
        page.locator('#physical-request-result').wait_for()
        assert PHYSICAL['server_uuid'] in page.locator('#physical-request-result').inner_text()
        page.locator('#save-binding-request').click()
        page.locator('#binding-choose').click();page.locator('#binding-filename').get_by_text('binding.json',exact=True).wait_for()
        page.locator('#binding-sha').fill(FILESHA);page.locator('#binding-confirm').check();page.locator('#binding-stage').click();page.locator('#binding-result').wait_for()
        page.locator('#save-binding-proof').click()
        page.locator('#grant-choose').click();page.locator('#grant-filename').get_by_text('grant.json',exact=True).wait_for()
        page.locator('#grant-sha').fill(FILESHA);page.locator('#grant-central-key').fill(CENTER);page.locator('#grant-central-fingerprint').fill(FP)
        page.locator('#grant-confirm').check();page.locator('#grant-stage').click();page.locator('#grant-result').wait_for()
        page.locator('#acceptance-choose').click();page.locator('#acceptance-filename').get_by_text('acceptance.json',exact=True).wait_for()
        page.locator('#acceptance-sha').fill(FILESHA)
        assert page.locator('#acceptance-stage').is_disabled()
        page.locator('#acceptance-confirm').check();page.locator('#acceptance-stage').click();page.locator('#acceptance-result').wait_for()
        assert USER in page.locator('#acceptance-result').inner_text()
        page.locator('#save-acceptance').click()
        assert page.evaluate("calls.filter(x=>x.command==='save-stage-public').map(x=>x.payload)")==[{'kind':'binding-request'},{'kind':'binding-proof'},{'kind':'acceptance'}]
        accepted=page.evaluate("calls.find(x=>x.command==='acceptance-stage').payload")
        assert accepted=={'rootPublicKey':KEY,'selectionToken':'token-acceptance','packageSha256':FILESHA,'centralPublicKey':CENTER,'centralFingerprint':FP,'confirmed':True}
        assert not page.evaluate("calls.some(x=>['open','provision','activate','import-lease'].includes(x.command))")
        page.locator('#acceptance-current').click();page.locator('#acceptance-result').wait_for()
        assert page.evaluate('localStorage.length')==0 and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.close()
        print('PASS node signed physical request, signed binding proof and local acceptance receipt export without activation',w,h)
    browser.close()
