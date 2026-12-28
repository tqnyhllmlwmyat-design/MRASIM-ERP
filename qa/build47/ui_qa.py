import os
import re
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

# Branch-config export is unavailable in the SQL web host; do not grant a
# synthetic capability merely to satisfy the navigation test.
RESTRICTED = {"app-builder-export"}

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    base = f"http://127.0.0.1:{os.environ['QA_HTTP']}"
    session = page.request.get(base + "/api.php?r=session").json()["data"]
    login = page.request.post(base + "/api.php?r=action",
        headers={"X-CSRF-Token": session["csrf"]},
        data={"action": "auth.login", "data": {"email": "qaowner", "password": os.environ["QA_OWNER_PASSWORD"]},
              "requestId": "ui-smoke-test-0001"})
    assert login.ok, login.text()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    Path("reports").mkdir(exist_ok=True)
    try:
        page.goto(base + "/modular.php")
        # DOM-driven readiness works with script-src 'self' (no unsafe-eval).
        expect(page.locator("#envSubLabel")).to_have_text(re.compile(r"(?:SQLite|MySQL) \(49/49\)"), timeout=15000)
        pages = page.evaluate("MRASIM_REGISTRY.WORKSPACES.flatMap(w=>w.sections.flatMap(s=>s.pages.map(p=>({id:p.id,title:p.title}))))")
        assert len(pages) == 49 and len({x["id"] for x in pages}) == 49, pages
        handlers = page.evaluate("MRASIM_REGISTRY.listMountedScreens()")
        assert {x["id"] for x in pages} <= set(handlers), "Missing registered handler"

        def open_directory():
            page.locator("#allScreensBtn").click()
            expect(page.locator("#allScreensModal")).to_be_visible()
            expect(page.locator("#dirModalBody .dir-card")).to_have_count(49)

        open_directory()
        blocked = set(page.locator("#dirModalBody .dir-card:disabled").evaluate_all("(cards)=>cards.map(c=>c.dataset.jumpPage)"))
        assert blocked == RESTRICTED, f"Unexpected access restrictions: {blocked}"
        print("RESTRICTED_NOT_FUNCTIONALLY_VERIFIED", sorted(blocked), flush=True)
        page.locator("#closeAllScreensBtn").click()

        for screen in pages:
            open_directory()
            card = page.locator(f"#dirModalBody [data-jump-page='{screen['id']}']")
            if screen["id"] in RESTRICTED:
                expect(card).to_be_disabled()
                page.locator("#closeAllScreensBtn").click()
                continue
            expect(card).to_be_enabled()
            card.click()
            expect(page.locator("#screenTitle")).to_have_text(screen["title"])
            expect(page.locator("#screenMount > *").first).to_be_visible()
            assert page.evaluate("MRASIM.getState().pageId") == screen["id"], screen["id"]
            print("VISIBLE_DESKTOP", screen["id"], flush=True)

        page.set_viewport_size({"width": 390, "height": 844})
        expect(page.locator("#mrasimMobDrawer")).to_be_attached()
        for screen in pages:
            if screen["id"] in RESTRICTED:
                continue
            open_directory()
            page.locator(f"#dirModalBody [data-jump-page='{screen['id']}']").click()
            expect(page.locator("#screenTitle")).to_have_text(screen["title"])
            expect(page.locator("#screenMount > *").first).to_be_visible()
            assert page.locator("body").evaluate("(el)=>el.scrollWidth<=window.innerWidth"), f"mobile horizontal overflow: {screen['id']}"
            print("VISIBLE_PHONE", screen["id"], flush=True)
        assert not errors, errors
        print("49 registered; 48 visible at each viewport; 1 restricted (not a full functional acceptance).", flush=True)
    except Exception:
        page.screenshot(path="reports/ui-failure.png", full_page=True)
        Path("reports/ui-page-errors.txt").write_text("\n".join(errors), encoding="utf-8")
        raise
    finally:
        browser.close()
