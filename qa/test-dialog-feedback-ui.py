"""Actual owner UI control sequence on center PHP/MySQL, local cryptographic fixture
for physical binding/grant proof; native local UI separately verified."""
import hashlib,json,os,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:43185'
fixture=json.loads(Path(os.environ['QA_SEED_FIXTURE']).read_text())
regs=[x['registration'] for x in fixture['registrations']]
files=Path(os.environ['QA_CENTER_FILES']);reports=Path('reports');reports.mkdir(exist_ok=True)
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
def post(page,route,payload,token):
    return page.request.post(base+'/api.php?r='+route,data=payload,headers={'X-CSRF-Token':token})
def csrf(page):
    return page.request.get(base+'/api.php?r=session').json()['data']['csrf']
def local(command,i=0):
    subprocess.run(['php','qa/central-fence-local-fixture.php',command,str(i)],check=True,timeout=60)
def result_response(page,dialog,route):
    with page.expect_response(lambda r:'r='+route in r.url and r.request.method=='POST') as rs:
        dialog.locator('button[type=submit]').click()
    response=rs.value
    assert response.status==200,(route,response.status,response.text())
    assert 'no-store' in response.all_headers().get('cache-control','')
    return response.json()['data']
def download(page,control,target,result,extension):
    with page.expect_download() as dl:control.click()
    d=dl.value;d.save_as(str(target))
    assert d.suggested_filename.endswith(extension)
    wire=target.read_bytes()
    assert wire==result['wire'].encode('utf-8') and hashlib.sha256(wire).hexdigest()==result['sha256']
with sync_playwright() as p:
    browser=p.chromium.launch()
    context=browser.new_context(viewport={'width':1366,'height':900},accept_downloads=True,permissions=['clipboard-read','clipboard-write'])
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));login(page,'seedowner');goto_sync(page)
    for reg in regs:
        page.locator('[data-erp-do="gov-branch-node"]').click();dialog=page.locator('#dialog')
        dialog.locator('#branch-pair-unit').select_option(reg['branch'])
        dialog.locator('textarea[name=node_json]').fill(json.dumps(reg,separators=(',',':')))
        dialog.locator('button[type=submit]').click();dialog.wait_for(state='hidden',timeout=30000)
        page.locator('[data-branch-sync-status]').get_by_text(reg['node'],exact=True).wait_for()
    check(page.locator('[data-erp-do="gov-branch-binding"]').count()==1 and page.locator('[data-erp-do="gov-branch-binding"]').is_visible(),'owner physical binding issuance visible')
    # Real UI exports exact seeds; independent local fixture imports each.
    for i,reg in enumerate(regs):
        page.locator('[data-erp-do="gov-branch-seed"]').click();dialog=page.locator('#dialog')
        dialog.locator('select[name=seed_node]').select_option(reg['node']);dialog.locator('input[name=confirm_fresh_only]').check()
        result=result_response(page,dialog,'branch-seed-export')
        dialog.locator('#branch-seed-digest').wait_for()
        download(page,dialog.locator('[data-seed-download]'),files/f'seed-{i}.mrasimseed',result,'.mrasimseed')
        (files/f'seed-{i}.json').write_text(json.dumps({'root_public_key':result['root_public_key']}))
        dialog.locator('.cancel-dialog').click();local('request',i)
    page.locator('[data-erp-do="gov-central-topology"]').click();dialog=page.locator('#dialog')
    dialog.locator('input[name=endpoint]').fill('https://center.example.test:43790/branch-sync.php');dialog.locator('input[name=confirm_pending_only]').check()
    topo=result_response(page,dialog,'branch-topology-prepare')
    candidate=dialog.locator('#topology-candidate-digest');candidate.wait_for()
    check(candidate.input_value()==topo['candidate_sha256'],'visible candidate digest matches exact server candidate')
    for reg in regs:
        with page.expect_download() as dl:dialog.locator('[data-topology-download="'+reg['node']+'"]').click()
        topology_path=files/(reg['node']+'.mrasimtopology')
        dl.value.save_as(str(topology_path))
        exact_file_digest=hashlib.sha256(topology_path.read_bytes()).hexdigest()
        check(dialog.locator('#topology-file-'+reg['node']).input_value()==exact_file_digest,'visible public topology file byte digest exact and distinct from candidate digest')
        check(exact_file_digest!=topo['candidate_sha256'],'public bundle digest differs from private candidate pin')
        dialog.locator('[data-topology-copy="file-'+reg['node']+'"]').click()
        check(page.evaluate('navigator.clipboard.readText()')==exact_file_digest,'public topology file digest copy verified')

    dialog.locator('.cancel-dialog').click()
    # Negative security / early grant before center fence.
    staff=browser.new_context();s=staff.new_page();login(s,'seedstaff');goto_sync(s)
    req=(files/'request-0.mrasimbindrequest').read_text()
    bindingPayload={'org':fixture['org'],'request_wire':req,'confirm_binding':True}
    check(post(s,'branch-binding-issue',bindingPayload,csrf(s)).status==403,'nonowner binding denied')
    check(post(page,'branch-binding-issue',bindingPayload,'invalid').status==419,'binding CSRF denied')
    check(post(page,'branch-grant-issue',{'org':fixture['org'],'node':regs[0]['node'],'confirm_grant':True},csrf(page)).status in (403,409,503),'early grant denied before fence')
    check(s.locator('[data-erp-do="gov-branch-binding"]').count()==0,'nonowner binding UI absent')
    staff.close()
    for i,reg in enumerate(regs):
        page.locator('[data-erp-do="gov-branch-binding"]').click();dialog=page.locator('#dialog')
        dialog.locator('input[name=binding_request]').set_input_files(str(files/f'request-{i}.mrasimbindrequest'))
        dialog.locator('[data-binding-preview]').get_by_text(reg['node'],exact=True).wait_for()
        confirm=dialog.locator('input[name=confirm_binding]')
        check(not confirm.is_checked(),'binding confirmation unchecked after file preview')
        confirm.check()
        page.screenshot(path=str(reports/f'01-binding-preview-{i}.png'),full_page=False)
        result=result_response(page,dialog,'branch-binding-issue')
        dialog.locator('#binding-output-digest').wait_for()
        dialog.locator('[data-center-copy="digest"]').click()
        check(page.evaluate('navigator.clipboard.readText()')==result['sha256'],'binding digest copy verified')
        download(page,dialog.locator('[data-binding-download]'),files/f'binding-{i}.mrasimbinding',result,'.mrasimbinding')
        check(result['node']==reg['node'] and result['state']=='BINDING_ISSUED_NOT_ACTIVE','exact owner-issued staged binding downloaded')
        dialog.locator('.cancel-dialog').click();local('proof',i)
    page.locator('[data-erp-do="gov-center-fence"]').click();dialog=page.locator('#dialog')
    dialog.locator('input[name=candidate_sha256]').fill(topo['candidate_sha256'])
    dialog.locator('input[name=binding_proofs]').set_input_files(str(files/'proof-0.mrasimbindproof'))
    dialog.locator('[data-fence-preview]').get_by_text(regs[0]['node'],exact=True).wait_for()
    check(dialog.locator('button[type=submit]').is_disabled(),'incomplete all-branch proof set blocks UI confirmation')
    dialog.locator('input[name=binding_proofs]').set_input_files([str(files/'proof-0.mrasimbindproof'),str(files/'proof-1.mrasimbindproof')])
    dialog.locator('[data-fence-preview]').get_by_text(regs[1]['node'],exact=True).wait_for()
    confirm=dialog.locator('input[name=confirm_center_fence]')
    check(not confirm.is_checked(),'irreversible center confirmation explicit and unchecked')
    check('لن يتمكن' in dialog.inner_text() and 'غير مفعّلة' in dialog.inner_text(),'owner informed central branch-owned edits will be refused and branches remain inactive')
    confirm.check();page.screenshot(path=str(reports/'02-fence-confirm.png'),full_page=False)
    active=result_response(page,dialog,'branch-center-activate')
    dialog.locator('[data-center-fence-result]').wait_for()
    check(active['state']=='CENTRAL_FENCED' and active['branch_count']==len(regs) and active['remote_branches_activated'] is False,'exact all-branch fence committed, remote branches not activated')
    local('verify-center')
    page.screenshot(path=str(reports/'03-fence-result.png'),full_page=False)
    dialog.locator('[data-center-grant-next]').click()
    for i,reg in enumerate(regs):
        dialog=page.locator('#dialog');dialog.locator('select[name=grant_node]').wait_for()
        dialog.locator('select[name=grant_node]').select_option(reg['node'])
        confirm=dialog.locator('input[name=confirm_grant]');check(not confirm.is_checked(),'grant requires separate explicit confirmation')
        confirm.check()
        grant=result_response(page,dialog,'branch-grant-issue')
        dialog.locator('#grant-output-digest').wait_for()
        check(dialog.locator('#grant-center-key').input_value()==grant['centralPublicKey'] and dialog.locator('#grant-center-fingerprint').input_value()==grant['centralFingerprint'],'separate grant central public key and fingerprint visible')
        dialog.locator('[data-center-copy="center-fingerprint"]').click()
        check(page.evaluate('navigator.clipboard.readText()')==grant['centralFingerprint'],'grant central fingerprint copy verified')
        download(page,dialog.locator('[data-grant-download]'),files/f'grant-{i}.mrasimgrant',grant,'.mrasimgrant')
        (files/f'grant-{i}.json').write_text(json.dumps({'centralPublicKey':grant['centralPublicKey']}))
        local('grant',i)
        page.screenshot(path=str(reports/f'04-grant-{i}.png'),full_page=False)
        if i+1<len(regs):dialog.locator('[data-grant-next]').click()
        else:dialog.locator('.cancel-dialog').click()
    # Real guarded center catalog refusal. Verify geometry, accessible announcement,
    # retained input values, enabled controls and repeated errors at both sizes.
    for label,viewport in [('desktop',{'width':1440,'height':900}),('mobile',{'width':390,'height':844})]:
        page.set_viewport_size(viewport)
        page.goto(base+'/#/resource-edit?kind=HALL')
        page.locator('[data-erp-do="catalog-save"]').first.click()
        dialog=page.locator('#dialog')
        dialog.locator('input[name=name]').fill('QA guarded catalog feedback')
        dialog.locator('select[name=unit_id]').select_option(regs[0]['branch'])
        dialog.locator('input[name=item_code]').fill('QA-FEEDBACK-DENIED')
        dialog.locator('input[name=capacity]').fill('50')
        for attempt in range(2):
            with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as denied:
                dialog.locator('button[type=submit]').click()
            check(denied.value.status==403,label+' actual guarded write refusal')
            error=dialog.locator('.form-error')
            error.wait_for(state='visible');page.wait_for_timeout(200)
            check('مرجعية كتابة' in error.inner_text(),label+' exact authority error rendered')
            page.screenshot(path=str(reports/f'dialog-feedback-{label}-{attempt}.png'),full_page=False)
            geometry=dialog.evaluate("""d=>{const e=d.querySelector('.form-error'),f=d.querySelector('.dialog-footer'),h=d.querySelector('.dialog-header'),b=d.querySelector('[type=submit]');const r=e.getBoundingClientRect(),dr=d.getBoundingClientRect(),fr=f.getBoundingClientRect(),hr=h.getBoundingClientRect(),br=b.getBoundingClientRect();return {error:r.top>=Math.max(dr.top,hr.bottom)-1&&r.bottom<=Math.min(dr.bottom,fr.top)+1,button:br.top>=dr.top&&br.bottom<=Math.min(dr.bottom,innerHeight)+1,focus:document.activeElement===e,alert:e.getAttribute('role')==='alert',enabled:!b.disabled&&!d.querySelector('.dialog-content').inert}}""")
            check(geometry['error'] and geometry['button'],label+' entire error and sticky submit visibly readable')
            check(geometry['focus'] and geometry['alert'] and geometry['enabled'],label+' focus announcement and controls recovered')
            check(dialog.locator('input[name=name]').input_value()=='QA guarded catalog feedback' and dialog.locator('input[name=item_code]').input_value()=='QA-FEEDBACK-DENIED' and dialog.locator('input[name=capacity]').input_value()=='50' and dialog.locator('select[name=unit_id]').input_value()==regs[0]['branch'],label+' rejected input values preserved')
        dialog.locator('.cancel-dialog').click()
    check(not errors,'no Chromium script errors')
    browser.close()
