"""Actual visible UI hybrid journey. Operator setup callbacks are separately
reported engineering steps, not UI credit; no page.request or hidden action."""
from playwright.sync_api import sync_playwright,expect
import pathlib,time
from urllib.parse import urlsplit,parse_qs

def unique_visible_button(page,name,action=None):
    # Names identify one user-visible control, not an ambiguous shared data
    # attribute (new branch screen exposes two branch-save buttons).
    target=page.get_by_role('button',name=name,exact=True)
    expect(target).to_have_count(1,timeout=15000)
    expect(target).to_be_visible(timeout=15000)
    expect(target).to_be_enabled(timeout=15000)
    if action is not None:assert target.get_attribute('data-erp-do')==action
    return target

def run_visible(env,out,owner,password,ops,mark):
    screenshots=out/'screenshots';screenshots.mkdir(exist_ok=True)
    base_local='https://localhost:18447/'
    base_cloud='https://localhost/'
    def snap(page,name):
        page.bring_to_front();page.wait_for_timeout(200)
        page.screenshot(path=str(screenshots/(name+'.png')),full_page=True,mask=[page.locator('input[type=password],.erp-copy-value,.p-demo-token')])
    def report(page,label,shot):
        snap(page,shot);mark(label,shot+'.png')
    def go(page,base,route,selector):
        page.bring_to_front();page.goto(base+'#/'+route);page.locator(selector).first.wait_for(state='visible',timeout=30000)
    def login(page,base,fresh_boot=False):
        if not fresh_boot:go(page,base,'login?mode=staff','form[data-p-form="login"]')
        form=page.locator('form[data-p-form="login"]')
        form.locator('[name=email]').fill(owner);form.locator('[name=password]').fill(password)
        form.locator('button[type=submit]').click()
        page.locator('.erp-shell').wait_for(state='visible',timeout=45000)
    def retry_enabled_cloud(page):
        # Before enable the boot screen correctly remained quarantined.
        # The browser is already at the same route; a hash goto is NOT a
        # new boot. Exercise the actual product retry control exactly once.
        button=page.get_by_role('button',name='إعادة المحاولة',exact=True)
        expect(button).to_be_visible(timeout=15000)
        snap(page,'04a-cloud-visible-retry-before')
        observed=[]
        def route_of(response):
            u=urlsplit(response.url)
            if u.scheme=='https' and u.hostname=='localhost' and (u.port or 443)==443 and u.path.endswith('/api.php') and response.request.method=='GET':
                value=(parse_qs(u.query).get('r') or [''])[0]
                if value in ('session','public'):return value
            return ''
        def on_response(response):
            name=route_of(response)
            if name:
                observed.append((name,response.status));print('HYBRID_VISIBLE_BOOT_RESPONSE',name,response.status,flush=True)
        page.on('response',on_response)
        try:
            with page.expect_response(lambda r:route_of(r)=='session',timeout=30000) as pending:
                button.click()
            assert pending.value.status==200,'Fresh visible retry session did not succeed'
            expect(page.locator('form[data-p-form="login"]')).to_be_visible(timeout=30000)
            assert ('session',200) in observed and ('public',200) in observed,'Fresh visible retry did not receive both public and session'
            report(page,'PASS visible retry after relay enable received fresh session/public and login form','04b-cloud-fresh-login-form')
        finally:
            page.remove_listener('response',on_response)
    def submit(page,dialog,status=200):
        control=dialog.locator('button[type=submit]');expect(control).to_have_count(1);expect(control).to_be_visible();expect(control).to_be_enabled()
        with page.expect_response(lambda r:'api.php?r=action' in r.url and r.request.method=='POST',timeout=45000) as observed:
            control.click()
        assert observed.value.status==status,'Visible action returned unexpected status'
        if status==200:dialog.wait_for(state='hidden',timeout=30000)
        else:
            expect(dialog).to_be_visible(timeout=30000)
            alert=dialog.locator('.form-error')
            expect(alert).to_be_visible(timeout=30000);assert alert.inner_text().strip()
            if status==503:expect(alert).to_contain_text('الخادم المحلي غير متصل')
    def plan(page,mode):
        go(page,base_local,'sync','[data-erp-do="gov-deployment"]')
        unique_visible_button(page,'تعديل خطة الربط','gov-deployment').click()
        d=page.locator('#dialog[open]');d.wait_for()
        d.locator('[name=mode]').select_option(mode)
        if mode=='HYBRID':d.locator('[name=cloud_url]').fill(base_cloud)
        d.locator('[name=sync_seconds]').fill('60')
        submit(page,d)
        expect(page.get_by_text('النمط المطلوب: '+mode,exact=False).first).to_be_visible(timeout=30000)
    def form(page,base,name,code):
        go(page,base,'branch-edit','[data-erp-do="branch-save"]')
        unique_visible_button(page,'إدخال بيانات الفرع','branch-save').click()
        d=page.locator('#dialog[open]');d.wait_for()
        parent=d.locator('select[name=parent_id]').input_value()
        assert parent and len(parent)==32
        d.locator('[name=display_name]').fill(name);d.locator('[name=unit_code]').fill(code)
        d.locator('select[name=parent_id]').select_option(parent)
        d.locator('select[name=state]').select_option('ACTIVE')
        return d
    def row(page,base,name,present=True):
        go(page,base,'branches-tree','.erp-tree-row')
        # Refresh visible screen and observe its own fresh GET state response.
        with page.expect_response(lambda r:'api.php?r=state' in r.url and r.request.method=='GET',timeout=45000) as changed:page.reload()
        assert changed.value.status==200,'Visible readback state not fresh'
        page.locator('.erp-tree-row').first.wait_for(state='visible',timeout=30000)
        expect(page.locator('.erp-tree-row').filter(has=page.get_by_text(name,exact=True))).to_have_count(1 if present else 0,timeout=30000)
    def cloud_unavailable(page,shot):
        page.bring_to_front()
        with page.expect_response(lambda r:'api.php?' in r.url and r.status==503,timeout=45000):
            page.goto(base_cloud+'#/login?mode=staff')
            page.reload()
        page.wait_for_timeout(400)
        assert not page.locator('.erp-shell').is_visible(),'Cloud inactive unexpectedly exposed authenticated workspace'
        expect(page.get_by_role('button',name='إعادة المحاولة',exact=True)).to_be_visible(timeout=30000)
        snap(page,shot)
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=False,args=['--window-size=1320,820'])
        local=browser.new_context(viewport={'width':1280,'height':720});cloud=browser.new_context(viewport={'width':1280,'height':720})
        a=local.new_page();b=cloud.new_page()
        try:
            login(a,base_local);report(a,'PASS visible local owner login','01-local-owner')
            plan(a,'HYBRID');report(a,'PASS visible owner requested HYBRID, local remains authoritative pending verification','02-local-hybrid-request')
            ops['stage']()
            cloud_unavailable(b,'03-quarantined-cloud');mark('PASS visible cloud standby unavailable before operator enable','03-quarantined-cloud.png')
            ops['enable']()
            go(a,base_local,'sync','[data-erp-do="gov-deployment"]');a.reload();expect(a.get_by_text('النمط الفعلي: HYBRID',exact=False).first).to_be_visible(timeout=30000)
            report(a,'PASS visible actual HYBRID active after engineering operator enable','04-local-hybrid-active')
            retry_enabled_cloud(b)
            login(b,base_cloud,fresh_boot=True);report(b,'PASS actual visible owner login through authenticated cloud relay','05-cloud-owner')
            d=form(b,base_cloud,'Hybrid QA CLOUD-WRITE','HYBCLD');snap(b,'06-cloud-visible-write-before');submit(b,d)
            row(a,base_local,'Hybrid QA CLOUD-WRITE');assert ops['count']('Hybrid QA CLOUD-WRITE')=={'local':1,'cloud':0}
            report(a,'PASS visible cloud write local readback; read-only stores prove only local authority wrote','07-local-readback')
            ops['refresh']();assert ops['count']('Hybrid QA CLOUD-WRITE')=={'local':1,'cloud':1}
            mark('PASS engineering standby snapshot refresh verified; no second writer or UI credit',None)
            d=form(b,base_cloud,'Hybrid QA DISCONNECTED','HYBDISC');snap(b,'08-cloud-disconnect-before')
            ops['disconnect']()
            submit(b,d,status=503)
            report(b,'PASS visible cloud write rejected with 503 and visible error while origin disconnected','09-cloud-visible-503')
            assert ops['count']('Hybrid QA DISCONNECTED')=={'local':0,'cloud':0}
            cancel=d.get_by_role('button',name='إلغاء',exact=True);expect(cancel).to_have_count(1);cancel.click();d.wait_for(state='hidden')
            d=form(a,base_local,'Hybrid QA LOCAL-OFFLINE','HYBLOC');snap(a,'10-local-write-before');submit(a,d)
            row(a,base_local,'Hybrid QA LOCAL-OFFLINE');assert ops['count']('Hybrid QA LOCAL-OFFLINE')=={'local':1,'cloud':0}
            report(a,'PASS actual visible local write continues during cloud-origin loss','11-local-continues')
            ops['reconnect']()
            row(b,base_cloud,'Hybrid QA LOCAL-OFFLINE');row(b,base_cloud,'Hybrid QA DISCONNECTED',False)
            report(b,'PASS actual visible cloud resumes and displays local write; failed cloud write absent','12-cloud-reconnected')
            ops['refresh']();assert ops['count']('Hybrid QA LOCAL-OFFLINE')=={'local':1,'cloud':1}
            plan(a,'LOCAL');report(a,'PASS visible owner requested LOCAL','13-local-mode-request')
            ops['disable']()
            go(a,base_local,'sync','[data-erp-do="gov-deployment"]');a.reload();expect(a.get_by_text('النمط الفعلي: LOCAL',exact=False).first).to_be_visible(timeout=30000)
            report(a,'PASS visible local authority restored and retained','14-local-mode-active')
            cloud_unavailable(b,'15-cloud-disabled');mark('PASS visible cloud relay disabled and unavailable, standby stays quarantined','15-cloud-disabled.png')
            row(a,base_local,'Hybrid QA LOCAL-OFFLINE');report(a,'PASS visible local data preserved after hybrid disable','16-local-preserved')
        except Exception:
            for page,name in ((a,'failure-local'),(b,'failure-cloud')):
                try:snap(page,name)
                except Exception:pass
            raise
        finally:browser.close()
