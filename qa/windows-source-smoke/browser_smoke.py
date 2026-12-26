"""Actual visible Chromium checks on the staged native source runtime.
No hidden product API/SQL/bridge or JS-state writes. Scope is engineering only."""
import json,os,pathlib,subprocess,sys,time
from playwright.sync_api import sync_playwright
from visible_navigation import navigate

out=pathlib.Path(sys.argv[1]);mode=sys.argv[2];out.mkdir(parents=True,exist_ok=True)
report={}
def save(): (out/('browser-'+mode+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
def check(label,fn,required=True):
    try:fn();report[label]={'status':'PASS'}
    except Exception as e: report[label]={'status':'FAIL' if required else 'NOT_VERIFIED','reason':type(e).__name__+': '+str(e)[:180]}
    finally:save()
    if required and report[label]['status']!='PASS':raise RuntimeError(label+' failed')
def visible_login(page):
    page.goto('http://127.0.0.1:43789/#/login?mode=staff',wait_until='domcontentloaded')
    form=page.locator('form[data-p-form=login]');form.wait_for(state='visible',timeout=45000)
    form.locator('input[name=email]').fill('qaowner')
    form.locator('input[name=password]').fill(os.environ['QA_OWNER_PASSWORD'])
    form.locator('button[type=submit]').click()
    page.locator('.erp-shell').wait_for(state='visible',timeout=45000)
    page.get_by_text('نظرة عامة',exact=True).first.wait_for(state='visible',timeout=15000)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=False,args=['--no-first-run'])
    ctx=browser.new_context(viewport={'width':1440,'height':900},accept_downloads=True)
    page=ctx.new_page()
    try:
        check('actual_owner_login',lambda:(visible_login(page),page.screenshot(path=str(out/('owner-'+mode+'.png')),full_page=True)))
        def branch_status():
            navigate(page,'sync')
            panel=page.locator('[data-branch-sync-status]');panel.wait_for(state='visible',timeout=20000)
            panel.get_by_text('المزامنة المستقلة بين الخوادم غير مفعّلة',exact=True).wait_for(state='visible',timeout=15000)
            assert not page.locator('[data-erp-do="gov-branch-sync"]:visible,[data-action="gov-branch-sync"]:visible').count()
            page.screenshot(path=str(out/('standalone-sync-'+mode+'.png')),full_page=True)
        check('standalone_sync_inactive_visible',branch_status)
        def modal():
            navigate(page,'policies')
            page.locator('[data-erp-do="org-policy"]:visible,[data-action="org-policy"]:visible').first.click()
            f=page.locator('#dialog[open] form');f.wait_for(state='visible',timeout=15000);return f
        def verify(pair):
            f=modal()
            for name,flag in zip(('customers','suppliers'),pair):assert f.locator(f'input[name="{name}"]').is_checked()==(flag=='1')
            page.screenshot(path=str(out/('portal-policy-'+mode+'-'+pair+'.png')))
            page.locator('#dialog[open] .dialog-close').click()
            guest=browser.new_context(viewport={'width':1440,'height':900})
            try:
                g=guest.new_page();g.goto('http://127.0.0.1:43789/#/login?mode=staff',wait_until='domcontentloaded')
                g.locator('form[data-p-form=login]').wait_for(state='visible',timeout=30000)
                for kind,flag in zip(('customer','supplier'),pair):
                    assert g.locator(f'a[href="#/login?mode={kind}"]:visible').first.is_visible()==(flag=='1')
                g.screenshot(path=str(out/('guest-links-'+mode+'-'+pair+'.png')))
            finally:guest.close()
        def set_pair(pair):
            f=modal()
            for name,flag in zip(('customers','suppliers'),pair):f.locator(f'input[name="{name}"]').set_checked(flag=='1')
            f.locator('button[type=submit]').first.click(timeout=10000)
            f.wait_for(state='hidden',timeout=20000)
            page.reload(wait_until='domcontentloaded');page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
            verify(pair)
        check('initial_portal_policy_10',lambda:verify('10'))
        if mode=='initial':
            check('visible_portal_policy_reverse_01',lambda:set_pair('01'))
            check('visible_portal_policy_restore_10',lambda:set_pair('10'))
            def print_report():
                navigate(page,'report-bookings')
                link=page.locator('a[href*="print.php"][href*="type=report"]:not([href*="format=csv"]):visible').first
                link.wait_for(state='visible',timeout=10000)
                with page.expect_popup(timeout=10000) as got:link.click()
                printable=got.value;printable.wait_for_load_state();printable.bring_to_front()
                button=printable.locator('#print-document');button.wait_for(state='visible',timeout=10000)
                target=out/'source-empty-report-native.pdf'
                helper=pathlib.Path(__file__).with_name('native-print-ui.ps1')
                worker=subprocess.Popen(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(helper),'-OutputFile',str(target),'-Evidence',str(out)])
                try:
                    button.click(timeout=10000)
                    assert worker.wait(timeout=120)==0 and target.is_file() and target.read_bytes().startswith(b'%PDF-')
                finally:
                    if worker.poll() is None:worker.kill();worker.wait()
                    printable.close()
            check('native_pdf_empty_report_smoke',print_report,required=False)
        # Closing test browser context ends active visible work. No hidden
        # session/auth mutation is used to prepare native maintenance.
    finally:ctx.close();browser.close()
save()
