"""Actual central Chromium flow: owner signs node file, not a password."""
import base64,hashlib,json,os,subprocess,time
from pathlib import Path
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:43185'
fixture=json.loads(Path(os.environ['QA_SEED_FIXTURE']).read_text())
reg=fixture['registration'];reports=Path('reports');reports.mkdir(exist_ok=True)
def checked(ok,label):
    assert ok,label
    print('PASS',label,flush=True)
def login(page,username):
    page.goto(base+'/#/login?mode=staff')
    page.locator('form[data-p-form="login"] input[name=email]').fill(username)
    page.locator('form[data-p-form="login"] input[name=password]').fill(os.environ['QA_SEED_PASSWORD'])
    page.locator('form[data-p-form="login"] button[type=submit]').click()
    page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
def sync_page(page):
    page.evaluate("location.hash='/sync'")
    page.locator('[data-governance-drafts]').wait_for(state='visible')
def csrf(page):
    response=page.request.get(base+'/api.php?r=session')
    assert response.status==200, f"Session endpoint failed: {response.status} {response.json().get('error','')}"
    return response.json()['data']['csrf']
def post(page,payload,token):return page.request.post(base+'/api.php?r=branch-credential-authorize',data=payload,headers={'X-CSRF-Token':token})
with sync_playwright() as p:
    browser=p.chromium.launch()
    owner=browser.new_context(viewport={'width':1366,'height':900},accept_downloads=True,permissions=['clipboard-read','clipboard-write'])
    page=owner.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    login(page,'seedowner');sync_page(page)
    # Existing real node-registration and seed-export screens prepare an independent local challenge.
    page.locator('[data-erp-do="gov-branch-node"]').click()
    dialog=page.locator('#dialog')
    dialog.locator('#branch-pair-unit').select_option(reg['branch'])
    dialog.locator('textarea[name=node_json]').fill(json.dumps(reg,separators=(',',':')))
    dialog.locator('button[type=submit]').click();dialog.wait_for(state='hidden',timeout=30000)
    page.locator('[data-branch-sync-status]').get_by_text(reg['node'],exact=True).wait_for(state='visible')
    page.locator('[data-erp-do="gov-branch-seed"]').click()
    dialog.locator('select[name=seed_node]').select_option(reg['node'])
    dialog.locator('input[name=confirm_fresh_only]').check()
    with page.expect_response(lambda r:'r=branch-seed-export' in r.url and r.request.method=='POST') as seed:
        dialog.locator('button[type=submit]').click()
    result=seed.value.json()['data']
    dialog.locator('#branch-seed-digest').wait_for(state='visible')
    with page.expect_download() as dl:dialog.locator('[data-seed-download]').click()
    dl.value.save_as(os.environ['QA_SEED_OUTPUT'])
    Path(os.environ['QA_SEED_RESULT']).write_text(json.dumps({'sha256':result['sha256'],'root_public_key':result['root_public_key']}))
    dialog.locator('.cancel-dialog').click()
    subprocess.run(['php','qa/make-branch-credential-ui-challenge.php'],check=True)
    expected=json.loads(Path(os.environ['QA_CREDENTIAL_EXPECTED']).read_text())
    challenge=Path(os.environ['QA_CREDENTIAL_CHALLENGE']).read_bytes()
    body=expected['body'];payload={'org':reg['org'],'challenge_wire':challenge.decode(),'confirm_local_credential':True}
    action=page.locator('[data-erp-do="gov-branch-credential"]')
    checked(action.count()==1 and action.is_visible(),'owner credential authorization control visible')
    action.click()
    checked(dialog.locator('input[type=password]').count()==0,'no central password entry')
    checked(dialog.locator('button[type=submit]').is_disabled(),'authorization disabled before challenge review')
    checked(not dialog.locator('input[name=confirm_local_credential]').is_checked(),'explicit owner confirmation not preselected')
    dialog.locator('select[name=credential_node]').select_option(reg['node'])
    malformed=Path(os.environ['QA_CREDENTIAL_CHALLENGE']).with_name('malformed.mrasimchallenge')
    malformed.write_text('{"wrong":"shape"}')
    dialog.locator('input[type=file]').set_input_files(str(malformed))
    dialog.locator('[data-credential-preview-error]').wait_for(state='visible')
    checked(dialog.locator('button[type=submit]').is_disabled(),'malformed file blocked before request')
    dialog.locator('input[type=file]').set_input_files(os.environ['QA_CREDENTIAL_CHALLENGE'])
    dialog.locator('[data-credential-preview]').get_by_text('local-staff-ui',exact=True).wait_for(state='visible')
    checked(dialog.locator('[data-credential-preview]').get_by_text(body['user'],exact=True).count()==1,'exact selected staff preview visible')
    for item in body['role_ids']+body['grant_ids']:
        checked(dialog.locator('[data-credential-preview]').get_by_text(item,exact=True).count()==1,'exact role/grant preview identifier')
    checked(dialog.locator('[data-credential-preview]').get_by_text(expected['sha256'],exact=True).count()==1,'local challenge SHA256 confirmed visually')
    checked(dialog.locator('button[type=submit]').is_disabled(),'explicit confirmation still required after valid challenge load')
    dialog.locator('input[name=confirm_local_credential]').check()
    checked(dialog.locator('button[type=submit]').is_enabled(),'owner reviewed and confirmed request')
    page.screenshot(path=str(reports/'01-credential-review.png'),full_page=True)
    with page.expect_response(lambda r:'r=branch-credential-authorize' in r.url and r.request.method=='POST') as ans:
        dialog.locator('button[type=submit]').click()
    response=ans.value;checked(response.status==200,'real owner CSRF POST signs staged challenge')
    checked('no-store' in response.all_headers().get('cache-control',''),'authorization response noncacheable')
    ans_data=response.json()['data']
    digest=dialog.locator('#branch-credential-digest');digest.wait_for(state='visible')
    checked(digest.input_value()==ans_data['sha256'],'authorization fingerprint visible')
    checked(ans_data['login_enabled'] is False and ans_data['state']=='CREDENTIAL_AUTHORIZED','authorization does not activate login')
    checked(base64.b64decode(json.loads(ans_data['wire'])['body'])==base64.b64decode(json.loads(challenge)['body']),'owner signed exact node challenge body')
    dialog.locator('[data-credential-copy]').click()
    checked(page.evaluate('navigator.clipboard.readText()')==ans_data['sha256'],'copy authorization fingerprint verified')
    page.screenshot(path=str(reports/'02-credential-authorized.png'),full_page=True)
    with page.expect_download() as dl:dialog.locator('[data-credential-download]').click()
    down=dl.value;down.save_as(os.environ['QA_CREDENTIAL_OUTPUT'])
    raw=Path(os.environ['QA_CREDENTIAL_OUTPUT']).read_bytes()
    checked(down.suggested_filename.endswith('.mrasimcred') and raw==ans_data['wire'].encode() and hashlib.sha256(raw).hexdigest()==ans_data['sha256'],'download exact raw signed credential authorization and fingerprint')
    dialog.locator('.cancel-dialog').click()
    checked(page.locator('[data-branch-sync-status]').get_by_text('المزامنة المستقلة بين الخوادم غير مفعّلة',exact=True).is_visible(),'server remains inactive')
    checked(not errors,'no unhandled Chromium script errors')
    # Central ordinary routes must remain available after this non-activating action.
    owner_csrf=csrf(page)
    checked(page.request.get(base+'/api.php?r=state').status==200,'central ordinary session and state remain available after signing')
    replay=post(page,payload,owner_csrf)
    checked(replay.status==200 and replay.json()['data']==ans_data,'same owner UI request retry identical after signing')
    # HTTP negative checks only, not substitutes for the visible owner workflow.
    checked(page.request.get(base+'/api.php?r=branch-credential-authorize').status==405,'GET rejected')
    checked(post(page,payload,'wrong').status==419,'CSRF refused')
    checked(post(page,{**payload,'password':'central-password-must-not-exist'},owner_csrf).status==422,'central password fields refused')
    checked(post(page,{**payload,'confirm_local_credential':False},owner_csrf).status==422,'missing owner confirmation refused')
    guest=browser.new_context();g=guest.new_page()
    checked(post(g,payload,csrf(g)).status==401,'guest unauthorized')
    staff=browser.new_context();s=staff.new_page();login(s,'seedstaff');sync_page(s)
    checked(post(s,payload,csrf(s)).status==403,'branch-scoped staff authorization forbidden')
    checked(s.locator('[data-erp-do="gov-branch-credential"]').count()==0,'nonowner credential authorization UI absent')
    subprocess.run(['php','qa/verify-branch-credential-ui-authorization.php'],check=True)
    browser.close()
