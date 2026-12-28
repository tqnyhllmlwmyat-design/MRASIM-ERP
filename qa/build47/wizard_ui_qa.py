"""Tests the web wizard against a simulated native bridge; not a Windows installation test."""
from pathlib import Path
import json
import mimetypes
import os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2] / "src" / "public"
bridge = """
window.__commands=[];
window.chrome={webview:{
  addEventListener(name,handler){window.__nativeReply=handler;},
  postMessage(message){
    window.__commands.push(message);
    if(message.command==='provision'){
      window.__emitSetup=payload=>window.__nativeReply({data:{id:message.id,...payload}});
      return;
    }
    const data=message.command==='status'?(window.__status||{runtimeReady:true,configured:false,addresses:['127.0.0.1','192.168.1.4'],windows:'Windows QA mock',powershell:'5.1',freeBytes:10000000000}):
      {login_url:'http://127.0.0.1:43789/#/login?mode=staff',apk:'C:/QA/company.apk'};
    setTimeout(()=>window.__nativeReply({data:{id:message.id,ok:true,data}}),10);
  }
}};
"""

def serve(route):
    file=root/urlparse(route.request.url).path.lstrip('/')
    if file.is_file():
        route.fulfill(path=str(file),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
    else:
        route.fulfill(status=404,body='Not found')

with sync_playwright() as p:
    browser=p.chromium.launch()
    for width,height in [(1440,1000),(1024,697),(430,932)]:
        page=browser.new_page(viewport={"width":width,"height":height})
        page.add_init_script(bridge)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('**/*',serve)
        page.goto('http://127.0.0.1:43184/setup/index.html')
        page.locator('html[data-native-ready=true]').wait_for()
        assert page.locator('#stepper .step-item').count()==3
        next_button=page.locator('#btn-next')
        page.locator('#ip-trigger').click()
        page.locator('[data-ip-val="192.168.1.4"]').click()
        next_button.click()
        page.locator('input[name=name]').wait_for()
        page.locator('#btn-back').click()
        assert '192.168.1.4' in page.locator('#ip-trigger').inner_text()
        next_button.click()
        for field,value in {'name':'QA Organization','branch':'QA Branch','city':'Taiz','owner':'QA Owner','username':'qaowner','password':'QA-Wizard-Password-2026!','confirm':'Wrong-password-2026!'}.items():
            page.locator('input[name='+field+']').fill(value)
        for name in ('customers','suppliers'):
            checkbox=page.locator(f'input[name={name}]')
            if not checkbox.is_checked():
                page.locator(f'label.switch:has(input[name={name}]) .switch-track').click()
            assert checkbox.is_checked(), name
        next_button.click()
        page.locator('#error-banner').wait_for()
        page.locator('input[name=confirm]').fill('QA-Wizard-Password-2026!')
        next_button.click()
        assert page.locator('#stepper .step-item.active').count()==1
        next_button.click()
        bar=page.get_by_role('progressbar')
        bar.wait_for()
        page.evaluate("() => __emitSetup({stage:'database',progress:'QA database'})")
        assert int(bar.get_attribute('aria-valuenow'))>0
        page.evaluate("() => __emitSetup({ok:false,error:'Synthetic failure'})")
        page.locator('.phase-item[data-state=failed]').wait_for()
        next_button.click()
        page.wait_for_function("__commands.filter(x=>x.command==='provision').length===2")
        page.evaluate("() => { for(const stage of ['prepare','database','identity','server','android']) __emitSetup({stage,progress:'QA '+stage}) }")
        assert int(bar.get_attribute('aria-valuenow'))<100
        page.evaluate("() => __emitSetup({ok:true,data:{name:'QA Organization',branch:'QA Branch',login_url:'http://127.0.0.1:43789/#/login'}})")
        page.get_by_role('heading',name='اكتملت التهيئة بنجاح',exact=True).wait_for()
        assert bar.get_attribute('aria-valuenow')=='100'
        payload=page.evaluate("__commands.find(x=>x.command==='provision').payload")
        assert payload['ip']=='192.168.1.4' and payload['customers'] and payload['suppliers'] and payload['name']=='QA Organization'
        next_button.click()
        page.wait_for_function("__commands.at(-1).command==='open'")
        assert not errors,errors
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.close()
        print('PASS three-step wizard, retry, progress, native messages',width,height)
    browser.close()
