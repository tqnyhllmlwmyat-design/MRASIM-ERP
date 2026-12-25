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
if(m.command==='install'){
setTimeout(()=>{
for(const stage of ['files','vc','webview','php','mysql','caddy','jdk','android','finish']){
window.__reply({data:{kind:'stage',stage,state:'RUNNING'}});
window.__reply({data:{kind:'file',file:'C:\\MRASIM\\runtime\\<sample>.dll'}});
window.__reply({data:{kind:'stage',stage,state:'DONE'}});
}
},5);
}
result=m.command==='status'?{kind:'status',folder:'C:\\Program Files\\MRASIM',windows:'Windows mock',x64:true,freeBytes:10000000000}:{kind:'complete',message:'اكتمل التثبيت',log:'QA log'};
}else{result={id:m.id,ok:true,data:m.command==='status'?{name:'مؤسسة الاختبار',targets:[{id:'a'.repeat(32),kind:'ORG',name:'المؤسسة'},{id:'b'.repeat(32),kind:'HALL',name:'قاعة <img src=x onerror=alert(1)>'}],destination:'C:\\Exports',scheduled:false}:{action:m.command,file:'C:\\Exports\\output',sha256:'f'.repeat(64)}};}
setTimeout(()=>window.__reply({data:result}),10);
}}};
"""
def serve(route):
    file=root/urlparse(route.request.url).path.lstrip('/')
    route.fulfill(path=str(file),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream') if file.is_file() else route.fulfill(status=404)

with sync_playwright() as p:
    browser=p.chromium.launch(**({'channel':'msedge'} if os.name=='nt' else ({'executable_path':os.environ['MRASIM_TEST_CHROMIUM']} if os.environ.get('MRASIM_TEST_CHROMIUM') else {})))
    for width,height in [(1440,1000),(430,932)]:
        for view in ['install','control']:
            page=browser.new_page(viewport={'width':width,'height':height})
            page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.add_init_script(bridge);page.route('**/*',serve)
            page.goto(f'http://127.0.0.1:43184/setup/{view}.html')
            if view=='install':
                page.locator('#install').wait_for()
                page.locator('#install').click()
                page.locator('#open').wait_for(state='visible')
                assert page.evaluate('__commands.some(c=>c.command==="install")')
                assert page.locator('#install-stages [data-state=DONE]').count()==9
                assert '<sample>.dll' in page.locator('#install-current-file').inner_text()
                assert page.locator('#install-files img').count()==0
            else:
                page.locator('[data-command=backup]').click()
                page.locator('#control-status').get_by_text('اكتملت العملية بنجاح.').wait_for()
                page.locator('#android-target').select_option('HALL:'+('b'*32))
                assert page.locator('#android-target img').count()==0
                page.locator('#android-logo').set_input_files(str(root/'icons/icon-512.png'))
                page.locator('#android-preview').wait_for(state='visible')
                for command in ['export','schedule','disable','stop']:
                    page.locator(f'[data-command={command}]').click()
                    page.locator(f'[data-command={command}]').is_enabled()
                    page.wait_for_timeout(50)
                page.locator('#backup-source').fill('C:\\Exports\\sample.mrasim.enc')
                page.locator('input[name=passphrase]').fill('synthetic-restore-phrase')
                page.locator('input[name=confirm]').fill('synthetic-restore-phrase')
                page.locator('[data-command=extract]').click()
                page.wait_for_timeout(50)
                assert page.evaluate('__commands.find(c=>c.command==="extract").payload.backupSource.endsWith("sample.mrasim.enc")')
                assert page.evaluate('__commands.filter(c=>c.command!=="status").length')==6
                assert page.locator('input[name=passphrase]').input_value()==''
                assert page.evaluate('__commands.find(c=>c.command==="export").payload.targetKind')=='HALL'
                assert page.evaluate('__commands.find(c=>c.command==="export").payload.targetId')=='b'*32
                assert page.evaluate('__commands.find(c=>c.command==="export").payload.logoData.startsWith("data:image/png;base64,")')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(view,width,'horizontal overflow')
            assert not errors,errors
            page.screenshot(path=str(output/f'{view}-{width}.png'),full_page=True)
            page.close()
    page=browser.new_page();page.add_init_script(bridge);page.route('**/*',serve)
    page.goto('http://127.0.0.1:43184/setup/install.html')
    page.evaluate("__reply({data:{kind:'stage',stage:'mysql',state:'RUNNING'}});__reply({data:{kind:'error',message:'QA failure'}})")
    assert page.locator('[data-stage=mysql]').get_attribute('data-state')=='FAILED'
    assert page.locator('#open').is_hidden()
    assert page.locator('#install-stages [data-state=DONE]').count()==0
    page.close();browser.close()
print('PASS responsive native installer/control HTML and bridge messages (simulated)')
