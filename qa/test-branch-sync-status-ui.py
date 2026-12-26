"""Render the actual sync screen with safe server-projected fixtures, not a live-runtime claim."""
import json,mimetypes,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'src/public'
fixtures=json.loads(Path(os.environ['STATUS_FIXTURE']).read_text())
def serve(route):
    path=urlparse(route.request.url).path
    if path=='/':
        route.fulfill(content_type='text/html',body='<html lang="ar" dir="rtl"><head><link rel="stylesheet" href="/css/base.css"><link rel="stylesheet" href="/css/admin.css"></head><body><main id="app"></main><dialog id="dialog"></dialog><div id="toast" hidden></div></body></html>');return
    file=root/path.lstrip('/')
    if file.is_file():route.fulfill(path=str(file),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
    else:route.fulfill(status=404)
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':1366,'height':900},device_scale_factor=1)
    page.route('**/*',serve);page.goto('http://127.0.0.1:43184/')
    render="""async value=>{
        const {state}=await import('/js/shared.js');
        const {governanceScreens}=await import('/js/admin-governance.js');
        state.data.branch_sync=value;
        document.querySelector('#app').innerHTML=governanceScreens.sync[2]({name:'sync'});
    }"""
    page.evaluate(render,fixtures['owner'])
    panel=page.locator('[data-branch-sync-status]')
    assert panel.is_visible()
    assert 'فرع اختبار أ' in panel.inner_text() and 'فرع اختبار ب' in panel.inner_text()
    assert 'غير مفعّلة' in panel.inner_text()
    assert panel.locator('[data-action="gov-branch-sync"]').count()==0
    assert 'SECRET_' not in panel.inner_text()
    assert page.locator('[data-governance-drafts]').count()==1
    page.screenshot(path=os.environ['STATUS_SCREENSHOT'],full_page=True)
    page.evaluate(render,fixtures['empty'])
    assert panel.is_visible() and 'لا توجد' in panel.inner_text()
    assert panel.locator('[data-action="gov-branch-sync"]').count()==0
    page.evaluate(render,fixtures['unauthorized'])
    assert panel.count()==0
    assert page.locator('[data-governance-drafts]').count()==1
    print('PASS real sync route status panel, absent unauthorized panel, unchanged local-draft panel, no inactive manual sync')
    browser.close()
