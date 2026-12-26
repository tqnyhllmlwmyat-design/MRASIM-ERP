"""Actual portal sessions and account toggles. No direct requests."""
from visible_navigation import navigate
import time
from evidence import visible_start,visible_end

def wait_stale_denial(page,session,protected_route,out,mode,phase='stale'):
    """Recognize only a genuine anonymous lock card or rendered login form.
    A logged-in forbidden-role page is not anonymous session revocation."""
    login=page.locator('form[data-p-form=login]:visible').first
    lock=page.locator('.p-empty').filter(has=page.get_by_text('سجّل الدخول لفتح مساحة عملك',exact=True)).first
    cta=lock.get_by_role('link',name='تسجيل الدخول',exact=True)
    deadline=time.monotonic()+25
    try:
        while True:
            if login.is_visible() or lock.is_visible():
                assert not session(page).get('user'),'Stale session still authenticated'
                assert not page.locator(f'a[href="#/{protected_route}"]:visible').count(),'Protected workspace navigation still available'
                page.screenshot(path=str(out/f'{mode}-{phase}-session-reconnect.png'))
                if lock.is_visible():
                    assert cta.is_visible(),'Anonymous lock card has no visible login CTA'
                    cta.click(timeout=10000)
                    login.wait_for(state='visible',timeout=15000)
                assert not session(page).get('user'),'Login page unexpectedly authenticated'
                return True
            if page.locator(f'a[href="#/{protected_route}"]:visible').count() and session(page).get('user'):
                raise AssertionError('Stale session regained protected workspace')
            if time.monotonic()>deadline:
                raise AssertionError('No rendered anonymous lock or login state after reconnect')
            page.wait_for_timeout(200)
    except Exception:
        page.screenshot(path=str(out/f'{mode}-{phase}-session-failure.png'))
        raise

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
        tab=ctx.new_page();tab.bring_to_front();tab.goto(base+'/#/login?mode=staff',wait_until='domcontentloaded')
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
        owner.bring_to_front();g['route']('policies');g['click']('org-policy');f=g['wait_dialog']()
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
    def mixed_staff_supplier():
        # Actual extra STAFF grant to the same already-created supplier user.
        owner.bring_to_front()
        ev=visible_start(owner,out,'mixed-staff-supplier-policy-protection','portal-session')
        account=next(u for u in g['rs']('users') if str(u.get('email_normalized','')).startswith('videosupplier@'))
        role=g['row']('roles','role_code','DEMOREPORT');branch=g['row']('branches','unit_code','DEMOB')
        before={x['id'] for x in g['rs']('grants')}
        g['route']('grants');g['click']('grant-save');f=g['wait_dialog']()
        for name,value in [('user_id',account['id']),('role_id',role['id']),('unit_id',branch['id']),('scope_mode','UNIT')]:
            g['choose'](f,name,value)
        g['submit'](f)
        added=next(x for x in g['rs']('grants') if x['id'] not in before and x.get('user_id')==account['id'] and x.get('role_id')==role['id'])
        def staff_login():
            ctx=browser.new_context(viewport={'width':1440,'height':1000})
            contexts.append(ctx);tab=ctx.new_page();tab.bring_to_front()
            tab.goto(base+'/#/login?mode=staff',wait_until='domcontentloaded')
            form=tab.locator('form[data-p-form=login]');form.wait_for(state='visible',timeout=30000)
            form.locator('[name=email]').fill('videosupplier');form.locator('[name=password]').fill(supplier_password);form.locator('[type=submit]').click()
            tab.locator('.erp-shell').wait_for(state='visible',timeout=30000)
            assert session(tab).get('staff') is True
            return ctx,tab
        result={'accepted':False}
        try:
            mixed_ctx,mixed=staff_login()
            assert session(mixed).get('supplier') is True,'Both audiences not present before toggle'
            set_enabled('suppliers',False)
            mixed.bring_to_front();mixed.reload(wait_until='domcontentloaded',timeout=30000)
            mixed.locator('.erp-shell').wait_for(state='visible',timeout=30000)
            current=session(mixed)
            assert current.get('staff') is True and current.get('supplier') is False and current.get('user'),'Mixed STAFF authority must survive supplier disable'
            assert not mixed.locator('a[href="#/supplier-orders"]:visible').count()
            mixed.screenshot(path=str(out/'mixed-staff-supplier-disabled.png'))
            fresh_ctx,fresh=staff_login();assert session(fresh).get('supplier') is False;fresh_ctx.close()
            result.update({'staffSessionPreserved':True,'supplierAuthorityRemoved':True,'freshStaffLoginAllowed':True})
            set_enabled('suppliers',True)
            mixed.bring_to_front();mixed.reload(wait_until='domcontentloaded',timeout=30000);mixed.locator('.erp-shell').wait_for(state='visible',timeout=30000)
            assert session(mixed).get('staff') is True and session(mixed).get('supplier') is True
            result.update({'supplierAuthorityRestored':True,'accepted':True})
            visible_end(mixed,out,ev,True,['grant-save','org-policy','visible-staff-login','reload'],{})
            mixed_ctx.close()
        finally:
            owner.bring_to_front()
            set_enabled('suppliers',True)
            g['route']('grants');g['click']('grant-revoke',f'[data-id="{added["id"]}"]');g['submit']()
            assert g['row']('grants','id',added['id'])['state']=='REVOKED'
        return result
    try:
        for mode,mod,user,pwd in [('customer','customers','videocustomer',customer_password),('supplier','suppliers','videosupplier',supplier_password)]:
            r={'accepted':False};report['roles'][mode]=r
            role_context_start=len(contexts)
            try:
                current,active=login(mode,user,pwd);see_history(active,mode)
                stale,untouched=login(mode,user,pwd);see_history(untouched,mode)
                other_mode='supplier' if mode=='customer' else 'customer'
                other_user='videosupplier' if mode=='customer' else 'videocustomer'
                other_pwd=supplier_password if mode=='customer' else customer_password
                other,unaffected=login(other_mode,other_user,other_pwd)
                see_history(unaffected,other_mode)
                ev=visible_start(active,out,mode+'-disable-existing-offline-session','portal-session')
                ev_stale=visible_start(untouched,out,mode+'-offline-stale-reconnect','portal-session')
                stale.set_offline(True)
                set_enabled(mod,False);r['disabledPolicy']=True
                # Active session contacted while disabled must be denied. 
                active.bring_to_front();active.reload(wait_until='domcontentloaded',timeout=30000)
                r['contactedSessionDenied']=wait_stale_denial(active,session,protected_route(mode),out,mode,'active')
                visible_end(active,out,ev,True,['org-policy','reload'],{})
                active.screenshot(path=str(out/f'{mode}-active-session-denied.png'))
                ev_fresh=visible_start(owner,out,mode+'-fresh-login-denied','portal-session')
                isolated,p=login(mode,user,pwd,expected=False);r['freshLoginDenied']=True
                visible_end(p,out,ev_fresh,True,['login'],{});isolated.close()
                ev_other=visible_start(owner,out,other_mode+'-unaffected','portal-session')
                unaffected.bring_to_front();unaffected.reload(wait_until='domcontentloaded',timeout=30000);see_history(unaffected,other_mode)
                assert session(unaffected).get('user');r['otherPortalUnaffected']=True;visible_end(unaffected,out,ev_other,True,['reload','visible-history'],{})
                assert owner.locator('.erp-shell').is_visible() and session(owner).get('staff');r['staffUnaffected']=True
                ev=visible_start(owner,out,mode+'-reenable-offline-session','portal-session')
                set_enabled(mod,True);r['reenabledPolicy']=True
                # Prove freshly logged in account can see existing history after re-enable.
                ev_history=visible_start(owner,out,mode+'-reenable-fresh-history','portal-session')
                restored,p=login(mode,user,pwd);see_history(p,mode);p.screenshot(path=str(out/f'{mode}-history-restored.png'))
                r['historyPreserved']=True;visible_end(p,out,ev_history,True,['login','visible-history'],{});restored.close()
                # A session absent for the full disable/re-enable interval must not silently revive.
                stale.set_offline(False);untouched.bring_to_front();untouched.reload(wait_until='domcontentloaded',timeout=30000)
                untouched.locator('#app').wait_for(state='visible',timeout=30000)
                r['staleSessionDeniedAfterReenable']=wait_stale_denial(untouched,session,protected_route(mode),out,mode)
                visible_end(untouched,out,ev,r['staleSessionDeniedAfterReenable'],['org-policy','reconnect'],{})
                visible_end(untouched,out,ev_stale,r['staleSessionDeniedAfterReenable'],['os-network-toggle','org-policy','reconnect'],{})
                other.close()
                r['accepted']=all(r[k] is True for k in ('disabledPolicy','contactedSessionDenied','freshLoginDenied','reenabledPolicy','historyPreserved','staleSessionDeniedAfterReenable','otherPortalUnaffected','staffUnaffected'))
                g['write']()
                stale.close();current.close()
            except Exception as exc:
                r['reason']=type(exc).__name__+': '+str(exc)[:220]
                g['write']()
            finally:
                # Restore only via actual owner UI; failure is not silently accepted.
                if r.get('reenabledPolicy') is not True:
                    set_enabled(mod,True)
                for ctx in contexts[role_context_start:]:
                    try:ctx.close()
                    except Exception:pass
        report['mixedRoleUI']=mixed_staff_supplier();report['accepted']=len(report['roles'])==2 and all(r['accepted'] for r in report['roles'].values()) and report['mixedRoleUI']['accepted'] is True
        return report
    finally:
        for ctx in contexts:
            try:ctx.close()
            except Exception:pass
