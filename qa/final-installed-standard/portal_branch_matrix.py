"""GUI-only case matrix. Central branches are not independent server replicas."""
import os
from pathlib import Path
from visible_navigation import navigate
from evidence import visible_start,visible_end

def run_matrix(g):
    page,browser=g['page'],g['browser']
    initial=os.environ['MRASIM_PORTAL_MATRIX']
    assert initial in ('00','01','10','11')
    report={'initial':initial,'states':[],'centralBranches':False,'accepted':False}
    g['report']['portalBranchMatrix']=report
    def verify_pair(pair):
        ev=visible_start(page,g['out'],'portal '+pair,'portal-matrix')
        g['route']('policies')
        g['click']('org-policy')
        f=g['wait_dialog']()
        for name,flag in zip(('customers','suppliers'),pair):
            assert f.locator(f'input[name="{name}"]').is_checked()==(flag=='1'),f'Persisted policy checkbox {name}'
        page.locator('#dialog[open] .dialog-close').click()
        guest=browser.new_context(viewport={'width':1440,'height':1000})
        try:
            p=guest.new_page()
            # Genuine staff entry point; discover alternate modes through visible links.
            p.goto(g['base']+'/#/login?mode=staff',wait_until='domcontentloaded')
            p.locator('form[data-p-form=login]').wait_for(state='visible',timeout=30000)
            for name,flag in zip(('customer','supplier'),pair):
                sel=f'a[href="#/login?mode={name}"]:visible'
                link=p.locator(sel).first
                assert link.is_visible()==(flag=='1'),f'Guest link {name} expected {flag}'
                if flag=='1':
                    link.click()
                    p.wait_for_url(f'**/#/login?mode={name}')
                    p.locator('form[data-p-form=login]').wait_for(state='visible')
                    p.screenshot(path=str(g['out']/f'{len(report["states"])}-{name}-enabled.png'))
                    p.locator('a[href="#/login?mode=staff"]:visible').first.click()
                    p.wait_for_url('**/#/login?mode=staff')
            p.screenshot(path=str(g['out']/f'{len(report["states"])}-guest-{pair}.png'))
            visible_end(p,g['out'],ev,True,['org-policy'],{})
        finally:guest.close()
        report['states'].append({'pair':pair,'policyPersisted':True,'visibleGuestLinksAndForms':True})
        g['write']()
    def set_pair(pair):
        g['route']('policies');g['click']('org-policy');f=g['wait_dialog']()
        for name,flag in zip(('customers','suppliers'),pair):
            f.locator(f'input[name="{name}"]').set_checked(flag=='1')
        g['submit'](f)
        page.reload(wait_until='domcontentloaded',timeout=30000)
        page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
    verify_pair(initial)
    # Gray-code toggle sequence changes exactly one module in each transition.
    cycle=['00','01','11','10']
    start=cycle.index(initial)
    for i in range(1,5):
        pair=cycle[(start+i)%4];set_pair(pair);verify_pair(pair)
    # Explicitly demonstrate central branches using actual UI form submissions.
    g['branch_demo']()
    g['route']('branch-edit');g['click']('branch-save');f=g['wait_dialog']()
    g['fill'](f,'display_name','الفرع الاختباري الثالث');g['fill'](f,'unit_code','DEMOC');g['submit'](f)
    g['route']('branches-tree')
    for title in ('الفرع الرئيسي','فرع الياسمين - الإدارة','الفرع الاختباري الثالث'):
        page.locator('.erp-tree-row').filter(has_text=title).wait_for(state='visible',timeout=10000)
    page.screenshot(path=str(g['out']/'central-three-branches.png'),full_page=True)
    report['centralBranches']=True
    report['accepted']=len(report['states'])==5
    return report

def initial_pair(g,pair):
    page,browser=g['page'],g['browser'];g['route']('policies');g['click']('org-policy');f=g['wait_dialog']()
    for name,flag in zip(('customers','suppliers'),pair):
        assert f.locator(f'input[name="{name}"]').is_checked()==(flag=='1')
    page.screenshot(path=str(g['out']/'initial-portal-policy.png'))
    page.locator('#dialog[open] .dialog-close').click()
    guest=browser.new_context(viewport={'width':1440,'height':1000})
    try:
        p=guest.new_page();p.goto(g['base']+'/#/login?mode=staff',wait_until='domcontentloaded')
        p.locator('form[data-p-form=login]').wait_for(state='visible',timeout=30000)
        for name,flag in zip(('customer','supplier'),pair):
            assert p.locator(f'a[href="#/login?mode={name}"]:visible').first.is_visible()==(flag=='1')
        p.screenshot(path=str(g['out']/'initial-portal-guest.png'))
    finally:guest.close()
    g['route']('sync')
    panel=page.locator('[data-branch-sync-status]');panel.wait_for(state='visible',timeout=20000)
    panel.get_by_text('المزامنة المستقلة بين الخوادم غير مفعّلة',exact=True).wait_for(state='visible',timeout=15000)
    assert not page.locator('[data-erp-do="gov-branch-sync"]:visible').count()
    page.screenshot(path=str(g['out']/'standalone-sync.png'))
    g['report']['initialPortalPolicy']=pair;g['report']['standaloneSyncInactive']=True;g['write']()
