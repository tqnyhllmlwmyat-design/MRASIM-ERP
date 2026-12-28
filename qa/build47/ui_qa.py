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
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(base+"/modular.php")
    page.wait_for_function("window.MRASIM_SHELL && window.MRASIM_REGISTRY.listMountedScreens().length > 0")
    pages=page.evaluate("MRASIM_REGISTRY.WORKSPACES.flatMap(w=>w.sections.flatMap(s=>s.pages.map(p=>p.id)))")
    assert len(pages)==49, len(pages)
    handlers=page.evaluate("MRASIM_REGISTRY.listMountedScreens()")
    assert set(pages)<=set(handlers), sorted(set(pages)-set(handlers))
    for screen in pages:
        page.evaluate("(id)=>MRASIM_SHELL.navigate(id)",screen)
        assert page.evaluate("MRASIM.getState().pageId")==screen,screen
        print("MOUNT",screen,flush=True)
    page.set_viewport_size({"width":390,"height":844})
    page.wait_for_timeout(300)
    assert page.locator("body").evaluate("(el)=>el.scrollWidth<=window.innerWidth"),"mobile horizontal overflow"
    assert not errors,errors
    browser.close()
