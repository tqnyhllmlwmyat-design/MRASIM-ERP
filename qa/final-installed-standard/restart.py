"""Visible installed runtime restart and policy persistence, no fixture writes."""
import os,json,pathlib,sys
from playwright.sync_api import sync_playwright
from visible_navigation import navigate
from evidence import visible_start,visible_end
out=pathlib.Path(sys.argv[1]);expected=sys.argv[2]
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=False,args=['--no-first-run'])
    ctx=browser.new_context(viewport={'width':1440,'height':900})
    page=ctx.new_page()
    try:
        page.goto('http://127.0.0.1:43789/#/login?mode=staff',wait_until='domcontentloaded')
        f=page.locator('form[data-p-form=login]');f.wait_for(state='visible',timeout=45000)
        ev=visible_start(page,out,'visible installed restart owner login and persisted policy','restart')
        f.locator('input[name=email]').fill('qaowner');f.locator('input[name=password]').fill(os.environ['QA_OWNER_PASSWORD']);f.locator('button[type=submit]').click()
        page.locator('.erp-shell').wait_for(state='visible',timeout=45000)
        page.get_by_text('نظرة عامة',exact=True).first.wait_for(state='visible',timeout=15000)
        navigate(page,'policies');page.locator('[data-erp-do="org-policy"]:visible').first.click()
        f=page.locator('#dialog[open] form');f.wait_for(state='visible',timeout=15000)
        for name,flag in zip(('customers','suppliers'),expected):
            assert f.locator(f'input[name="{name}"]').is_checked()==(flag=='1')
        page.screenshot(path=str(out/'restart-portal-policy.png'))
        page.locator('#dialog[open] .dialog-close').click()
        navigate(page,'sync')
        panel=page.locator('[data-branch-sync-status]');panel.wait_for(state='visible',timeout=15000)
        panel.get_by_text('المزامنة المستقلة بين الخوادم غير مفعّلة',exact=True).wait_for(state='visible',timeout=15000)
        assert not page.locator('[data-erp-do="gov-branch-sync"]:visible').count()
        if os.environ.get('MRASIM_MATRIX_ONLY')!='1':
            navigate(page,'resources')
            page.get_by_text('قاعة الياسمين التجريبية',exact=False).first.wait_for(state='visible',timeout=15000)
        visible_end(page,out,ev,True,['login','org-policy','sync'],{})
        (out/'restart-visible.json').write_text(json.dumps({'passed':True,'portalPair':expected,'standaloneDisabled':True,'actualInstalledDataPersisted':True}),encoding='utf-8')
    finally:ctx.close();browser.close()
