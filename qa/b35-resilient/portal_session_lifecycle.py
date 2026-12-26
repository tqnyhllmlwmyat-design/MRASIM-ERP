"""Actual portal sessions and account toggles. No direct requests."""
from visible_navigation import navigate
import time

def run_lifecycle(g,fixture,customer_password,supplier_password):
    owner,browser,base,out=g['page'],g['browser'],g['base'],g['out']
    report={'accepted':False,'roles':{}}
    g['report']['portalSessionLifecycle']=report
    contexts=[]
    def session(p):
        return p.evaluate("async()=> (await import('/js/shared.js')).state.session")
    def login(mode,user,password,expected=True):
        ctx=browser.new_context(viewport={'width':1440,'height':1000})
        contexts.append(ctx)
        tab=ctx.new_page();tab.goto(base+'/#/login?mode=staff',wait_until='domcontentloaded')
        form=tab.locator('form[data-p-form=login]').first
        form.wait_for(state='visible',timeout=30000)
        if expected:
            tab.locator(f'a[href="#/login?mode={mode}"]:visible').first.click(timeout=10000)
        else:
            assert not tab.locator(f'a[href="#/login?mode={mode}"]:visible').count()
        form.locator('[name=email]').fill(user);form.locator('[name=password]').fill(password)
        form.locator('[type=submit]').click()
        if expected:
            tab.locator(f'a[href="#/{mode if mode=="supplier" else "client"}-{"orders" if mode=="supplier" else "bookings"}"]:visible').first.wait_for(state='visible',timeout=30000)
            assert session(tab).get('user')
        else:
            # Visible denial is required, not merely the hidden link.
            tab.locator('[data-p-message]:not([hidden])').first.wait_for(state='visible',timeout=15000)
            assert not session(tab).get('user')
            tab.screenshot(path=str(out/f'{mode}-fresh-login-denied.png'),mask=[tab.locator('input[type=password]')])
        return ctx,tab
    def set_enabled(module,value):
        g['route']('policies');g['click']('org-policy');f=g['wait_dialog']()
        f.locator(f'input[name="{module}"]').set_checked(value)
        g['submit'](f)
        g['route']('policies');g['click']('org-policy');f=g['wait_dialog']()
        assert f.locator(f'input[name="{module}"]').is_checked()==value
        owner.locator('#dialog[open] .dialog-close').click()
    def protected_route(mode):
        return 'supplier-orders' if mode=='supplier' else 'client-bookings'
    def see_history(p,mode):
        navigate(p,protected_route(mode))
        p.locator('#app').wait_for(state='visible')
        key='workOrders' if mode=='supplier' else 'bookings'
        rid=fixture['order'] if mode=='supplier' else fixture['customerBooking']
        deadline=time.monotonic()+15
        while not p.evaluate("async ([k,id])=>(await import('/js/shared.js')).state.data[k].some(r=>r.id===id)",[key,rid]):
            if time.monotonic()>deadline:raise AssertionError('Historical record unavailable in own portal')
            p.wait_for_timeout(200)
    try:
        for mode,mod,user,pwd in [('customer','customers','videocustomer',customer_password),('supplier','suppliers','videosupplier',supplier_password)]:
            r={'accepted':False};report['roles'][mode]=r
            current,active=login(mode,user,pwd);see_history(active,mode)
            stale,untouched=login(mode,user,pwd);see_history(untouched,mode)
            stale.set_offline(True)
            set_enabled(mod,False);r['disabledPolicy']=True
            # Active session contacted while disabled must be denied. 
            active.reload(wait_until='domcontentloaded',timeout=30000)
            active.locator('form[data-p-form=login]').wait_for(state='visible',timeout=30000)
            assert not session(active).get('user');r['contactedSessionDenied']=True
            active.screenshot(path=str(out/f'{mode}-active-session-denied.png'))
            isolated,p=login(mode,user,pwd,expected=False);isolated.close();r['freshLoginDenied']=True
            set_enabled(mod,True);r['reenabledPolicy']=True
            # Prove freshly logged in account can see existing history after re-enable.
            restored,p=login(mode,user,pwd);see_history(p,mode);p.screenshot(path=str(out/f'{mode}-history-restored.png'))
            r['historyPreserved']=True;restored.close()
            # A session absent for the full disable/re-enable interval must not silently revive.
            stale.set_offline(False);untouched.reload(wait_until='domcontentloaded',timeout=30000)
            untouched.locator('#app').wait_for(state='visible',timeout=30000)
            # Wait until either a login form OR the protected workspace is visibly rendered.
            deadline=time.monotonic()+20
            while not untouched.locator('form[data-p-form=login]:visible').count() and not untouched.locator(f'a[href="#/{protected_route(mode)}"]:visible').count():
                if time.monotonic()>deadline:raise AssertionError('No rendered session state after reconnect')
                untouched.wait_for_timeout(200)
            r['staleSessionDeniedAfterReenable']=not bool(session(untouched).get('user'))
            untouched.screenshot(path=str(out/f'{mode}-stale-session-reconnect.png'))
            r['accepted']=all(r[k] is True for k in ('disabledPolicy','contactedSessionDenied','freshLoginDenied','reenabledPolicy','historyPreserved','staleSessionDeniedAfterReenable'))
            g['write']()
            stale.close();current.close()
        report['accepted']=len(report['roles'])==2 and all(r['accepted'] for r in report['roles'].values())
        return report
    finally:
        for ctx in contexts:
            try:ctx.close()
            except Exception:pass
