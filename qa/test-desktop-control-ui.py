"""Installer/control UI interaction tests with simulated native replies; native engine tested separately."""
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]/'src/public'
output=Path('reports/desktop-ui');output.mkdir(parents=True,exist_ok=True)
bridge=r"""
window.__commands=[];
window.chrome={webview:{addEventListener(n,h){window.__reply=h;},postMessage(m){
window.__commands.push(m);
let result;
if(location.pathname.endsWith('install.html')){
result=m.command==='status'?{kind:'status',folder:'C:\\Program Files\\MRASIM',windows:'Windows mock',x64:true,freeBytes:10000000000}:{kind:'complete',message:'اكتمل التثبيت',log:'QA log'};
}else{result={id:m.id,ok:true,data:m.command==='status'?{name:'مؤسسة الاختبار',destination:'C:\\Exports',scheduled:false}:{action:m.command,file:'C:\\Exports\\output',sha256:'f'.repeat(64)}};}
setTimeout(()=>window.__reply({data:result}),10);
}}};
"""
def serve(route):
    file=root/urlparse(route.request.url).path.lstrip('/')
    route.fulfill(path=str(file),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream') if file.is_file() else route.fulfill(status=404)

with sync_playwright() as p:
    browser=p.chromium.launch(**({'channel':'msedge'} if os.name=='nt' else {}))
    for width,height in [(1440,1000),(430,932)]:
        for view in ['install','control']:
            page=browser.new_page(viewport={'width':width,'height':height})
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.add_init_script(bridge);page.route('**/*',serve)
            page.goto(f'http://127.0.0.1:43184/setup/{view}.html')
            if view=='install':
                page.locator('#install').wait_for()
                page.locator('#install').click()
                page.locator('#open').wait_for(state='visible')
                assert page.evaluate('__commands.some(c=>c.command==="install")')
            else:
                page.locator('[data-command=backup]').click()
                page.locator('#control-status').get_by_text('اكتملت العملية بنجاح.').wait_for()
                for command in ['export','schedule','disable','stop']:
                    page.locator(f'[data-command={command}]').click()
                    page.locator(f'[data-command={command}]').is_enabled()
                    page.wait_for_timeout(50)
                assert page.evaluate('__commands.filter(c=>c.command!=="status").length')==5
                assert page.locator('input[name=passphrase]').input_value()==''
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(view,width,'horizontal overflow')
            assert not errors,errors
            page.screenshot(path=str(output/f'{view}-{width}.png'),full_page=True)
            page.close()
    browser.close()
print('PASS responsive native installer/control HTML and bridge messages (simulated)')
