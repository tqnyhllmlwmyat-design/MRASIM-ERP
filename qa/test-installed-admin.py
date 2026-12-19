"""Render every exported admin route using the installed PHP/MySQL application."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

base='http://127.0.0.1:43789'
results=[]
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
        page.wait_for_function("document.querySelector('.erp-shell') || document.querySelector('.erp-sidebar')")
        routes=page.evaluate("async()=> (await import('/js/admin.js')).adminRoutes")
        for route in routes:
            page.evaluate('(route)=>location.hash="/"+route',route)
            page.wait_for_function('(name)=>import("/js/shared.js").then(m=>m.state.route.name===name)',arg=route)
            page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
            body=page.locator('#app').inner_text()
            assert 'تعذر فتح هذه الشاشة' not in body,(route,'render error')
            assert len(body.strip())>10,(route,'empty screen')
            assert not errors,(route,errors)
            results.append({'route':route,'viewport':[width,height],'rendered':True})
        page.close()
    browser.close()
report=Path(os.environ['MRASIM_ADMIN_UI_REPORT'])
report.write_text(json.dumps({'source':'installed PHP/MySQL','checks':results,'scope':'route rendering; financial API operations are tested separately'},ensure_ascii=False,indent=2),encoding='utf8')
print(f'PASS {len(results)} installed administration route/viewport checks')
