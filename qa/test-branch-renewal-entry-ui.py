"""Visible native control entry only; actual Windows renewal engine has separate QA."""
import mimetypes
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'src/public'
def serve(route):
    path=ROOT/urlparse(route.request.url).path.lstrip('/')
    if path.is_file(): route.fulfill(path=str(path),content_type=mimetypes.guess_type(str(path))[0] or 'application/octet-stream')
    else: route.fulfill(status=404)
def check(c,msg):
    assert c,msg
    print('PASS '+msg)
with sync_playwright() as p:
    browser=p.chromium.launch()
    for independent in (False,True):
        for w,h in ((1440,1000),(430,932)):
            page=browser.new_page(viewport={'width':w,'height':h})
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.add_init_script("""
                window.commands=[];window.chrome={webview:{addEventListener(n,h){window.reply=h;},postMessage(m){
                    window.commands.push(m);
                    const data=m.command==='status'?{name:'QA',destination:'C:\\\\Exports',targets:[],scheduled:false,independentBranch:BRANCH}:{action:m.command};
                    setTimeout(()=>window.reply({data:{id:m.id,ok:true,data}}),5);
                }}};""".replace('BRANCH','true' if independent else 'false'))
            page.route('**/*',serve)
            page.goto('http://127.0.0.1:43184/setup/control.html')
            page.get_by_text('جاهز — النسخ اليومي غير مفعّل.').wait_for()
            button=page.locator('#renew-branch-lease')
            check(button.count()==1,'native control contains dedicated renewal control')
            check(button.is_visible()==independent,'only verified independent branch profile exposes renewal entry')
            if independent:
                page.locator('input[name=passphrase]').fill('local-test-secret-do-not-forward')
                button.click()
                page.locator('#control-status').get_by_text('تم فتح إدارة تفويض الفرع.').wait_for()
                cmd=page.evaluate('commands.find(c=>c.command==="renew-branch")')
                check(cmd and cmd['payload']=={},'renewal request never forwards backup phrase or other form values')
            else:
                check(not page.evaluate('commands.some(c=>c.command==="renew-branch")'),'standalone does not launch renewal')
            check(page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'responsive native control')
            check(not errors,'no script errors')
            page.close()
    browser.close()
root=Path(__file__).resolve().parents[1]
launch=(root/'src/deployment/windows/Launch.ps1').read_text(encoding='utf-8-sig')
bridge=(root/'src/deployment/windows/Management-Bridge.ps1').read_text(encoding='utf-8-sig')
host=(root/'src/deployment/windows/DesktopHost.cs').read_text(encoding='utf-8-sig')
check('Renew-BranchLease.ps1' in launch and 'independentBranch' in launch and 'api.php?r=session' in launch,'launch can route an unverified independent branch to native maintenance')
check('renew-branch' in bridge and 'Renew-BranchLease.ps1' in bridge and 'independentBranch' in bridge,'fixed native management bridge guards the renewal action')
check('"renew-branch"' in host,'desktop native command allowlist includes renewal only by fixed name')
for f in ('setup.iss','setup-online.iss'):
 check('Renew-BranchLease.ps1' in (root/'src/deployment/windows'/f).read_text(encoding='utf-8-sig'),'installed Start menu exposes '+f+' renewal entry')
