"""Visible Chromium policy edits, publication controls and real pinned HTTPS manual sync.
Synthetic three-store enrollment only; external local customer/supplier identities not provisioned.
All mutation and sync operations here go through product visible UI."""
import json, os, socket, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
f=json.loads(Path(os.environ['QA_DISTRIBUTED_FIXTURE']).read_text())
urls={'center':'http://127.0.0.1:43185','A':'http://127.0.0.1:43186','B':'http://127.0.0.1:43187'}
peerroot=Path(os.environ['MRASIM_STORAGE']).parent
reports=Path('reports');reports.mkdir(exist_ok=True)
pw=os.environ['QA_DISTRIBUTED_PASSWORD']
def check(v,label):assert v,label;print('PASS '+label,flush=True)
def api(page,r):
    response=page.request.get(page.url.split('/#')[0].split('/?')[0]+'/api.php?r='+r)
    assert response.status==200,(r,response.status)
    return response.json()['data']
def status(page):return api(page,'state')['branch_sync']
def image(page,name):page.screenshot(path=str(reports/name),full_page=False)
def login(page,key,user):
    page.goto(urls[key]+'/#/login?mode=staff')
    form=page.locator('form[data-p-form="login"]');form.wait_for()
    form.locator('input[name=email]').fill(user);form.locator('input[name=password]').fill(pw)
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as result:form.locator('button[type=submit]').click()
    assert result.value.status==200,(key,result.value.status,result.value.text())
    page.locator('.erp-shell').wait_for()
def nav(page,path):
    page.goto(page.url.split('/#')[0].split('/?')[0]+'/#/'+path)
    page.locator('.erp-shell').wait_for()
def guest_flags(page,key,customers,suppliers,label):
    page.goto(urls[key]+'/#/login?mode=staff');page.reload()
    page.locator('form[data-p-form="login"]').wait_for()
    cust=page.get_by_role('link',name='دخول العملاء',exact=True)
    supp=page.get_by_role('link',name='دخول الموردين',exact=True)
    check((cust.count()>0)==customers and (supp.count()>0)==suppliers,label+' rendered guest links exact')
    check(api(page,'session')['modules']=={'customers':customers,'suppliers':suppliers},label+' safe session flags exact')
    if not customers:
        page.goto(urls[key]+'/#/home')
        page.wait_for_url('**/#/login*');page.locator('form[data-p-form="login"]').wait_for()
        check('/login' in page.url and page.locator('[data-p-hall]').count()==0,label+' disabled customer landing redirects')
def public_halls(page,key,ids,label):
    page.goto(urls[key]+'/#/halls');page.reload()
    page.get_by_text('جميع القاعات',exact=True).wait_for()
    got=page.locator('[data-p-hall]').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.pHall)')
    check(set(got)==set(ids),label+' exact visible public halls only')
    check(set(x['id'] for x in api(page,'public')['items'])==set(ids),label+' safe public response matches rendered catalog')
def save_hall(page,letter,suffix=''):
    nav(page,'resources');page.get_by_text('إضافة مورد',exact=True).click();page.locator('[data-erp-do="catalog-save"]').first.click()
    dialog=page.locator('#dialog')
    dialog.locator('input[name=name]').fill(f'QA PUBLIC HALL {letter}{suffix}')
    dialog.locator('select[name=unit_id]').select_option(f[letter]['branch'])
    dialog.locator('input[name=item_code]').fill(f'POLICY-{letter}{suffix}')
    dialog.locator('input[name=capacity]').fill('120')
    dialog.locator('input[name=base_price]').fill('100')
    dialog.locator('input[name=is_public]').check()
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as response:dialog.locator('button[type=submit]').click()
    r=response.value;assert r.status==200,(letter,'hall',r.status,r.text())
    dialog.wait_for(state='hidden');check(True,letter+' visible published hall creation accepted')
    return r.json()['data']['id']
def set_flags(page,customers,suppliers,setup=False):
    nav(page,'setup' if setup else 'policies');page.locator('[data-erp-do="'+('org-setup' if setup else 'org-policy')+'"]').click()
    dialog=page.locator('#dialog');dialog.locator('input[name=customers]').set_checked(customers);dialog.locator('input[name=suppliers]').set_checked(suppliers)
    # Fixture has empty legal name and service may reject empty required label.
    if not dialog.locator('input[name=legal_name]').input_value():dialog.locator('input[name=legal_name]').fill('QA Distributed Organization')
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as result:dialog.locator('button[type=submit]').click()
    r=result.value;assert r.status==200,('policy visible save',r.status,r.text())
    dialog.wait_for(state='hidden')
    check(api(page,'session')['modules']=={'customers':customers,'suppliers':suppliers},f'owner visible {"setup" if setup else "policy"} sets customer={customers} supplier={suppliers}')
def set_visibility(page,letter,enabled):
    nav(page,'branch-edit/'+f[letter]['branch']);page.locator('[data-erp-do="branch-save"]').click()
    dialog=page.locator('#dialog');dialog.locator('input[name=public_listing]').set_checked(enabled)
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as result:dialog.locator('button[type=submit]').click()
    r=result.value;assert r.status==200,('branch visible save',r.status,r.text());dialog.wait_for(state='hidden')
    check(True,f'owner visible branch {letter} publication {enabled}')
def routes():
    path=peerroot/'requests.jsonl'
    return [json.loads(x) for x in path.read_text().splitlines()] if path.exists() else []
def sync(page,key,expected,delivered,pending):
    nav(page,'sync');panel=page.locator('[data-branch-sync-status]');panel.wait_for()
    button=page.locator('[data-erp-do="gov-branch-sync"]');button.wait_for()
    before=len(routes())
    with page.expect_response(lambda r:'r=branch-sync-now' in r.url and r.request.method=='POST',timeout=20000) as result:button.click()
    r=result.value;assert r.status==200,('manual sync',key,r.status,r.text())
    v=r.json()['data'];check((v['policy']['status'],v['delivered'],v['pending'])==(expected,delivered,pending),f'{key} actual manual sync result {expected}, delivered={delivered}, pending={pending}')
    trace=routes()[before:]
    if expected=='RETRY':
        check(v['retry']==1 and trace==[],f'{key} unavailable center no policy or business receipt')
        toast=page.locator('#toast');expect(toast).to_be_visible();expect(toast).to_contain_text('لم يتم التحقق من سياسة المركز');expect(toast).to_have_attribute('data-type','info')
        check(True,f'{key} visible retry alert is informative, not success')
    else:
        expected_routes=[('/branch-policy.php','POLICY')]+[('/branch-sync.php','BATCH')]*delivered+[('/branch-policy.php','INTENT')]
        check(v['intent']['status']=='APPLIED',f'{key} exact signed intent exchange applied after policy and FIFO')
        # Route log may be flushed immediately after response; wait bounded.
        for _ in range(20):
            trace=routes()[before:]
            if len(trace)>=len(expected_routes):break
            time.sleep(.05)
        check([(x['path'],x['kind']) for x in trace]==expected_routes and all(x['status']==200 for x in trace),f'{key} pinned HTTPS exact signed policy then FIFO receipts then intent exchange')
    for _ in range(30):
        s=status(page)
        if s['outbox']['pending']==pending:break
        time.sleep(.1)
    check(s['outbox']['pending']==pending,f'{key} durable pending count equals result')
    if expected!='RETRY':
        check(s['global_policy']['status']=='APPLIED' and isinstance(s['global_policy']['root_version'],int) and isinstance(s['global_policy']['branch_version'],int) and bool(s['global_policy']['applied_at']),f'{key} actual local verified policy versions/date')
        panel.get_by_text('وقت التطبيق',exact=False).wait_for()
    digits=str.maketrans('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')
    # Visible panel is refreshed automatically by the real action. Compare
    # rendered pending / acknowledged counts and policy versions with safe read.
    gp=s['global_policy']
    def versions_match(rendered):
        return gp['status']!='APPLIED' or ('إصدار الجذر '+str(gp['root_version']) in rendered and 'إصدار الفرع '+str(gp['branch_version']) in rendered)
    for _ in range(50):
        cells=panel.locator('table').last.locator('tbody tr').first.locator('td').all_inner_texts()
        rendered=panel.inner_text().translate(digits)
        if len(cells)>=3 and cells[0].translate(digits).strip()==str(s['outbox']['pending']) and cells[1].translate(digits).strip()==str(s['outbox']['acknowledged']) and versions_match(rendered):break
        time.sleep(.1)
    check(len(cells)>=3 and cells[0].translate(digits).strip()==str(s['outbox']['pending']) and cells[1].translate(digits).strip()==str(s['outbox']['acknowledged']),f'{key} visible pending and acknowledged counts match durable state')
    if s['outbox']['last_receipt_at']:check(cells[2].strip() not in ('','—'),f'{key} visible last verified receipt time')
    rendered=panel.inner_text().translate(digits)
    if gp['status']=='APPLIED':
        check(versions_match(rendered),f'{key} visible exact root and branch policy versions')
    check('لا يثبت اتصال المركز أو حداثة السياسة الآن' in rendered,f'{key} status explicitly does not assert live center or policy freshness')
    return s
def start_peer():
    ready=peerroot/'tls-ready';ready.unlink(missing_ok=True)
    process=subprocess.Popen(['python','qa/global-policy-sync-tls-peer.py',str(peerroot),'src/sync/test-branch-runtime-receiver-worker.php'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(100):
        if process.poll() is not None:raise RuntimeError('TLS peer failed to bind')
        if ready.exists():return process
        time.sleep(.05)
    process.terminate();raise RuntimeError('TLS peer not ready')
def stop_peer(process):
    process.terminate();process.wait(timeout=5)
    with socket.socket() as sock:check(sock.connect_ex(('127.0.0.1',43790))!=0,'actual center TLS listener stopped')
peer=start_peer()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch()
        errors=[];pages={};guests={}
        for key in urls:
            page=browser.new_context(viewport={'width':1366,'height':900}).new_page()
            page.on('pageerror',lambda e:errors.append(str(e)));pages[key]=page
            guests[key]=browser.new_context(viewport={'width':1366,'height':900}).new_page()
        a,b,c=[pages[k] for k in ['A','B','center']]
        ga,gb,gc=[guests[k] for k in ['A','B','center']]
        # First signed snapshot not yet applied. Both external portals fail closed.
        guest_flags(ga,'A',False,False,'fresh A prior to first verified policy')
        guest_flags(gb,'B',False,False,'fresh B prior to first verified policy')
        image(ga,'01-initial-branch-portals-closed.png')
        login(a,'A','dist-local-a');login(b,'B','dist-local-b');login(c,'center',f['owner'])
        for key,page in [('A',a),('B',b)]:
            nav(page,'sync');s=status(page);check(s['global_policy']['status']=='WAITING' and s['global_policy']['root_version'] is None,key+' policy not fabricated before first pull')
        # Actual setup settings UI preserves initially selected disabled modules.
        set_flags(c,False,False,setup=True);guest_flags(gc,'center',False,False,'initial center setup disabled')
        hA=save_hall(a,'A');hB=save_hall(b,'B')
        firstA=sync(a,'A','APPLIED',1,0);firstB=sync(b,'B','APPLIED',1,0)
        guest_flags(ga,'A',False,False,'A signed initial disabled flags')
        guest_flags(gb,'B',False,False,'B signed initial disabled flags')
        image(a,'02-first-signed-policy-and-receipt.png')
        set_flags(c,True,True)
        onA=sync(a,'A','APPLIED',0,0);onB=sync(b,'B','APPLIED',0,0)
        check(onA['global_policy']['root_version']>firstA['global_policy']['root_version'] and onB['global_policy']['root_version']==onA['global_policy']['root_version'],'both applied exact newer central root version')
        for key,g,h in [('A',ga,hA),('B',gb,hB)]:
            guest_flags(g,key,True,True,key+' both enabled');public_halls(g,key,[h],key+' both enabled')
        image(ga,'03-enabled-public-catalog-A.png');image(gb,'04-enabled-public-catalog-B.png')
        guest_flags(gc,'center',True,True,'center both enabled');public_halls(gc,'center',[hA,hB],'center aggregate')
        # Independently toggle each module: a branch keeps last verified policy until a successful pull.
        set_flags(c,False,True);sync(a,'A','APPLIED',0,0)
        guest_flags(ga,'A',False,True,'A customer disabled supplier retained')
        guest_flags(gb,'B',True,True,'B still previous verified snapshot before its pull')
        sync(b,'B','APPLIED',0,0);guest_flags(gb,'B',False,True,'B customer disabled supplier retained')
        set_flags(c,True,False)
        sync(a,'A','APPLIED',0,0);sync(b,'B','APPLIED',0,0)
        guest_flags(ga,'A',True,False,'A supplier disabled customer retained');public_halls(ga,'A',[hA],'A customer retained')
        guest_flags(gb,'B',True,False,'B supplier disabled customer retained')
        set_flags(c,True,True);sync(a,'A','APPLIED',0,0);sync(b,'B','APPLIED',0,0)
        # Matching branch publication only; B receives no changed version.
        beforeA=status(a)['global_policy'];beforeB=status(b)['global_policy']
        set_visibility(c,'A',False)
        hideA=sync(a,'A','APPLIED',0,0);hideB=sync(b,'B','UNCHANGED',0,0)
        check(hideA['global_policy']['branch_version']>beforeA['branch_version'] and hideB['global_policy']==beforeB,'only matching branch publication version changes')
        public_halls(ga,'A',[],'A unlisted');public_halls(gb,'B',[hB],'B unaffected')
        image(ga,'05-A-unlisted.png')
        set_visibility(c,'A',True);sync(a,'A','APPLIED',0,0);public_halls(ga,'A',[hA],'A restored')
        # A real network outage with two pending UI-created business packets.
        stop_peer(peer)
        set_flags(c,False,False)
        p1=save_hall(a,'A','-PENDING1');p2=save_hall(a,'A','-PENDING2')
        pre=status(a);check(pre['outbox']['pending']==2,'two actual UI operations pending before offline sync')
        failed=sync(a,'A','RETRY',0,2);check(failed['global_policy']==pre['global_policy'],'offline retry preserves last verified version/date without fabricated success')
        image(a,'06-offline-retry-preserved-queue.png')
        # Separate visible center catalog remains unchanged during network partition.
        nav(c,'resources');c.reload();c.locator('.erp-shell').wait_for();check(c.get_by_text('QA PUBLIC HALL A-PENDING1',exact=True).count()==0 and c.get_by_text('QA PUBLIC HALL A-PENDING2',exact=True).count()==0,'center sees no undelivered records')
        peer=start_peer()
        recovered=sync(a,'A','APPLIED',1,1)
        guest_flags(ga,'A',False,False,'A reconnect applies disabled portals before first receipt')
        nav(c,'resources');c.reload();c.locator('.erp-shell').wait_for();c.get_by_text('QA PUBLIC HALL A-PENDING1',exact=True).wait_for();check(c.get_by_text('QA PUBLIC HALL A-PENDING2',exact=True).count()==0,'FIFO first manual sync only first pending record')
        done=sync(a,'A','UNCHANGED',1,0)
        nav(c,'resources');c.reload();c.locator('.erp-shell').wait_for();c.get_by_text('QA PUBLIC HALL A-PENDING2',exact=True).wait_for()
        check(done['outbox']['acknowledged']==pre['outbox']['acknowledged']+2 and bool(done['outbox']['last_receipt_at']),'all two pending batches acknowledged exactly once')
        sync(b,'B','APPLIED',0,0);guest_flags(gb,'B',False,False,'B disabled after own verified pull')
        set_flags(c,True,True);sync(a,'A','APPLIED',0,0);sync(b,'B','APPLIED',0,0)
        guest_flags(ga,'A',True,True,'A reenabled final');public_halls(ga,'A',[hA,p1,p2],'A restored catalog and pending records')
        guest_flags(gb,'B',True,True,'B reenabled final');public_halls(gb,'B',[hB],'B remains exact own branch')
        image(a,'07-final-recovered-policy-and-queue.png');image(ga,'08-final-public-catalog.png')
        check(not errors,'no browser script exceptions')
        browser.close()
finally:
    if peer.poll() is None:peer.terminate();peer.wait(timeout=5)
