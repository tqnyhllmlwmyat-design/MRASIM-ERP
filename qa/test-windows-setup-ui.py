"""Tests the web wizard against a simulated native bridge; not a Windows installation test."""
from pathlib import Path
import json
import mimetypes
import os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / "src" / "public"
bridge = """
window.__commands=[];
window.chrome={webview:{
  addEventListener(name,handler){window.__nativeReply=handler;},
  postMessage(message){
    window.__commands.push(message);
    const data=message.command==='status'?(window.__status||{runtimeReady:true,configured:false,addresses:['127.0.0.1','192.168.1.4'],windows:'Windows QA mock',powershell:'5.1',freeBytes:10000000000}):
      {login_url:'http://127.0.0.1:43789/#/login?mode=staff',apk:'C:/QA/company.apk'};
    setTimeout(()=>window.__nativeReply({data:{id:message.id,ok:true,data}}),10);
  }
}};
"""
with sync_playwright() as p:
    browser=p.chromium.launch(**({'channel':'msedge'} if os.name=='nt' else {}),args=['--no-sandbox'])
    for width,height in [(1440,1000),(430,932)]:
        page=browser.new_page(viewport={"width":width,"height":height})
        page.add_init_script(bridge)
        errors=[]
        page.on('pageerror',lambda error: errors.append(str(error)))
        def serve(route):
            file=root/urlparse(route.request.url).path.lstrip('/')
            if file.is_file():
                route.fulfill(path=str(file),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
            else: route.fulfill(status=404,body='Not found')
        page.route('**/*',serve)
        page.goto('http://127.0.0.1:43184/setup/index.html')
        page.locator('#install-next').click()
        page.locator('#setup-app').wait_for(state='visible')
        page.locator('input[name=customers]').check()
        page.locator('button[form=wizard]').click()
        page.locator('select[name=ip]').select_option('192.168.1.4')
        page.locator('button[form=wizard]').click()
        page.locator('input[name=name]').fill('شركة القاعات للاختبار')
        page.locator('input[name=branch]').fill('الفرع الأول')
        page.locator('input[name=city]').fill('تعز')
        page.locator('input[name=owner]').fill('مالك الاختبار')
        page.locator('input[name=password]').fill('QA-Wizard-Password-2026!')
        page.locator('input[name=confirm]').fill('QA-Wizard-Password-2026!')
        page.locator('button[form=wizard]').click()
        assert page.locator('#title').inner_text()=='راجع الإعداد قبل التشغيل'
        page.locator('button[form=wizard]').click()
        page.get_by_role('heading',name='اكتملت التهيئة').wait_for()
        payload=page.evaluate('__commands.find(x=>x.command==="provision").payload')
        assert payload['ip']=='192.168.1.4' and payload['customers'] is True
        assert payload['kind']=='INSTITUTION' and payload['mode']=='LOCAL'
        assert payload['cloudNew'] is False
        assert payload['city']=='تعز'
        assert page.evaluate('localStorage.length')==0
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.locator('button[form=wizard]').click()
        assert page.evaluate('__commands.at(-1).command')=='open'
        assert not errors,errors
        page.close()
        print(json.dumps({'viewport':[width,height],'wizardFlow':'passed','bridge':'simulated'}))
    page=browser.new_page()
    page.add_init_script(bridge)
    page.route('**/*',serve)
    page.goto('http://127.0.0.1:43184/setup/index.html')
    page.evaluate("""window.__status={runtimeReady:true,configured:false,addresses:['127.0.0.1'],prior:{kind:'INSTITUTION',mode:'LOCAL',name:'منشأة محفوظة',branch:'فرع محفوظ',city:'تعز',owner:'المالك',username:'owner',customers:false,suppliers:false,logo:'private-logo.png'}}""")
    page.locator('#install-next').click()
    page.locator('#setup-app').wait_for(state='visible')
    assert not page.locator('input[name=kind]').first.is_enabled()
    page.locator('button[form=wizard]').click()
    page.locator('button[form=wizard]').click()
    assert page.locator('input[name=name]').input_value()=='منشأة محفوظة'
    assert not page.locator('input[name=name]').is_enabled()
    assert not page.locator('input[name=logoFile]').is_enabled()
    assert page.locator('input[name=password]').is_enabled()
    assert page.locator('input[name=password]').input_value()==''
    page.close()
    print('PASS resume retains identity and requests credentials again')
    browser.close()
