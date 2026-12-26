"""Visible staged-only first-run credential/binding/grant paths with simulated native bridge."""
from pathlib import Path
from urllib.parse import urlparse
import json,mimetypes,os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'src/public'
ORG='a'*32;BRANCH='b'*32;NODE='c'*32;USER='d'*32;ROLE='e'*32;GRANT='f'*32;SHA='1'*64
KEY='A'*43+'=';CENTER='B'*43+'=';FP='2'*64;FILESHA='3'*64
IDENTITY={'org':ORG,'branch':BRANCH,'node':NODE,'public_key':KEY,'proof':'A'*86+'=='}
SEED={'org':ORG,'branch':BRANCH,'recipient_node':NODE,'sha256':SHA,'counts':{'org_units':2,'users':1,'roles':1,'role_permissions':1,'role_grants':1},'expires_at':9999999999}
STATUS={'org':ORG,'branch':BRANCH,'node':NODE,'seed_sha256':SHA,'physical':{'server_uuid':'12345678-1234-1234-1234-123456789abc','database_name':'mrasim'},'node_public_key':KEY,'root_key_sha256':FP,'staff':[{'id':USER,'display_name':'QA Worker','grants':[{'grant_id':GRANT,'role_id':ROLE,'role_label':'QA Role'}]}],'binding':None}
REQUEST={'org':ORG,'branch':BRANCH,'node':NODE,'seed_sha256':SHA,'user':USER,'role_ids':[ROLE],'grant_ids':[GRANT],'username':'localqa','expires_at':9999999999,'v':1,'purpose':'MRASIM_BRANCH_LOCAL_CREDENTIAL_AUTHORIZATION','challenge':'4'*64,'issued_at':12345}
PREVIEW={k:v for k,v in REQUEST.items() if k not in ['v','purpose','challenge','issued_at']}
PREVIEW.update(state='AUTHORIZATION_READY',login_enabled=False,authorization_sha256=FILESHA)
CREDENTIAL={k:v for k,v in PREVIEW.items() if k!='username'}
CREDENTIAL.update(state='CREDENTIAL_STAGED',credential_id='5'*32,challenge_sha256='6'*64)
BINDING={'state':'STAGED','org':ORG,'partition':BRANCH,'node':NODE,'write_authority':False,'replication_enabled':False,'revision':1,'epoch':1,'server_uuid':STATUS['physical']['server_uuid'],'database_name':'mrasim','manifest_sha256':'7'*64,'binding_sha256':'8'*64}
GRANT_OUT={'state':'GRANT_STAGED','org':ORG,'partition':BRANCH,'node':NODE,'seed_sha256':SHA,'write_authority':False,'replication_enabled':False,'grant_sha256':'9'*64}
PAYLOADS={'status':{'runtimeReady':True,'configured':False,'branchPreparationEligible':False,'preparedBranchIdentity':IDENTITY,'branchSeedState':'IMPORTED','branchSeedResult':SEED,'addresses':['127.0.0.1']},'staged-branch-status':STATUS,'credential-prepare':{'request':REQUEST,'requestWire':'{"body":"signed-node-body","sig":"signature"}'},'credential-inspect':PREVIEW,'credential-stage':CREDENTIAL,'binding-stage':{'summary':BINDING,'bindingWire':'{"body":"binding","issuer_sig":"root","node_sig":"node"}'},'grant-stage':GRANT_OUT}
BRIDGE="""window.calls=[];window.chrome={webview:{addEventListener(n,h){window.reply=h},postMessage(m){calls.push(m);let data=m.command==='choose-stage-package'?{selectionToken:'token-'+m.payload.kind,fileName:m.payload.kind+'.json'}:window.payloads[m.command];setTimeout(()=>reply({data:{id:m.id,ok:true,data}}),10)}}};"""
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
        page.locator('#staged-root-key').fill(KEY,timeout=3000);page.locator('#staged-refresh').click()
        page.locator('#staged-store').wait_for()
        assert STATUS['physical']['server_uuid'] in page.locator('#staged-store').inner_text()
        page.locator('#staged-staff').select_option(USER)
        page.locator('[data-staged-grant]').check()
        page.locator('#staged-username').fill('localqa');page.locator('#credential-prepare').click()
        wire=page.locator('#credential-request');wire.wait_for()
        assert json.loads(wire.input_value())['body']=='signed-node-body'
        page.locator('#credential-choose').click();page.locator('#credential-filename').get_by_text('credential.json',exact=True).wait_for()
        page.locator('#credential-sha').fill(FILESHA);page.locator('#credential-inspect').click()
        page.locator('#credential-preview').wait_for()
        assert USER in page.locator('#credential-preview').inner_text()
        page.locator('#credential-password').fill('Synthetic-Password-123!')
        page.locator('#credential-confirm-password').fill('wrong')
        assert page.locator('#credential-password').get_attribute('type')=='password'
        page.locator('#credential-stage').click()
        assert not page.evaluate("calls.some(x=>x.command==='credential-stage')")
        page.locator('#credential-confirm-password').fill('Synthetic-Password-123!')
        page.locator('#credential-stage').click();page.locator('#credential-result').wait_for()
        assert 'Synthetic-Password-123!' not in page.locator('#wizard').inner_text()
        assert not page.locator('#credential-password').count() or page.locator('#credential-password').input_value()==''
        page.locator('#binding-choose').click();page.locator('#binding-filename').get_by_text('binding.json',exact=True).wait_for()
        page.locator('#binding-sha').fill(FILESHA);page.locator('#binding-confirm').check();page.locator('#binding-stage').click()
        page.locator('#binding-result').wait_for()
        page.locator('#grant-choose').click();page.locator('#grant-filename').get_by_text('grant.json',exact=True).wait_for()
        page.locator('#grant-sha').fill(FILESHA);page.locator('#grant-central-key').fill(CENTER);page.locator('#grant-central-fingerprint').fill(FP)
        page.locator('#grant-confirm').check();page.locator('#grant-stage').click();page.locator('#grant-result').wait_for()
        assert not page.evaluate("calls.some(x=>['open','provision','import-branch-seed'].includes(x.command))")
        for command,kind in [('credential-stage','credential'),('binding-stage','binding'),('grant-stage','grant')]:
            data=page.evaluate(f"calls.find(x=>x.command==='{command}').payload")
            assert data['selectionToken']=='token-'+kind and data['packageSha256']==FILESHA
            assert 'path' not in data and 'seedPath' not in data
        assert page.evaluate('localStorage.length')==0
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.close()
        print('PASS staged credential, signed binding, signed grant, no login',w,h)
    browser.close()
