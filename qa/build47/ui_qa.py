import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    page=browser.new_page(viewport={"width":1440,"height":900})
    base=f"http://127.0.0.1:{os.environ['QA_HTTP']}"
    session=page.request.get(base+"/api.php?r=session").json()["data"]
    login=page.request.post(base+"/api.php?r=action",headers={"X-CSRF-Token":session["csrf"]},data={"action":"auth.login","data":{"email":"qaowner","password":os.environ["QA_OWNER_PASSWORD"]},"requestId":"ui-smoke-test-0001"})
    assert login.ok, login.text()
    errors=[]
    def capture_error(error):
        errors.append(str(error))
        print("BROWSER ERROR:",error,flush=True)
    page.on("pageerror",capture_error)
    page.goto(base+"/modular.php")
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
    assert not failures and not errors, {"screen_failures":failures,"browser_errors":errors}
    browser.close()
