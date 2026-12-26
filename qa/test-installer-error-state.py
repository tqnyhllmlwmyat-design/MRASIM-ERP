"""Real public installer DOM; only host-message transport is simulated."""
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch()
    page=b.new_page()
    page.add_init_script("""window.__messages=[];window.__hostListener=null;Object.defineProperty(window,'chrome',{configurable:true,value:{webview:{addEventListener:(type,cb)=>window.__hostListener=cb,postMessage:m=>window.__messages.push(m)}}});window.__fromHost=m=>window.__hostListener({data:m});""")
    # Use real product markup and JS; local test server maps the actual public root.
    page.goto('http://127.0.0.1:43919/setup/install.html')
    def host(message): page.evaluate('m=>window.__fromHost(m)',message)
    def require(condition,label):
        assert condition,label
        print('PASS '+label)
    host(dict(kind='status',folder=r'C:\Program Files\MRASIM',windows='Windows QA',x64=True,freeBytes=10*1024**3))
    page.locator('#install').click()
    require(page.locator('#open').is_hidden(),'Open hidden during actual install attempt')
    host(dict(kind='complete',message='verified test completion'))
    require(page.locator('#open').is_visible(),'verified completion displays Open')
    page.locator('#open').click()
    host(dict(kind='error',message='تعذر التحقق من جاهزية التثبيت. أعد المحاولة.'))
    require(page.locator('#open').is_hidden(),'failed Open revalidation hides Open')
    require(page.locator('#install').is_visible() and page.locator('#install').is_enabled(),'failure exposes enabled retry')
    require(page.locator('#folder').is_enabled(),'failed attempt permits destination correction')
    require('تعذر' in page.locator('#control-status').inner_text(),'failure shown in actual public UI')
    page.locator('#install').click()
    require(page.locator('#open').is_hidden() and page.locator('#install').is_disabled(),'retry cannot expose stale Open')
    host(dict(kind='stage',stage='vc',state='RUNNING'))
    host(dict(kind='error',message='فشل تجهيز متطلبات Windows'))
    require(page.locator('[data-stage=vc]').get_attribute('data-state')=='FAILED','failed prerequisite visibly indicated')
    require(page.locator('#open').is_hidden(),'failed prerequisite cannot open wizard')
    page.locator('#install').click()
    for stage in ['files','vc','webview','php','mysql','caddy','jdk','android']:
        host(dict(kind='stage',stage=stage,state='DONE'))
    host(dict(kind='stage',stage='finish',state='RUNNING'))
    require('8 من 9' in page.locator('#stage-count').inner_text(),'only eight stages completed while strict final verification pending')
    host(dict(kind='error',message='تعذر التحقق من جاهزية التثبيت الحالي',stage='finish'))
    require(page.locator('[data-stage=finish]').get_attribute('data-state')=='FAILED','strict current marker failure visibly marks final verification failed')
    require('8 من 9' in page.locator('#stage-count').inner_text() and page.locator('#open').is_hidden() and page.locator('#install').is_enabled(),'invalid final marker never reports 9/9 or exposes Open; retry available')
    b.close()
