"""Real Chromium, actual local PHP/MySQL. UI operation is not replaced by HTTP QA."""
import hashlib,json,os,time
from pathlib import Path
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:43185'
fixture=json.loads(Path(os.environ['QA_SEED_FIXTURE']).read_text())
reg=fixture['registration'];out=Path(os.environ['QA_SEED_OUTPUT']);reports=Path('reports');reports.mkdir(exist_ok=True)
def check(value,label):
    assert value,label
    print('PASS',label,flush=True)
def login(page,username):
    page.goto(base+'/#/login?mode=staff')
    page.locator('form[data-p-form="login"] input[name=email]').fill(username)
    page.locator('form[data-p-form="login"] input[name=password]').fill(os.environ['QA_SEED_PASSWORD'])
    page.locator('form[data-p-form="login"] button[type=submit]').click()
    page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
def goto_sync(page):
    page.evaluate("location.hash='/sync'")
    page.locator('[data-governance-drafts]').wait_for(state='visible')
def csrf(page):
    return page.request.get(base+'/api.php?r=session').json()['data']['csrf']
def post(page,data,token):
    return page.request.post(base+'/api.php?r=branch-seed-export',data=data,headers={'X-CSRF-Token':token})
payload={'org':reg['org'],'branch':reg['branch'],'node':reg['node'],'confirm_fresh_only':True}
with sync_playwright() as p:
    browser=p.chromium.launch()
    owner=browser.new_context(viewport={'width':1366,'height':900},accept_downloads=True,permissions=['clipboard-read','clipboard-write'])
    page=owner.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    login(page,'seedowner');goto_sync(page)
    check(page.locator('[data-erp-do="gov-branch-node"]').is_visible(),'existing branch pairing visible')
    page.locator('[data-erp-do="gov-branch-node"]').click()
    page.locator('#branch-pair-unit').select_option(reg['branch'])
    page.locator('#dialog textarea[name=node_json]').fill(json.dumps(reg,separators=(',',':')))
    page.locator('#dialog button[type=submit]').click()
    page.locator('#dialog').wait_for(state='hidden',timeout=30000)
    page.locator('[data-branch-sync-status]').get_by_text(reg['node'],exact=True).wait_for(state='visible')
    check(page.locator('[data-branch-sync-status]').is_visible(),'actual proof registration staged via existing UI')
    button=page.locator('[data-erp-do="gov-branch-seed"]')
    check(button.count()==1 and button.is_visible(),'fresh seed export control visible to owner after pairing')
    button.click()
    dialog=page.locator('#dialog')
    dialog.locator('select[name=seed_node]').select_option(reg['node'])
    checkbox=dialog.locator('input[name=confirm_fresh_only]')
    check(not checkbox.is_checked(),'fresh-only confirmation is not preselected')
    check(dialog.get_by_text('لا يفعّل',exact=False).count()>0,'dialog explicitly indicates no activation')
    checkbox.check()
    page.screenshot(path=str(reports/'01-seed-confirm.png'),full_page=True)
    with page.expect_response(lambda r:'r=branch-seed-export' in r.url and r.request.method=='POST') as rs:
        dialog.locator('button[type=submit]').click()
    response=rs.value
    check(response.status==200,'actual separate POST endpoint returns success from owner UI')
    headers=response.all_headers();check('no-store' in headers.get('cache-control',''),'seed response not cacheable')
    result=response.json()['data']
    digest=dialog.locator('#branch-seed-digest');digest.wait_for(state='visible')
    check(digest.input_value()==result['sha256'],'visible seed digest matches response')
    check(dialog.locator('#branch-seed-fingerprint').input_value()==result['root_key_sha256'],'visible root fingerprint is separate from digest')
    check(dialog.locator('#branch-seed-root-key').input_value()==result['root_public_key'],'visible public root key available separately')
    dialog.locator('[data-seed-copy="digest"]').click()
    check(page.evaluate('navigator.clipboard.readText()')==result['sha256'],'digest copy control verified')
    dialog.locator('[data-seed-copy="fingerprint"]').click()
    check(page.evaluate('navigator.clipboard.readText()')==result['root_key_sha256'],'fingerprint copy control verified')
    page.screenshot(path=str(reports/'02-seed-result.png'),full_page=True)
    with page.expect_download() as dl:dialog.locator('[data-seed-download]').click()
    download=dl.value;download.save_as(str(out))
    check(download.suggested_filename.endswith('.mrasimseed'),'secure seed download extension')
    wire=out.read_bytes()
    check(wire==result['wire'].encode('utf-8') and hashlib.sha256(wire).hexdigest()==result['sha256'],'download exact raw signed wire and matching SHA256')
    check(result['write_authority'] is False and result['replication_enabled'] is False,'no authority or replication activation')
    check('recipient_secret' not in json.dumps(result) and fixture['recipient_secret'] not in json.dumps(result),'no node private secret in response')
    Path(os.environ['QA_SEED_RESULT']).write_text(json.dumps({'sha256':result['sha256'],'root_public_key':result['root_public_key']}))
    dialog.locator('.cancel-dialog').click()
    check(page.locator('[data-branch-sync-status]').get_by_text('المزامنة المستقلة بين الخوادم غير مفعّلة',exact=True).is_visible(),'status remains inactive after export')
    check(not errors,'no Chromium script errors')
    # Negative HTTP checks are security regression, not substitutes for UI acceptance.
    check(page.request.get(base+'/api.php?r=branch-seed-export').status==405,'GET rejected')
    check(post(page,payload,'wrong').status==419,'CSRF rejected')
    check(post(page,{**payload,'confirm_fresh_only':False},csrf(page)).status==422,'missing fresh-only confirmation rejected')
    check(post(page,{**payload,'branch':fixture['sibling']},csrf(page)).status in (403,404,409),'mismatched staged branch rejected')
    guest=browser.new_context();g=guest.new_page();check(post(g,payload,csrf(g)).status==401,'guest export forbidden')
    staff=browser.new_context();s=staff.new_page();login(s,'seedstaff')
    check(post(s,payload,csrf(s)).status==403,'nonowner export forbidden despite settings grant')
    # Branch-scoped user must not discover central export in sync route.
    goto_sync(s);check(s.locator('[data-erp-do="gov-branch-seed"]').count()==0,'nonowner export UI absent')
    browser.close()
