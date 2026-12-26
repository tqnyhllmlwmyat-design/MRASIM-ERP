"""Actual owner UI lease issue on guarded PHP/MySQL center, independent staged receipt fixture."""
import hashlib,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:43185';fixture=json.loads(Path(os.environ['QA_LEASE_FIXTURE']).read_text());receipt=Path(os.environ['QA_LEASE_RECEIPT']);reports=Path('reports');reports.mkdir(exist_ok=True)
def check(v,label):
    assert v,label
    print('PASS',label,flush=True)
def login(page,user):
    page.goto(base+'/#/login?mode=staff');page.locator('form[data-p-form="login"] input[name=email]').fill(user)
    page.locator('form[data-p-form="login"] input[name=password]').fill(os.environ['QA_SEED_PASSWORD'])
    page.locator('form[data-p-form="login"] button[type=submit]').click();page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
def sync(page):
    page.evaluate("location.hash='/sync'");page.locator('[data-governance-drafts]').wait_for(state='visible')
def csrf(page):return page.request.get(base+'/api.php?r=session').json()['data']['csrf']
def post(page,payload,token):return page.request.post(base+'/api.php?r=branch-lease-issue',data=payload,headers={'X-CSRF-Token':token})
with sync_playwright() as p:
    browser=p.chromium.launch();context=browser.new_context(viewport={'width':1366,'height':900},accept_downloads=True,permissions=['clipboard-read','clipboard-write'])
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)));login(page,'leaseowner');sync(page)
    action=page.locator('[data-erp-do="gov-branch-lease"]')
    check(action.count()==1 and action.is_visible(),'owner lease action visible after center fence')
    action.click();dialog=page.locator('#dialog')
    dialog.locator('input[name=acceptance_receipt]').set_input_files(str(receipt))
    dialog.locator('[data-lease-preview]').get_by_text(fixture['node'],exact=True).wait_for()
    confirm=dialog.locator('input[name=confirm_lease]')
    check(not confirm.is_checked(),'lease requires explicit unchecked confirmation')
    check('24' in dialog.inner_text() and 'لا يفعّل' in dialog.inner_text(),'offline duration and no remote activation explicit')
    check(dialog.locator('[data-lease-preview]').get_by_text(fixture['receipt_sha256'],exact=True).count()==1,'receipt file digest preview exact')
    confirm.check();page.screenshot(path=str(reports/'01-lease-confirm.png'),full_page=False)
    with page.expect_response(lambda r:'r=branch-lease-issue' in r.url and r.request.method=='POST') as rs:dialog.locator('button[type=submit]').click()
    response=rs.value;check(response.status==200,'actual guarded center lease POST succeeds')
    check('no-store' in response.all_headers().get('cache-control',''),'lease response not cacheable')
    r=response.json()['data'];dialog.locator('#lease-output-digest').wait_for()
    check(r['state']=='LEASE_ISSUED' and r['remote_activated'] is False and r['receipt_sha256']==fixture['receipt_sha256'],'exact receipt lease issued, not remote activated')
    check(dialog.locator('#lease-output-digest').input_value()==r['sha256'],'visible lease file SHA256 exact')
    check(r['expires_at']>r['issued_at'] and r['expires_at']-r['issued_at']<=7200,'offline lease capped by current grant earlier than max 24h')
    check(dialog.locator('[data-lease-expires]').is_visible(),'actual expiry displayed')
    dialog.locator('[data-lease-copy="digest"]').click();check(page.evaluate('navigator.clipboard.readText()')==r['sha256'],'lease file digest copy verified')
    with page.expect_download() as dl:dialog.locator('[data-lease-download]').click()
    d=dl.value;out=Path(os.environ['QA_LEASE_OUTPUT']);d.save_as(str(out))
    check(d.suggested_filename.endswith('.mrasimlease'),'raw lease download extension')
    wire=out.read_bytes();check(wire==r['wire'].encode('utf-8') and hashlib.sha256(wire).hexdigest()==r['sha256'],'exact signed lease bytes and independent SHA')
    Path(os.environ['QA_LEASE_RESULT']).write_text(json.dumps({'sha256':r['sha256'],'expires_at':r['expires_at'],'receipt_sha256':r['receipt_sha256']}))
    page.screenshot(path=str(reports/'02-lease-result.png'),full_page=False)
    dialog.locator('.cancel-dialog').click()
    payload={'org':fixture['org'],'receipt_wire':receipt.read_text(),'confirm_lease':True}
    check(page.request.get(base+'/api.php?r=branch-lease-issue').status==405,'GET refused')
    check(post(page,payload,'invalid').status==419,'CSRF refused')
    check(post(page,{**payload,'confirm_lease':False},csrf(page)).status==422,'missing lease confirmation refused')
    viewer=browser.new_context();v=viewer.new_page();login(v,'leaseviewer');sync(v)
    check(v.locator('[data-erp-do="gov-branch-lease"]').count()==0,'nonowner lease UI absent')
    check(post(v,payload,csrf(v)).status==403,'nonowner lease request denied')
    check(not errors,'no Chromium script errors')
    browser.close()
