"""Visible wizard flow against simulated native bridge, not installer acceptance."""
from pathlib import Path
from urllib.parse import urlparse
import json,mimetypes,os,shutil
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'src/public'
ORG='a'*32
BRANCH='b'*32
PUBLIC={'org':ORG,'branch':BRANCH,'node':'c'*32,'public_key':'A'*43+'=','proof':'A'*86+'=='}
BRIDGE="""window.calls=[];window.chrome={webview:{addEventListener(n,h){window.reply=h},postMessage(m){calls.push(m);let data=m.command==='status'?window.statusData:{...window.publicIdentity};setTimeout(()=>reply({data:{id:m.id,ok:true,data}}),10)}}};"""
def serve(route):
    if urlparse(route.request.url).path=='/':
        route.fulfill(content_type='text/html',body='<html><body><dialog id=dialog></dialog><div id=toast hidden></div></body></html>');return
    f=ROOT/urlparse(route.request.url).path.lstrip('/')
    route.fulfill(path=str(f),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream') if f.is_file() else route.fulfill(status=404,body='Not found')
def page_for(browser,w,h,eligible=True,prepared=None):
    page=browser.new_page(viewport={'width':w,'height':h})
    status={'runtimeReady':True,'configured':False,'branchPreparationEligible':eligible,'preparedBranchIdentity':prepared,'addresses':['127.0.0.1']}
    page.add_init_script('window.statusData='+json.dumps(status)+';window.publicIdentity='+json.dumps(PUBLIC)+';'+BRIDGE)
    page.route('**/*',serve)
    page.goto('http://127.0.0.1:43184/setup/index.html')
    page.locator('#install-next').click()
    page.locator('#setup-app').wait_for(state='visible')
    return page
with sync_playwright() as p:
    opts={'channel':'msedge'} if os.name=='nt' else {}
    browser=p.chromium.launch(**opts,args=['--no-sandbox'])
    for w,h in [(1440,1000),(1024,697),(430,932)]:
        page=page_for(browser,w,h)
        submit=page.locator('button[form=wizard]')
        page.locator('input[name=kind][value=INDEPENDENT_BRANCH]').check(timeout=3000)
        assert not page.locator('input[name=mode]').count()
        submit.click()
        page.locator('input[name=orgId]').fill('invalid')
        page.locator('input[name=branchId]').fill(BRANCH)
        submit.click()
        assert page.locator('#error').is_visible()
        assert not page.evaluate("calls.some(x=>x.command==='prepare-branch')")
        page.locator('input[name=orgId]').fill(ORG)
        submit.click()
        assert page.locator('#wizard').get_attribute('data-step')=='3'
        submit.click()
        assert page.locator('#wizard').get_attribute('data-step')=='4'
        submit.click()
        result=page.locator('#branch-public-identity')
        result.wait_for()
        assert json.loads(result.input_value())==PUBLIC
        assert result.get_attribute('readonly') is not None
        assert page.evaluate("calls.filter(x=>x.command==='prepare-branch').map(x=>x.payload)")==[{'orgId':ORG,'branchId':BRANCH}]
        assert not page.evaluate("calls.some(x=>['open','provision'].includes(x.command))")
        assert not submit.is_visible()
        assert page.evaluate('localStorage.length')==0
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.close()
        print('PASS identity staged, no provision or open, viewport',w,h)
    page=page_for(browser,1024,697,False)
    assert not page.locator('input[name=kind][value=INDEPENDENT_BRANCH]').count()
    page.close()
    page=page_for(browser,1024,697,False,PUBLIC)
    assert json.loads(page.locator('#branch-public-identity').input_value())==PUBLIC
    assert len(page.evaluate('calls'))==1
    page.close()
    print('PASS unavailable on nonfresh host; public identity available on restart')
    page=browser.new_page()
    page.route('**/*',serve)
    page.goto('http://127.0.0.1:43184/')
    other='d'*32
    page.evaluate("""async({org,branch,other})=>{
        const {state}=await import('/js/shared.js');state.session={org:{id:org},permissions:['*'],csrf:'QA'};
        state.data={branches:[{id:branch,unit_kind:'BRANCH',state:'ACTIVE',display_name:'A'},{id:other,unit_kind:'BRANCH',state:'ACTIVE',display_name:'B'}]};
        const {screenActions}=await import('/js/admin-screens.js');
        window.branchAction=screenActions['gov-branch-node'];
        await window.branchAction();
    }""",{'org':ORG,'branch':BRANCH,'other':other})
    assert page.locator('#branch-pair-org').input_value()==ORG
    assert page.locator('#branch-pair-id').input_value()==BRANCH
    assert page.locator('#branch-pair-id').get_attribute('readonly') is not None
    page.locator('#branch-pair-unit').select_option(other)
    assert page.locator('#branch-pair-id').input_value()==other
    page.locator('[name=node_json]').fill(json.dumps(PUBLIC))
    page.locator('#dialog [type=submit]').click()
    assert page.locator('.form-error').is_visible()
    requests=[]
    def api(route):
        endpoint=urlparse(route.request.url).query
        if 'r=action' in endpoint:
            requests.append(route.request.post_data_json)
            response={'state':'STAGED','write_authority':False,'replication_enabled':False}
        elif 'r=session' in endpoint:
            response={'org':{'id':ORG},'permissions':['*'],'csrf':'QA','units':[]}
        else:response={}
        route.fulfill(content_type='application/json',body=json.dumps({'ok':True,'data':response}))
    page.route('**/api.php?*',api)
    page.locator('#branch-pair-unit').select_option(BRANCH)
    page.locator('textarea[name=node_json]').fill(json.dumps(PUBLIC,indent=2))
    page.locator('#dialog [type=submit]').click()
    page.locator('#dialog').wait_for(state='hidden')
    assert len(requests)==1 and requests[0]['action']=='settings.branchNode'
    assert requests[0]['data']=={k:PUBLIC[k] for k in ['branch','node','public_key','proof']}
    assert page.evaluate("""async()=>{const {state}=await import('/js/shared.js');state.session.permissions=['settings'];try{await branchAction();return false}catch{return true}}""")
    assert not page.locator('#dialog').is_visible()
    print('PASS central owner pairing IDs, wrong-branch rejection, public-only registration submission; non-owner rejected')
    browser.close()
