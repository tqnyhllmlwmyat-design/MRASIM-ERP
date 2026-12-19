"""Drive the already-installed Windows DesktopHost in-place while the desktop is recorded."""
import ctypes
import json
import os
from pathlib import Path
import secrets
import sys
import time
import urllib.request
from urllib.parse import urlsplit

from playwright.sync_api import Error as PlaywrightError, sync_playwright

port=9222
start=time.monotonic()
events=[]
def mark(label):
    events.append({"phase": label, "fromWizardSeconds": round(time.monotonic()-start, 2)})
    Path(sys.argv[1]).write_text(json.dumps({"phases": events}, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Journey: "+label, flush=True)

def urls():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=2) as response:
            return json.load(response)
    except (OSError, ValueError):
        return []

def has_target(host,path_prefix):
    return any(urlsplit(t.get("url","")).hostname==host and urlsplit(t.get("url","")).path.startswith(path_prefix) for t in urls())

def wait_target(host,path,timeout=150):
    stop=time.monotonic()+timeout
    while time.monotonic()<stop:
        if has_target(host,path): return
        time.sleep(.4)
    raise RuntimeError("Expected local WebView2 page did not open: "+host+path)

def page_for(browser,host,path):
    stop=time.monotonic()+45
    while time.monotonic()<stop:
        for ctx in browser.contexts:
            for page in ctx.pages:
                u=urlsplit(page.url)
                if u.hostname==host and u.path.startswith(path): return page
        time.sleep(.4)
    raise RuntimeError("No matching native WebView2 target")

def maximize():
    u=ctypes.windll.user32
    u.FindWindowW.argtypes=(ctypes.c_wchar_p,ctypes.c_wchar_p)
    u.FindWindowW.restype=ctypes.c_void_p
    hwnd=u.FindWindowW(None,"مراسيم")
    if hwnd:
        u.ShowWindowAsync(ctypes.c_void_p(hwnd),3)
        u.SetForegroundWindow(ctypes.c_void_p(hwnd))

def pause():
    time.sleep(2)

temporary="Mrasim-A7!"+secrets.token_hex(10)
new="Mrasim-B9!"+secrets.token_hex(10)
username="demoowner"
def login(page,password):
    form=page.locator('form[data-p-form="login"]')
    form.locator('input[name=email]').fill(username)
    form.locator('input[name=password]').fill(password)
    form.locator('button[type=submit]').click()

with sync_playwright() as p:
    wait_target("setup.mrasim.local","/setup/")
    endpoint=f"http://127.0.0.1:{port}"
    browser=p.chromium.connect_over_cdp(endpoint, timeout=12000)
    page=page_for(browser,"setup.mrasim.local","/setup/")
    maximize()
    page.locator("#install-next").click(timeout=30000)
    page.locator("#wizard input[name=kind]").first.wait_for(state="attached")
    mark("first-run wizard opened")
    page.locator('input[name=kind][value=INSTITUTION]').check(force=True)
    page.locator('input[name=mode][value=LOCAL]').check(force=True)
    pause()
    next_button=page.locator('button[type=submit][form=wizard]')
    next_button.click()
    ip=page.locator('select[name=ip]')
    ip.wait_for()
    if ip.locator('option[value="127.0.0.1"]').count() or '127.0.0.1' in ip.locator('option').all_text_contents():
        ip.select_option(label='127.0.0.1')
    mark("new institution and local server selected")
    pause()
    next_button.click()
    fields={"name":"مؤسسة مراسيم التجريبية","branch":"الفرع الرئيسي","city":"تعز",
            "owner":"مدير تجريبي","username":username,"password":temporary,"confirm":temporary}
    for name,value in fields.items():
        page.locator(f'input[name={name}]').fill(value)
        time.sleep(.32)
    mark("demo institution and owner filled")
    pause()
    next_button.click()
    page.get_by_role('heading',name='راجع الإعداد قبل التشغيل').wait_for()
    pause()
    next_button.click()
    page.get_by_role('heading',name='اكتملت التهيئة').wait_for(timeout=780000)
    mark("real institution provisioning completed")
    pause()
    try:
        next_button.click(no_wait_after=True)
    except PlaywrightError:
        # The wizard can close its own WebView as it launches the application.
        if not page.is_closed():
            raise
    wait_target("127.0.0.1","/",180)
    browser=p.chromium.connect_over_cdp(endpoint,timeout=12000)
    app=page_for(browser,"127.0.0.1","/")
    maximize()
    app.locator('form[data-p-form="login"]').wait_for(timeout=60000)
    mark("real owner login shown")
    pause()
    login(app,temporary)
    change=app.locator('form[data-p-form="password"]')
    change.wait_for(timeout=50000)
    change.locator('input[name=current_password]').fill(temporary)
    change.locator('input[name=password]').fill(new)
    change.locator('input[name=confirm_password]').fill(new)
    pause()
    change.locator('button[type=submit]').click()
    app.wait_for_function("""async()=>{const {state}=await import('/js/shared.js');
       return Boolean(state.session.staff && !state.session.mustChangePassword) ||
              Boolean(document.querySelector('form[data-p-form="login"]'));}""",timeout=45000)
    if app.locator('form[data-p-form="login"]').is_visible():
        login(app,new)
        app.wait_for_function("""async()=>{const {state}=await import('/js/shared.js');return Boolean(state.session.staff && !state.session.mustChangePassword);}""",timeout=45000)
    mark("owner password changed and owner authenticated")
    app.evaluate("location.hash='/overview'")
    app.wait_for_function("""async()=>{const {state}=await import('/js/shared.js');
      return state.route?.name==='overview' && state.session.staff &&
          Boolean(document.querySelector('.erp-shell')) && document.querySelector('#app').innerText.length>80;}""", timeout=45000)
    mark("real administration overview visible")
    time.sleep(5)
