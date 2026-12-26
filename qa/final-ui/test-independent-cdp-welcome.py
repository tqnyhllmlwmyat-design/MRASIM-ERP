"""Engineering-only actual non-QA DesktopHost CDP attach to visible welcome.
No installer, bridge command, API call or business mutation.
"""
import json,os,sys,time,urllib.request
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,Error as PlaywrightError
port=int(sys.argv[1]);url=f"http://127.0.0.1:{port}";op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
end=time.monotonic()+50
with sync_playwright() as p:
    while time.monotonic()<end:
        try:
            with op.open(url+"/json/list",timeout=2) as r:items=json.load(r)
            if any(urlsplit(x.get("url","")).hostname=="setup.mrasim.local" and urlsplit(x.get("url","")).path=="/setup/index.html" for x in items):
                browser=p.chromium.connect_over_cdp(url,timeout=8000)
                pages=[pg for c in browser.contexts for pg in c.pages if urlsplit(pg.url).hostname=="setup.mrasim.local" and urlsplit(pg.url).path=="/setup/index.html"]
                assert len(pages)==1
                button=pages[0].locator("#install-next")
                button.wait_for(state="visible",timeout=10000)
                assert button.inner_text().strip()
                print("PASS ENGINEERING actual non-QA compiled DesktopHost CDP attached; visible native welcome control only (not installed final UI acceptance)",flush=True)
                sys.exit(0)
        except (OSError,ValueError,PlaywrightError):pass
        time.sleep(.3)
raise RuntimeError("Actual source non-QA WebView2 welcome CDP target unavailable")
