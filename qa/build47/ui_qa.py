import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    context=browser.new_context(viewport={"width":1440,"height":900})
    page=context.new_page()
    base=f"http://127.0.0.1:{os.environ['QA_HTTP']}"
    errors=[]
    def capture_error(error):
        errors.append(str(error))
        print("BROWSER ERROR:",error,flush=True)
    page.on("pageerror",capture_error)
    page.goto(base+"/index.php#/login?mode=staff&next=modular")
    form=page.locator('[data-p-form="login"]')
    form.locator('input[name=email]').fill('qaowner')
    form.locator('input[name=password]').fill(os.environ["QA_OWNER_PASSWORD"])
    form.locator('button[type=submit]').click()
    # Let the login handler complete its state fetch and native route transition.
    # Navigating on the first concurrent session response cancels the login sequence.
    page.wait_for_url("**/modular.php",timeout=30000)
    page.locator("#appShell[data-sql-ready=true]").wait_for(state="visible",timeout=30000)
    # Reopen the regular shortcut while already authenticated. Both fresh and retained
    # sessions must reach the same modular UI without racing a second navigation.
    page.goto(base+"/index.php#/login?mode=staff&next=modular",wait_until="domcontentloaded")
    page.wait_for_url("**/modular.php",timeout=30000)
    page.locator("#appShell[data-sql-ready=true]").wait_for(state="visible",timeout=30000)
    pages=page.evaluate("MRASIM_REGISTRY.WORKSPACES.flatMap(w=>w.sections.flatMap(s=>s.pages.map(p=>p.id)))")
    assert len(pages)==49, len(pages)
    handlers=page.evaluate("MRASIM_REGISTRY.listMountedScreens()")
    assert set(pages)<=set(handlers), sorted(set(pages)-set(handlers))
    failures=[]
    group=os.environ.get("QA_VIEWPORT_GROUP","all")
    if group in ("desktop","all"):
        for screen in pages:
            print("OPEN",screen,flush=True)
            try:
                page.evaluate("(id)=>MRASIM_SHELL.navigate(id)",screen)
                assert page.evaluate("MRASIM.getState().pageId")==screen,screen
                assert page.locator("#screenMount").evaluate("(el)=>el.childElementCount > 0"),f"Empty screen: {screen}"
                if screen=="app-builder-export":
                    assert page.locator("[data-export-unavailable=true]").is_visible()
                    assert page.locator("a[href='./index.php#/sync']").is_visible()
                    assert not page.locator("[data-m6c-build]").count()
                print("MOUNT",screen,flush=True)
            except Exception as e:
                failures.append(f"{screen}: {e}")
                print("SCREEN FAILURE",screen,str(e),flush=True)
    if group in ("mobile","all"):
        page.set_viewport_size({"width":390,"height":844})
        page.wait_for_timeout(300)
        try:
            assert page.locator("#mrasimMobBottomNav").is_visible()
            page.locator("[data-tab-key=bookings]").click()
            assert page.evaluate("MRASIM.getState().pageId")=="bookings-list"
            page.locator("[data-tab-key=menu]").click()
            assert page.locator("#mrasimMobDrawer").is_visible()
            page.locator("#mrasimMobDrawer .mrasim-mob-drawer-btn").nth(1).click()
            assert page.evaluate("MRASIM.getState().pageId")=="catalog-overview"
        except Exception as e:
            failures.append(f"mobile navigation: {e}")
            print("MOBILE NAV FAILURE",str(e),flush=True)
        for screen in pages:
            try:
                page.evaluate("(id)=>MRASIM_SHELL.navigate(id)",screen)
                assert page.evaluate("MRASIM.getState().pageId")==screen
                assert page.locator("#screenMount").evaluate("(el)=>el.childElementCount>0")
                sizes=page.evaluate("() => ({body:document.body.scrollWidth,root:document.documentElement.scrollWidth,width:window.innerWidth})")
                if sizes["body"]>sizes["width"] or sizes["root"]>sizes["width"]:
                    offenders=page.evaluate("""() => [...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left < -1 || r.right > innerWidth+1)&&getComputedStyle(e).visibility==='visible'}).slice(0,12).map(e=>({tag:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'',width:Math.round(e.getBoundingClientRect().width)}))""")
                    raise AssertionError(f"mobile horizontal overflow {sizes}; {offenders}")
                print("MOBILE MOUNT",screen,flush=True)
            except Exception as e:
                failures.append(f"mobile {screen}: {e}")
                print("MOBILE SCREEN FAILURE",screen,str(e),flush=True)
    # Check real native dialog lifecycle on each SQL backend and viewport.
    # Closed dialogs must never paint or consume clicks, including after dismissal.
    page.evaluate("()=>MRASIM_SHELL.navigate('system-health')")
    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
    page.evaluate("()=>MRASIM_SHELL.navigate('halls')")
    page.wait_for_function("window.scrollY <= 1")
    assert page.evaluate("""() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
        >= document.querySelector('.topbar').getBoundingClientRect().height""")
    dialog_cases = [
        ("#payment48Launch", "#mrasim-pay-modal", "button"),
        ("#recovery48Launch", "dialog.recovery48-dialog", "escape"),
    ]
    for launch_selector, dialog_selector, close_method in dialog_cases:
        print("DIALOG LIFECYCLE", dialog_selector, flush=True)
        dialog = page.locator(dialog_selector)
        dialog.wait_for(state="attached")
        assert dialog.count() == 1
        assert dialog.evaluate("(el) => !el.open && getComputedStyle(el).display === 'none'")
        if page.locator("#mobileMenuBtn").is_visible():
            if not page.locator("#appShell").evaluate("(el) => el.classList.contains('is-mobile-open')"):
                page.locator("#mobileMenuBtn").click()
        page.locator(launch_selector).click()
        dialog.wait_for(state="visible")
        assert dialog.evaluate("(el) => el.open && el.matches(':modal')")
        if close_method == "escape":
            page.keyboard.press("Escape")
        else:
            dialog.locator("[data-close]").click()
        dialog.wait_for(state="hidden")
        assert dialog.evaluate("(el) => !el.open && getComputedStyle(el).display === 'none'")
        # Close any underlying mobile navigation through the normal screen route.
        page.evaluate("()=>MRASIM_SHELL.navigate('halls')")
    assert page.locator("dialog[open]").count() == 0

    # Use real buttons and form inputs (not direct command/API mutation).
    page.get_by_role("button",name="+ إضافة قاعة رئيسية",exact=True).click()
    page.locator("#ci_name").fill("QA Visible Hall")
    page.locator("#ci_code").fill("QA-VISIBLE-HALL")
    page.locator("#m2aMSave").click()
    page.locator("#m2aListTbody").get_by_text("QA Visible Hall",exact=True).wait_for(timeout=15000)
    page.locator("#m2aListSearch").fill("impossible-search-qa")
    assert page.locator("#m2aListTbody").get_by_text("QA Visible Hall",exact=True).count()==0
    page.locator("#m2aListSearch").fill("QA Visible Hall")
    page.locator("#m2aListTbody").get_by_text("QA Visible Hall",exact=True).wait_for()
    trigger=page.locator("#screenMount .cf-trigger-btn").first
    trigger.wait_for()
    trigger.click()
    page.locator("#screenMount .cf-popover.is-open").wait_for()
    page.locator("#m2aListFilter2 .m2a-select-trigger").click()
    page.locator("#m2aListFilter2 .m2a-select-opt").first.click()
    page.keyboard.press("Escape")
    assert not page.locator("#screenMount .cf-popover.is-open").count()
    page.reload()
    page.locator("#appShell[data-sql-ready=true]").wait_for()
    page.evaluate("()=>MRASIM_SHELL.navigate('halls')")
    page.locator("#m2aListTbody").get_by_text("QA Visible Hall",exact=True).wait_for()
    hall=page.locator("#m2aListTbody tr").filter(has_text="QA Visible Hall")
    hall.locator("[data-lk]").click()
    page.locator("#m2aKebabFloat").get_by_text("تعديل البيانات",exact=True).click()
    page.locator("#ci_name").fill("QA Updated Hall")
    page.locator("#m2aMSave").click()
    page.locator("#m2aListTbody").get_by_text("QA Updated Hall",exact=True).wait_for()
    page.reload()
    page.locator("#appShell[data-sql-ready=true]").wait_for()
    page.evaluate("()=>MRASIM_SHELL.navigate('halls')")
    page.locator("#m2aListTbody").get_by_text("QA Updated Hall",exact=True).wait_for()
    page.evaluate("()=>MRASIM_SHELL.navigate('customers')")
    page.locator("#m3dAddCustBtn").click()
    page.locator("#m3dName").fill("QA Visible Customer")
    page.locator("#m3dPhone").fill("+967770000001")
    page.locator("#m3dNotes").fill("UI acceptance fixture")
    page.get_by_role("button",name="إضافة العميل",exact=True).click()
    page.locator("#screenMount").get_by_text("QA Visible Customer",exact=True).wait_for(timeout=15000)
    page.reload()
    page.locator("#appShell[data-sql-ready=true]").wait_for()
    page.evaluate("()=>MRASIM_SHELL.navigate('customers')")
    page.locator("#screenMount").get_by_text("QA Visible Customer",exact=True).wait_for(timeout=15000)
    customer=page.locator("#screenMount tr").filter(has_text="QA Visible Customer")
    customer.locator("[data-cust-kebab]").click()
    page.get_by_text("تعديل البيانات",exact=True).click()
    page.locator("#m3dName").fill("QA Updated Customer")
    page.get_by_role("button",name="حفظ التعديلات",exact=True).click()
    page.locator("#screenMount").get_by_text("QA Updated Customer",exact=True).wait_for(timeout=15000)
    page.reload()
    page.locator("#appShell[data-sql-ready=true]").wait_for()
    page.evaluate("()=>MRASIM_SHELL.navigate('customers')")
    page.locator("#screenMount").get_by_text("QA Updated Customer",exact=True).wait_for(timeout=15000)
    # T01, T35/T42 subset: actual administration form, acknowledged save,
    # immediate KPI/render, navigation/reload, and a separate same-server tab.
    page.evaluate("()=>MRASIM_SHELL.navigate('org-settings')")
    mode=page.locator("#org_deposit_mode_mount")
    mode.locator(".m1a-select-trigger").click()
    mode.locator(".m1a-select-opt").filter(has_text="نسبة مئوية").click()
    for percent in (15,40,0):
        page.locator("#org_deposit_percent").fill(str(percent))
        with page.expect_response(lambda response: "r=modular-sync" in response.url and response.request.method=="POST") as save:
            page.locator("#org_save_btn").click()
        assert save.value.ok, "org policy save failed"
        payload=save.value.json()["data"]["organization"]
        assert float(payload["booking_policy"]["deposit_value"])==percent
        page.wait_for_function("(v)=>Number(document.querySelector('#org_deposit_percent')?.value)===v && MRASIM.db.get('org_units').some(x=>x.unit_kind==='ORG'&&Number(x.booking_policy.deposit_value)===v)",arg=percent)
        page.evaluate("()=>MRASIM_SHELL.navigate('halls')")
        page.evaluate("()=>MRASIM_SHELL.navigate('org-settings')")
        assert float(page.locator("#org_deposit_percent").input_value())==percent
        page.reload()
        page.locator("#appShell[data-sql-ready=true]").wait_for()
        page.evaluate("()=>MRASIM_SHELL.navigate('org-settings')")
        assert float(page.locator("#org_deposit_percent").input_value())==percent
    mirror=context.new_page()
    mirror.set_viewport_size({"width":390,"height":844})
    mirror.goto(base+"/modular.php")
    mirror.locator("#appShell[data-sql-ready=true]").wait_for()
    mirror.evaluate("()=>MRASIM_SHELL.navigate('org-settings')")
    assert float(mirror.locator("#org_deposit_percent").input_value())==0
    # Keep the second interface open while the first changes the type and amount.
    page.bring_to_front()
    page.locator("#org_deposit_mode_mount .m1a-select-trigger").click()
    page.locator("#org_deposit_mode_mount .m1a-select-opt").filter(has_text="مبلغ ثابت").click()
    page.locator("#org_deposit_percent").fill("1200")
    with page.expect_response(lambda response: "r=modular-sync" in response.url and response.request.method=="POST") as fixed_save:
        page.locator("#org_save_btn").click()
    fixed_data=fixed_save.value.json()
    assert fixed_save.value.ok and fixed_data["ok"], fixed_data
    policy=fixed_data["data"]["organization"]["booking_policy"]
    assert policy["deposit_mode"]=="FIXED" and float(policy["deposit_value"])==1200, policy
    page.wait_for_function("()=>MRASIM.db.get('org_units').some(x=>x.unit_kind==='ORG'&&x.booking_policy.deposit_mode==='FIXED'&&Number(x.booking_policy.deposit_value)===1200)")
    # Wait for the actual form transaction, not just the optimistic committed
    # snapshot, before typing into the next edit.
    page.wait_for_function("()=>!document.querySelector('#org_save_btn')?.disabled && document.querySelector('#org_reset_btn')?.disabled")
    # An unrelated identity edit must not convert FIXED back to PERCENT.
    page.locator("#org_display_name").fill("QA Updated Organization")
    page.locator("#org_phone").fill("+967777000009")
    page.locator("#org_email").fill("updated@example.invalid")
    page.locator("#org_address").fill("QA Updated Address")
    with page.expect_response(lambda response: "r=modular-sync" in response.url and response.request.method=="POST") as identity_save:
        page.locator("#org_save_btn").click()
    identity_data=identity_save.value.json()
    assert identity_save.value.ok and identity_data["ok"], identity_data
    committed=identity_data["data"]["organization"]
    assert committed["display_name"]=="QA Updated Organization", committed["display_name"]
    assert committed["booking_policy"]["deposit_mode"]=="FIXED" and float(committed["booking_policy"]["deposit_value"])==1200, committed["booking_policy"]
    assert committed["public_contact"]["phone"]=="+967777000009"
    assert committed["public_contact"]["email"]=="updated@example.invalid"
    assert committed["public_contact"]["address"]=="QA Updated Address"
    page.wait_for_function("()=>MRASIM.db.get('org_units').some(x=>x.unit_kind==='ORG'&&x.display_name==='QA Updated Organization'&&x.booking_policy.deposit_mode==='FIXED'&&Number(x.booking_policy.deposit_value)===1200)")
    page.wait_for_function("()=>!document.querySelector('#org_save_btn')?.disabled && document.querySelector('#org_reset_btn')?.disabled")
    mirror.bring_to_front()
    mirror.wait_for_function("()=>document.querySelector('#org_display_name')?.value==='QA Updated Organization'&&Number(document.querySelector('#org_deposit_percent')?.value)===1200",timeout=40000)
    assert mirror.locator("#org_phone").input_value()=="+967777000009"
    assert mirror.locator("#org_email").input_value()=="updated@example.invalid"
    assert mirror.locator("#org_address").input_value()=="QA Updated Address"
    mirror.reload()
    mirror.locator("#appShell[data-sql-ready=true]").wait_for()
    mirror.evaluate("()=>MRASIM_SHELL.navigate('org-settings')")
    assert float(mirror.locator("#org_deposit_percent").input_value())==1200
    mirror.close()
    assert not failures and not errors, {"screen_failures":failures,"browser_errors":errors}
    browser.close()
