"""Targeted actual visible mixed role supplement; synthetic disposable account, no hidden writes."""
import secrets
from evidence import visible_start,visible_end
from followup_contract import open_invite_form
from visible_navigation import navigate

def run(g,existing_supplier_password=None):
    owner,browser,base,out=[g[k] for k in ('page','browser','base','out')]
    route,click,form,choose,fill,submit,row,rs=[g[k] for k in ('route','click','wait_dialog','choose','fill','submit','row','rs')]
    pwd=existing_supplier_password or ('VideoMixed-'+secrets.token_hex(12)+'!')
    contexts=[];result={'accepted':False};added=None;stage='supplier-record'
    def session(tab):return tab.evaluate("async()=> (await import('/js/shared.js')).state.session")
    def new_tab():
        ctx=browser.new_context(viewport={'width':1440,'height':1000});contexts.append(ctx)
        tab=ctx.new_page();tab.bring_to_front();return ctx,tab
    def login(mode):
        ctx,tab=new_tab();tab.goto(base+'/#/login?mode=staff',wait_until='domcontentloaded')
        f=tab.locator('form[data-p-form=login]');f.wait_for(state='visible',timeout=30000)
        if mode=='supplier':tab.locator('a[href="#/login?mode=supplier"]:visible').first.click(timeout=12000)
        f.locator('[name=email]').fill('videosupplier');f.locator('[name=password]').fill(pwd);f.locator('[type=submit]').click()
        # Build41 deliberately defaults a mixed identity to its STAFF overview,
        # even when the supplier login option was selected. Switch through actual UI.
        tab.locator('.erp-shell').wait_for(state='visible',timeout=30000)
        if mode=='supplier':
            assert session(tab).get('staff') is True and session(tab).get('supplier') is True
            tab.locator('.erp-profile summary:visible').first.click(timeout=10000)
            tab.locator('a[href="#/profile"]:visible').first.click(timeout=10000)
            tab.locator('a[href="#/context"]:visible').first.click(timeout=10000)
            card=tab.locator('.p-workspace-card[href="#/supplier"]:visible')
            card.wait_for(state='visible',timeout=15000);card.click(timeout=10000)
            tab.locator('a[href="#/supplier-orders"]:visible').first.wait_for(state='visible',timeout=30000)
        return ctx,tab
    def set_enabled(value):
        owner.bring_to_front();route('policies');click('org-policy');f=form()
        f.locator('input[name=suppliers]').set_checked(value);submit(f)
        route('policies');click('org-policy');f=form()
        assert f.locator('input[name=suppliers]').is_checked()==value
        owner.locator('#dialog[open] .dialog-close').click()
    ev=visible_start(owner,out,'mixed-staff-supplier-policy-protection','portal-session')
    try:
        branch=row('branches','unit_code','DEMOB')
        if existing_supplier_password is None:
            route('suppliers');click('supplier-save');f=form()
            fill(f,'supplier_name','مورد اختبار الصلاحية المختلطة');fill(f,'supplier_code','VIDEOSUP')
            choose(f,'managing_unit_id',branch['id']);submit(f)
            sup=row('suppliers','supplier_code','VIDEOSUP')
            route('roles');click('role-save');f=form()
            fill(f,'label','دور المورد للاختبار');fill(f,'role_code','VIDEOSUPROLE')
            choose(f,'audience','SUPPLIER');choose(f,'scope_allowed','UNIT_ONLY');choose(f,'unit_kind_allowed','BRANCH')
            f.locator('input[name=permissions][value=portal]').check();submit(f)
            supplier_role=row('roles','role_code','VIDEOSUPROLE');assert supplier_role['state']=='ACTIVE'
            stage='supplier-invite'
            f=open_invite_form(owner,route,click,form)
            fill(f,'display_name','مستخدم المورد التجريبي');fill(f,'email','videosupplier')
            for name,value in [('unit_id',branch['id']),('role_id',supplier_role['id']),('supplier_id',sup['id']),('scope_mode','UNIT')]:choose(f,name,value)
            submit(f)
            link=owner.locator('.erp-copy-value');link.wait_for(state='visible',timeout=15000)
            url=link.input_value();assert 'token=' in url
            invited=next(x for x in rs('users') if str(x.get('email_normalized','')).startswith('videosupplier@'))
            assert invited['state']=='INVITED'
            stage='supplier-invite-acceptance'
            account_ctx,account_tab=new_tab();account_tab.goto(url,wait_until='domcontentloaded')
            f=account_tab.locator('form[data-p-form=invite]');f.wait_for(state='visible',timeout=30000)
            f.locator('[name=display_name]').fill('مستخدم المورد التجريبي')
            f.locator('[name=password]').fill(pwd);f.locator('[type=submit]').click()
            account_tab.locator('a[href="#/supplier-orders"]:visible').first.wait_for(state='visible',timeout=30000)
            assert session(account_tab).get('supplier') is True
            result['supplierInviteAccepted']=True
        else:
            # Reuse the actual supplier invitation/account already accepted in the
            # preceding full role journey. Verify the same active account via UI.
            stage='existing-supplier-account'
            invited=next(x for x in rs('users') if str(x.get('email_normalized','')).startswith('videosupplier@'))
            assert invited['state']=='ACTIVE'
            account_ctx,account_tab=new_tab();account_tab.goto(base+'/#/login?mode=staff',wait_until='domcontentloaded')
            account_tab.locator('a[href="#/login?mode=supplier"]:visible').first.click(timeout=12000)
            f=account_tab.locator('form[data-p-form=login]');f.wait_for(state='visible',timeout=30000)
            f.locator('[name=email]').fill('videosupplier');f.locator('[name=password]').fill(pwd);f.locator('[type=submit]').click()
            account_tab.locator('a[href="#/supplier-orders"]:visible').first.wait_for(state='visible',timeout=30000)
            assert session(account_tab).get('supplier') is True
            result['existingSupplierAccountVerified']=True
        owner.bring_to_front()
        stage='dedicated-active-staff-role'
        # New ACTIVE role rather than the previously archived DEMOREPORT fixture.
        route('roles');click('role-save');f=form()
        fill(f,'label','مراجع الصلاحية المختلطة');fill(f,'role_code','MIXEDREPORT')
        choose(f,'audience','STAFF');choose(f,'scope_allowed','UNIT_ONLY');choose(f,'unit_kind_allowed','BRANCH');choose(f,'state','ACTIVE')
        f.locator('input[name=permissions][value=reports]').check();submit(f)
        role=row('roles','role_code','MIXEDREPORT');assert role['state']=='ACTIVE' and role['audience']=='STAFF'
        account=row('users','id',invited['id']);assert account['state']=='ACTIVE'
        stage='assign-active-staff-grant'
        before={x['id'] for x in rs('grants')}
        route('grants');click('grant-save');f=form()
        for name,value in [('user_id',account['id']),('role_id',role['id']),('unit_id',branch['id']),('scope_mode','UNIT')]:choose(f,name,value)
        submit(f)
        added=next(x for x in rs('grants') if x['id'] not in before and x.get('user_id')==account['id'] and x.get('role_id')==role['id'])
        assert added['state']=='ACTIVE' and added['unit_id']==branch['id'] and not added.get('supplier_id')
        result['activeStaffGrantAssigned']=True
        stage='mixed-staff-and-supplier-login'
        _,mixed=login('staff')
        current=session(mixed);assert current.get('staff') is True and current.get('supplier') is True
        _,supplier=login('supplier');navigate(supplier,'supplier-orders')
        assert session(supplier).get('supplier') is True
        stage='disable-supplier-preserve-staff'
        set_enabled(False)
        mixed.bring_to_front();mixed.reload(wait_until='domcontentloaded',timeout=30000)
        mixed.locator('.erp-shell').wait_for(state='visible',timeout=30000)
        current=session(mixed);assert current.get('staff') is True and current.get('supplier') is False and current.get('user')
        assert not mixed.locator('a[href="#/supplier-orders"]:visible').count()
        mixed.screenshot(path=str(out/'mixed-staff-supplier-disabled.png'))
        result['staffSessionPreserved']=True;result['supplierAuthorityRemoved']=True
        # Prove actual visible context chooser no longer presents supplier workspace.
        mixed.locator('.erp-profile summary:visible').first.click(timeout=10000)
        mixed.locator('a[href="#/profile"]:visible').first.click(timeout=10000)
        mixed.locator('a[href="#/context"]:visible').first.click(timeout=10000)
        mixed.locator('.p-workspace-card[href="#/overview"]:visible').wait_for(state='visible',timeout=15000)
        assert not mixed.locator('.p-workspace-card[href="#/supplier"]:visible').count()
        mixed.screenshot(path=str(out/'mixed-context-supplier-card-hidden.png'))
        mixed.locator('.p-workspace-card[href="#/overview"]:visible').click();mixed.locator('.erp-shell').wait_for(state='visible',timeout=30000)
        result['supplierContextCardHidden']=True
        stage='existing-supplier-workspace-denied'
        supplier.bring_to_front();supplier.reload(wait_until='domcontentloaded',timeout=30000)
        # The same mixed identity may still hold STAFF authority: require the supplier
        # workspace visibly denied, not arbitrary logout of the legitimate STAFF role.
        supplier.locator('.p-empty:visible,form[data-p-form=login]:visible,.erp-shell:visible').first.wait_for(state='visible',timeout=30000)
        current=session(supplier);assert current.get('supplier') is not True and not supplier.locator('a[href="#/supplier-orders"]:visible').count()
        assert (supplier.locator('.erp-shell').is_visible() and current.get('staff') is True) or supplier.locator('form[data-p-form=login]').first.is_visible() or supplier.get_by_text('الدور المطلوب غير متاح لحسابك',exact=True).first.is_visible() or supplier.get_by_text('سجّل الدخول لفتح مساحة عملك',exact=True).first.is_visible(),'No actual visible denied workspace or legitimate staff redirect'
        supplier.screenshot(path=str(out/'mixed-supplier-portal-disabled.png'))
        result['existingSupplierWorkspaceDenied']=True
        stage='fresh-staff-login-while-supplier-disabled'
        _,fresh=login('staff');assert session(fresh).get('staff') is True and session(fresh).get('supplier') is False
        result['freshStaffLoginAllowed']=True
        stage='reenable-supplier-preserve-staff'
        set_enabled(True);mixed.bring_to_front();mixed.reload(wait_until='domcontentloaded',timeout=30000)
        mixed.locator('.erp-shell').wait_for(state='visible',timeout=30000)
        current=session(mixed);assert current.get('staff') is True and current.get('supplier') is True
        mixed.locator('.erp-profile summary:visible').first.click(timeout=10000)
        mixed.locator('a[href="#/profile"]:visible').first.click(timeout=10000)
        mixed.locator('a[href="#/context"]:visible').first.click(timeout=10000)
        mixed.locator('.p-workspace-card[href="#/supplier"]:visible').wait_for(state='visible',timeout=15000)
        mixed.screenshot(path=str(out/'mixed-context-supplier-card-restored.png'))
        result['supplierAuthorityRestored']=True
        stage='revoke-temporary-staff-grant'
        owner.bring_to_front();route('grants');click('grant-revoke',f'[data-id="{added["id"]}"]');submit()
        assert row('grants','id',added['id'])['state']=='REVOKED'
        result['temporaryStaffGrantRevoked']=True;added=None
        result['accepted']=True
        visible_end(owner,out,ev,True,['invite','visible-supplier-accept','role-save','grant-save','org-policy','visible-staff-login','reload','grant-revoke'],{})
    except Exception as e:
        result['reason']=type(e).__name__;result['failed_stage']=stage
        try:owner.screenshot(path=str(out/'mixed-role-owner-failure.png'),mask=[owner.locator('input[type=password],input[name=token],.erp-copy-value')])
        except Exception:pass
        visible_end(owner,out,ev,False,['visible-mixed-role-attempt'],{})
    finally:
        for ctx in contexts:
            try:ctx.close()
            except Exception:pass
        owner.bring_to_front()
        set_enabled(True)
        if added:
            route('grants');click('grant-revoke',f'[data-id="{added["id"]}"]');submit()
            assert row('grants','id',added['id'])['state']=='REVOKED'
    return result
