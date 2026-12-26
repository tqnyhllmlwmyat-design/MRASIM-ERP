"""Actual owner pairing and topology candidate download on Chromium + PHP/MySQL."""
import hashlib,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:43185'
fixture=json.loads(Path(os.environ['QA_SEED_FIXTURE']).read_text())
regs=[x['registration'] for x in fixture['registrations']]
reports=Path('reports');reports.mkdir(exist_ok=True)
def check(v,label):
    assert v,label
    print('PASS',label,flush=True)
def login(page,user):
    page.goto(base+'/#/login?mode=staff')
    page.locator('form[data-p-form="login"] input[name=email]').fill(user)
    page.locator('form[data-p-form="login"] input[name=password]').fill(os.environ['QA_SEED_PASSWORD'])
    page.locator('form[data-p-form="login"] button[type=submit]').click()
    page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
def goto_sync(page):
    page.evaluate("location.hash='/sync'")
    page.locator('[data-governance-drafts]').wait_for(state='visible')
def csrf(page):
    return page.request.get(base+'/api.php?r=session').json()['data']['csrf']
def post(page,v,token):
    return page.request.post(base+'/api.php?r=branch-topology-prepare',data=v,headers={'X-CSRF-Token':token})
payload={'org':fixture['org'],'endpoint':'https://center.example.test:43790/branch-sync.php','confirm_pending_only':True}
with sync_playwright() as p:
    browser=p.chromium.launch()
    owner=browser.new_context(viewport={'width':1366,'height':900},accept_downloads=True,permissions=['clipboard-read','clipboard-write'])
    page=owner.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    login(page,'seedowner');goto_sync(page)
    for reg in regs:
        page.locator('[data-erp-do="gov-branch-node"]').click()
        page.locator('#branch-pair-unit').select_option(reg['branch'])
        page.locator('#dialog textarea[name=node_json]').fill(json.dumps(reg,separators=(',',':')))
        page.locator('#dialog button[type=submit]').click()
        page.locator('#dialog').wait_for(state='hidden',timeout=30000)
        page.locator('[data-branch-sync-status]').get_by_text(reg['node'],exact=True).wait_for()
    check(page.locator('[data-erp-do="gov-branch-seed"]').is_visible(),'existing seed export control preserved')
    control=page.locator('[data-erp-do="gov-central-topology"]')
    check(control.count()==1 and control.is_visible(),'central topology preparation control visible to owner')
    control.click();dialog=page.locator('#dialog')
    dialog.locator('input[name=endpoint]').fill(payload['endpoint'])
    confirm=dialog.locator('input[name=confirm_pending_only]')
    check(not confirm.is_checked(),'pending-only confirmation unchecked')
    confirm.check()
    page.screenshot(path=str(reports/'01-topology-confirm.png'),full_page=False)
    with page.expect_response(lambda r:'r=branch-topology-prepare' in r.url and r.request.method=='POST') as rs:
        dialog.locator('button[type=submit]').click()
    response=rs.value;check(response.status==200,'actual separate authenticated POST succeeds')
    check('no-store' in response.all_headers().get('cache-control',''),'topology response not cacheable')
    result=response.json()['data']
    dialog.locator('#topology-manifest-digest').wait_for(state='visible')
    check(result['state']=='PREPARED_NOT_ACTIVATED' and not result['write_authority'] and not result['replication_enabled'],'response explicitly pending only')
    check(dialog.locator('#topology-manifest-digest').input_value()==result['manifest_sha256'],'visible manifest digest exact')
    check(dialog.locator('#topology-root-fingerprint').input_value()==result['root_key_sha256'],'visible root key fingerprint exact')
    check(dialog.locator('#topology-center-fingerprint').input_value()==result['central_key_sha256'],'visible central key fingerprint exact')
    dialog.locator('[data-topology-copy="root-fingerprint"]').click()
    check(page.evaluate('navigator.clipboard.readText()')==result['root_key_sha256'],'copy root fingerprint verified')
    check(not any(key in result for key in ('node_secret','binding_wire','proof_wire')),'no private binding or declaration in response')
    outputs=[]
    for reg in regs:
        with page.expect_download() as dl:dialog.locator('[data-topology-download="'+reg['node']+'"]').click()
        d=dl.value;target=Path(os.environ['QA_TOPOLOGY_OUTPUT'])/(reg['node']+'.mrasimtopology');d.save_as(str(target));outputs.append(str(target))
        check(d.suggested_filename.endswith('.mrasimtopology'),'per-branch topology download extension')
        parsed=json.loads(target.read_text())
        expected={'v','purpose','org','branch','node','central_node','root_public_key','root_key_sha256','central_public_key','central_key_sha256','manifest_wire','manifest_sha256','peer','candidate_sha256','state','write_authority','replication_enabled'}
        check(set(parsed)==expected and parsed['branch']==reg['branch'] and parsed['node']==reg['node'] and parsed['manifest_wire']==result['manifest_wire'] and parsed['peer']=={k:v for k,v in next(x for x in result['peers'] if x['node']==reg['node']).items() if k in ('wire','ca','leaf')},'download exact signed public branch-only profile and manifest')
        check(hashlib.sha256(parsed['manifest_wire'].encode()).hexdigest()==parsed['manifest_sha256'] and not parsed['write_authority'] and not parsed['replication_enabled'],'download digest matches and authority inactive')
    page.screenshot(path=str(reports/'02-topology-result.png'),full_page=False)
    page.set_viewport_size({'width':430,'height':932})
    page.screenshot(path=str(reports/'03-topology-mobile.png'),full_page=False)
    check(dialog.is_visible() and dialog.bounding_box()['width']<=430,'candidate dialog fits mobile viewport')
    dialog.locator('.cancel-dialog').click()
    check(page.locator('[data-branch-sync-status]').get_by_text('المزامنة المستقلة بين الخوادم غير مفعّلة',exact=True).is_visible(),'status stays inactive')
    check(not errors,'no Chromium script errors')
    check(page.request.get(base+'/api.php?r=branch-topology-prepare').status==405,'GET rejected')
    check(post(page,payload,'wrong').status==419,'wrong CSRF rejected')
    check(post(page,{**payload,'confirm_pending_only':False},csrf(page)).status==422,'missing staged-only confirmation rejected')
    staff=browser.new_context();s=staff.new_page();login(s,'seedstaff')
    check(post(s,payload,csrf(s)).status==403,'branch staff denied')
    goto_sync(s);check(s.locator('[data-erp-do="gov-central-topology"]').count()==0,'nonowner topology UI absent')
    browser.close()
