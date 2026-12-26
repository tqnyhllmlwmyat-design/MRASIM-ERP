"""Actual central owner initial lease then explicit successor, guarded PHP/MySQL center."""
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
def post(page,payload,token):return page.request.post(base+'/api.php?r=branch-lease-renew',data=payload,headers={'X-CSRF-Token':token})
def issue(page,dialog,route):
    with page.expect_response(lambda r:'r='+route in r.url and r.request.method=='POST') as rs:dialog.locator('button[type=submit]').click()
    response=rs.value;assert response.status==200,(response.status,response.text());assert 'no-store' in response.all_headers().get('cache-control','')
    return response.json()['data']
def download(page,button,target,result):
    with page.expect_download() as dl:button.click()
    d=dl.value;d.save_as(str(target))
    assert d.suggested_filename.endswith('.mrasimlease')
    raw=target.read_bytes();assert raw==result['wire'].encode('utf-8') and hashlib.sha256(raw).hexdigest()==result['sha256']
with sync_playwright() as p:
    browser=p.chromium.launch()
    context=browser.new_context(viewport={'width':1366,'height':900},accept_downloads=True,permissions=['clipboard-read','clipboard-write'])
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));login(page,'leaseowner');sync(page)
    action=page.locator('[data-erp-do="gov-branch-lease-renew"]')
    check(action.count()==1 and action.is_visible(),'visible separate owner renewal action')
    page.locator('[data-erp-do="gov-branch-lease"]').click();dialog=page.locator('#dialog')
    dialog.locator('input[name=acceptance_receipt]').set_input_files(str(receipt))
    dialog.locator('[data-lease-preview]').get_by_text(fixture['node'],exact=True).wait_for()
    dialog.locator('input[name=confirm_lease]').check();initial=issue(page,dialog,'branch-lease-issue')
    dialog.locator('#lease-output-digest').wait_for()
    previous=Path(os.environ['QA_LEASE_PREVIOUS']);download(page,dialog.locator('[data-lease-download]'),previous,initial)
    check(initial['state']=='LEASE_ISSUED' and initial['expires_at']-initial['issued_at']==86400,'actual initial owner lease for renewal fixture')
    dialog.locator('.cancel-dialog').click()
    page.wait_for_timeout(1200) # backend requires strict monotonic issuance.
    action.click();dialog=page.locator('#dialog')
    dialog.locator('input[name=renewal_receipt]').set_input_files(str(receipt))
    dialog.locator('input[name=previous_lease_file]').set_input_files(str(previous))
    dialog.locator('[data-renewal-preview]').get_by_text(fixture['node'],exact=True).wait_for()
    sha=dialog.locator('input[name=previous_lease_sha256]')
    check(sha.input_value()==initial['sha256'],'previous raw file digest computed exactly')
    confirm=dialog.locator('input[name=confirm_renewal]')
    check(not confirm.is_checked(),'renewal requires separate unchecked confirmation')
    sha.fill('a'*64)
    check(dialog.locator('button[type=submit]').is_disabled(),'mismatched predecessor digest/file blocks submit')
    sha.fill(initial['sha256'])
    dialog.locator('button[type=submit]').wait_for(state='visible')
    check(dialog.get_by_text(fixture['receipt_sha256'],exact=True).count()>0,'original receipt digest preview')
    check('24' in dialog.inner_text() and 'لا يفعّل' in dialog.inner_text(),'renewal max24h and no remote activation explicit')
    confirm.check();page.screenshot(path=str(reports/'01-renew-confirm.png'),full_page=False)
    r=issue(page,dialog,'branch-lease-renew')
    dialog.locator('#renew-output-digest').wait_for()
    check(r['state']=='LEASE_RENEWED' and r['sequence']==2 and r['previous_lease_sha256']==initial['sha256'] and r['receipt_sha256']==fixture['receipt_sha256'] and r['remote_activated'] is False,'exact successor sequence and predecessor, no remote activation')
    check(r['issued_at']>initial['issued_at'] and r['expires_at']>initial['expires_at'] and r['expires_at']-r['issued_at']<=86400,'renewal strictly extends within max24h')
    check(dialog.locator('#renew-output-digest').input_value()==r['sha256'] and dialog.locator('#renew-predecessor-digest').input_value()==initial['sha256'],'separate exact new and predecessor SHA fields')
    check(dialog.locator('[data-renew-sequence]').inner_text().strip().endswith('2'),'sequence displayed')
    check(dialog.locator('[data-renew-expires]').is_visible(),'new exact expiry displayed')
    dialog.locator('[data-renew-copy="digest"]').click();check(page.evaluate('navigator.clipboard.readText()')==r['sha256'],'renewal SHA copy verified')
    out=Path(os.environ['QA_LEASE_OUTPUT']);download(page,dialog.locator('[data-renew-download]'),out,r)
    check(out.name and r['filename'].endswith('-2.mrasimlease'),'successor raw signed download exact scope/sequence filename')
    Path(os.environ['QA_LEASE_RESULT']).write_text(json.dumps({'sha256':r['sha256'],'previous_lease_sha256':initial['sha256'],'sequence':r['sequence'],'receipt_sha256':r['receipt_sha256'],'expires_at':r['expires_at']}))
    page.screenshot(path=str(reports/'02-renew-result.png'),full_page=False);dialog.locator('.cancel-dialog').click()
    payload={'org':fixture['org'],'receipt_wire':receipt.read_text(),'previous_lease_sha256':initial['sha256'],'confirm_renewal':True}
    retry=post(page,payload,csrf(page));check(retry.status==200 and retry.json()['data']==r,'direct predecessor retry returns exact immutable successor')
    check(page.request.get(base+'/api.php?r=branch-lease-renew').status==405,'GET renewal refused')
    check(post(page,payload,'incorrect').status==419,'renewal CSRF refused')
    check(post(page,{**payload,'confirm_renewal':False},csrf(page)).status==422,'missing renewal confirmation refused')
    check(post(page,{**payload,'previous_lease_sha256':'b'*64},csrf(page)).status!=200,'wrong predecessor rejected')
    viewer=browser.new_context();v=viewer.new_page();login(v,'leaseviewer');sync(v)
    check(v.locator('[data-erp-do="gov-branch-lease-renew"]').count()==0,'nonowner renewal UI absent')
    check(post(v,payload,csrf(v)).status==403,'nonowner renewal denied')
    check(not errors,'no Chromium script errors')
    browser.close()
