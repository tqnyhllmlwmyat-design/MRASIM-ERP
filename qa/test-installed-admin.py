"""Render every exported admin route using the installed PHP/MySQL application."""
import json
import os
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

base='http://127.0.0.1:43789'
results=[]
report=Path(os.environ['MRASIM_ADMIN_UI_REPORT'])
screenshots=report.parent/'admin-screenshots'
screenshots.mkdir(parents=True,exist_ok=True)
def wait_for_route(page, route):
    deadline=time.monotonic()+15
    while page.evaluate('async()=> (await import("/js/shared.js")).state.route.name')!=route:
        if time.monotonic()>=deadline:
            raise AssertionError(('route did not become active',route,page.url))
        page.wait_for_timeout(25)
guest_results=[]
guest_screenshots=report.parent/'guest-screenshots'
guest_screenshots.mkdir(parents=True,exist_ok=True)

def capture_guest(browser, width, height):
    page=browser.new_page(viewport={'width':width,'height':height})
    routes=[(route, route, route) for route in (
        'home','branches','halls','packages','offers','favorites','guide')]
    routes += [('login-'+mode,'login?mode='+mode,'login')
               for mode in ('staff','customer','supplier')]
    try:
        for slug, location, route in routes:
            page.goto(base+'/#/'+location)
            wait_for_route(page, route)
            if route=='login':
                page.locator('form[data-p-form="login"]').wait_for(state='visible')
                assert page.url.endswith('/login?mode='+slug.split('-',1)[1]), (slug,page.url)
            page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
            body=page.locator('#app').inner_text()
            assert 'تعذر فتح هذه الشاشة' not in body and len(body.strip())>10, (slug,page.url)
            image=guest_screenshots/f'{width}x{height}-{slug}.png'
            page.screenshot(path=str(image),full_page=True)
            guest_results.append({'route':slug,'viewport':[width,height],
                                  'screenshot':str(image.relative_to(report.parent))})
    finally:
        page.close()

with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
    for width,height in [(1440,1000),(430,932)]:
        page=browser.new_page(viewport={'width':width,'height':height})
        errors=[]
        page.on('pageerror',lambda error: errors.append(str(error)))
        page.goto(base+'/#/login?mode=staff')
        page.locator('form[data-p-form="login"] input[name=email]').fill('qaowner')
        page.locator('form[data-p-form="login"] input[name=password]').fill(os.environ['QA_OWNER_PASSWORD'])
        page.locator('form[data-p-form="login"] button[type=submit]').click()
        page.locator('.erp-shell').wait_for(state='visible')
        routes=page.evaluate("async()=> (await import('/js/admin.js')).adminRoutes")
        for route in routes:
            page.evaluate('(route)=>location.hash="/"+route',route)
            wait_for_route(page,route)
            page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
            body=page.locator('#app').inner_text()
            assert 'تعذر فتح هذه الشاشة' not in body,(route,'render error')
            assert len(body.strip())>10,(route,'empty screen')
            assert not errors,(route,errors)
            # Capture the real installed application, never the JSON reference.
            # These images are review evidence, not a claim of pixel equivalence.
            image=screenshots/f'{width}x{height}-{route}.png'
            page.screenshot(path=str(image),full_page=True)
            results.append({'route':route,'viewport':[width,height],'rendered':True,
                            'screenshot':str(image.relative_to(report.parent))})
        page.close()
        capture_guest(browser, width, height)
    browser.close()
(report.parent/'installed-guest-routes.json').write_text(json.dumps({'source':'installed PHP/MySQL, anonymous browser context','checks':guest_results},ensure_ascii=False,indent=2),encoding='utf8')
print(f'PASS {len(guest_results)} installed public/login route and viewport checks')
report.write_text(json.dumps({'source':'installed PHP/MySQL','checks':results,'scope':'route rendering; financial API operations are tested separately'},ensure_ascii=False,indent=2),encoding='utf8')
print(f'PASS {len(results)} installed administration route/viewport checks')
