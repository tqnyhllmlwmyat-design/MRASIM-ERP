"""Actual Chromium user journeys against production PHP entry; defense API/receiver observations separately labeled."""
import json, os, subprocess, time, uuid
from pathlib import Path
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright
f=json.loads(Path(os.environ['QA_DISTRIBUTED_FIXTURE']).read_text())
urls={'center':'http://127.0.0.1:43185','A':'http://127.0.0.1:43186','B':'http://127.0.0.1:43187'}
reports=Path('reports');reports.mkdir(exist_ok=True)
pw=os.environ['QA_DISTRIBUTED_PASSWORD']
def check(v,label,lane='UI'):
    assert v,label
    print('PASS '+lane+' '+label,flush=True)
def api(page,r):return page.request.get(page.url.split('/#')[0].split('/?')[0]+'/api.php?r='+r)
def session(page):return api(page,'session').json()['data']
def action(page,cmd,data,id=None,version=None):
    body={'action':cmd,'data':data,'requestId':str(uuid.uuid4())}
    if id:body['id']=id
    if version:body['version']=version
    return page.request.post(page.url.split('/#')[0].split('/?')[0]+'/api.php?r=action',data=body,headers={'X-CSRF-Token':session(page)['csrf']})
def login(page,key,user,success=True):
    page.goto(urls[key]+'/#/login?mode=staff')
    form=page.locator('form[data-p-form="login"]')
    form.wait_for(timeout=15000)
    form.locator('input[name=email]').fill(user);form.locator('input[name=password]').fill(pw)
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST',timeout=15000) as result:form.locator('button[type=submit]').click()
    resp=result.value
    if success:
        assert resp.status==200, f'{key} login HTTP {resp.status}'
        page.locator('.erp-shell').wait_for(state='visible',timeout=15000)
    else:assert resp.status!=200,'login unexpectedly succeeded'
    return resp
def nav(page,path):
    # Navigate actual rendered SPA route, no hidden programmatic form mutation.
    page.goto(page.url.split('/#')[0].split('/?')[0]+'/#/'+path)
    page.locator('.erp-shell').wait_for(state='visible',timeout=15000)
def image(page,name):page.screenshot(path=str(reports/name),full_page=False)
def eng(mode,letter):subprocess.run(['php','qa/distributed-security-ui-check.php',mode,letter],check=True)
def save_hall(page,letter,suffix=''):
    nav(page,'resources')
    page.get_by_text('إضافة مورد',exact=True).click()
    page.locator('[data-erp-do="catalog-save"]').first.click()
    dialog=page.locator('#dialog')
    opts=dialog.locator('select[name=unit_id] option').evaluate_all('(x)=>x.map(o=>o.value).filter(Boolean)')
    check(opts==[f[letter]['branch']],letter+' hall form exposes only selected branch')
    dialog.locator('input[name=name]').fill(f'QA HALL {letter}{suffix}')
    dialog.locator('select[name=unit_id]').select_option(f[letter]['branch'])
    dialog.locator('input[name=item_code]').fill(f'HALL-{letter}{suffix}')
    dialog.locator('input[name=capacity]').fill('120')
    dialog.locator('input[name=base_price]').fill('100')
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as response:dialog.locator('button[type=submit]').click()
    r=response.value;assert r.status==200,(letter,'hall',r.status,r.text())
    dialog.wait_for(state='hidden')
    result=r.json()['data'];return result['id']
def save_booking(page,letter,hall):
    nav(page,'booking-new')
    form=page.locator('form[data-erp-submit="booking-save"]')
    form.wait_for()
    opts=form.locator('select[name=resource_id] option').evaluate_all('(x)=>x.map(o=>o.value).filter(Boolean)')
    check(hall in opts and len(opts)==1,letter+' booking form exposes only its own hall')
    form.locator('select[name=resource_id]').select_option(hall)
    start=datetime.now(timezone.utc)+timedelta(days=3)
    form.locator('input[name=start]').fill(start.strftime('%Y-%m-%dT17:00'))
    form.locator('input[name=end]').fill(start.strftime('%Y-%m-%dT22:00'))
    form.locator('input[name=expected_guests]').fill('50')
    form.locator('input[name=customer_name]').fill('QA Booking '+letter)
    image(page,f'02-booking-{letter}.png')
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as response:form.locator('button[value=draft]').click()
    r=response.value;assert r.status==200,(letter,'booking',r.status,r.text())
    result=r.json()['data'];return result['id']
with sync_playwright() as p:
    browser=p.chromium.launch()
    pages={};errors=[]
    contexts=[]
    for letter in ['A','B','center']:
        ctx=browser.new_context(viewport={'width':1366,'height':900},accept_downloads=True);contexts.append(ctx);page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)));pages[letter]=page
    a,b,c=[pages[k] for k in ['A','B','center']]
    login(a,'A','dist-local-a');login(b,'B','dist-local-b')
    for letter,page in [('A',a),('B',b)]:
        s=session(page)
        check(s['account']['id']==f[letter]['staff'] if 'account' in s else s['user']['id']==f[letter]['staff'],letter+' exact selected staff signed in')
        check(set(s['permissions'])=={'catalog','bookings'},letter+' exact selected role permissions')
        check(f[letter]['branch'] in s['units'] and f['B' if letter=='A' else 'A']['branch'] not in s['units'],letter+' no other branch session scope')
        check(page.locator('a[href="#/roles"],a[href="#/accounts-users"],a[href="#/branches-tree"]').count()==0,letter+' role/global management controls absent')
        data=api(page,'state').json()['data']
        sensitive={'secret_digest','password_hash','selector_digest','sealed_wire','lease_wire','node_secret','authorization_wire','receipt_wire','guest_contact_encrypted'}
        def scan(value):
            if isinstance(value,dict): return not (sensitive & set(value)) and all(scan(v) for v in value.values())
            if isinstance(value,list): return all(scan(v) for v in value)
            return True
        check(scan(s) and scan(data),letter+' no password/hash/private packet fields in session state','API defense')
        image(page,f'01-staff-{letter}.png')
    hA=save_hall(a,'A');hB=save_hall(b,'B')
    kA=save_booking(a,'A',hA);kB=save_booking(b,'B',hB)
    for letter,page,hall,other in [('A',a,hA,hB),('B',b,hB,hA)]:
        nav(page,'resources');page.get_by_text(f'QA HALL {letter}',exact=True).wait_for()
        check(page.get_by_text(f'QA HALL {"B" if letter=="A" else "A"}',exact=True).count()==0,letter+' other branch hall absent')
        nav(page,'resource-edit/'+other)
        page.get_by_text('السجل غير متاح',exact=True).wait_for()
        check(page.locator('[data-erp-do="catalog-save"]').count()==0,letter+' foreign hall route exposes no edit control')
        nav(page,'roles')
        page.get_by_text('الصلاحية مطلوبة',exact=True).wait_for()
        check(page.locator('[data-erp-do="role-save"],[data-erp-do="grant-save"]').count()==0,letter+' direct role route exposes no escalation controls')
        image(page,f'03-denied-{letter}.png')
        # Direct negative API checks are explicitly not counted as user flow.
        for cmd,payload in [('catalog.save',{'unit_id':f['B' if letter=='A' else 'A']['branch'],'item_kind':'HALL','name':'Forbidden QA cross scope','item_code':'CROSS-DENIED'}),('role.save',{'label':'Forbidden role','role_code':'FORBIDDEN','permissions':['*']}),('grant.save',{'user_id':f[letter]['staff'],'role_id':f['owner_role'],'unit_id':f['org'],'scope_mode':'SUBTREE'}),('settings.deployment',{})]:
            r=action(page,cmd,payload);check(r.status in (403,404,409),letter+' denied '+cmd,'API defense')
        r=page.request.get(urls[letter]+'/api.php?r=session&org=wrong-organization');check(r.status==404,letter+' explicit wrong slug rejected','API defense')
    # Receiver adapter is engineering evidence; independent network suite separate.
    eng('transfer','A');eng('transfer','B')
    login(c,'center',f['owner']);nav(c,'resources')
    c.get_by_text('QA HALL A',exact=True).wait_for();c.get_by_text('QA HALL B',exact=True).wait_for()
    check(True,'center owner aggregate shows both branch halls')
    image(c,'04-center-aggregate.png')
    nav(c,'resource-edit/'+hA);c.locator('[data-erp-do="catalog-save"]').first.click()
    dialog=c.locator('#dialog');dialog.locator('input[name=name]').fill('Forbidden central rename')
    with c.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as result:dialog.locator('button[type=submit]').click()
    check(result.value.status in (403,409),'center owner UI attempted branch-owned rename denied')
    image(c,'05-center-write-denied.png');dialog.locator('.cancel-dialog').click()
    nav(c,'resources');check(c.get_by_text('QA HALL A',exact=True).count()>0,'center hall unchanged after denied edit')
    # Pending second batch generated through actual visible hall form, not SQL.
    save_hall(a,'A','-PENDING');save_hall(b,'B','-PENDING')
    expires=f['A']['expires_at'];delay=max(0,expires-time.time()+1)
    print('Waiting for actual short fixture lease expiry',int(delay),flush=True);time.sleep(delay)
    r=api(a,'session');check(r.status==503,'expired branch A existing session blocked','API defense')
    eng('denied','A')
    # New login attempt may be blocked before form loads; actual HTTP bootstrap denial is separate.
    expired=browser.new_context();ep=expired.new_page();ep.goto(urls['A']+'/#/login?mode=staff')
    check(api(ep,'session').status==503,'expired branch A fresh HTTP session blocked','API defense')
    image(ep,'06-expired-branch.png')
    # Actual owner UI signs the successor through its exclusive verified route.
    nav(c,'sync');c.locator('[data-erp-do="gov-branch-lease-renew"]').click()
    dialog=c.locator('#dialog')
    receiptpath=Path(os.environ['QA_DISTRIBUTED_FIXTURE']).parent/'branch-a.mrasimaccept'
    receiptpath.write_text(f['A']['receipt_wire'])
    dialog.locator('input[name=renewal_receipt]').set_input_files(str(receiptpath))
    dialog.locator('input[name=previous_lease_sha256]').fill(f['A']['lease_sha256'])
    dialog.locator('[data-renewal-preview]').get_by_text(f['A']['node'],exact=True).wait_for()
    dialog.locator('input[name=confirm_renewal]').check()
    with c.expect_response(lambda r:'r=branch-lease-renew' in r.url and r.request.method=='POST') as result:dialog.locator('button[type=submit]').click()
    r=result.value;assert r.status==200,(r.status,r.text())
    renewal=r.json()['data'];check(renewal['sequence']==2 and renewal['state']=='LEASE_RENEWED' and renewal['remote_activated'] is False,'owner visible renewal succeeds after actual expiry')
    dialog.locator('[data-renew-download]').wait_for()
    with c.expect_download() as download:dialog.locator('[data-renew-download]').click()
    download.value.save_as(str(receiptpath.parent/'successor.mrasimlease'))
    image(c,'07-owner-renewal.png');dialog.locator('.cancel-dialog').click()
    eng('renew-local','A')
    renewed=browser.new_context();ar=renewed.new_page();login(ar,'A','dist-local-a')
    check(set(session(ar)['permissions'])=={'catalog','bookings'} and f['B']['branch'] not in session(ar)['units'],'verified renewed branch exact staff scope')
    image(ar,'08-renewed-branch.png');eng('transfer','A')
    nav(c,'grants')
    revoke=c.locator('[data-erp-do="grant-revoke"][data-id="'+f['B']['grant']+'"]')
    revoke.wait_for();revoke.click()
    with c.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as result:c.locator('#dialog button[type=submit]').click()
    check(result.value.status==200,'center owner revokes selected branch B grant through UI')
    eng('denied','B');eng('revoke-local','B')
    check(api(b,'session').status==503,'revoked branch B existing session blocked','API defense')
    check(api(ar,'session').status==200,'unrevoked branch A unaffected','API defense')
    check(not errors,'no unexpected browser script exceptions')
    browser.close()
