"""Render the actual sync screen with safe server-projected fixtures, not a live-runtime claim."""
import json,mimetypes,os
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'src/public'
fixtures=json.loads(Path(os.environ['STATUS_FIXTURE']).read_text())
sync_response={'policy':{'status':'APPLIED','root_version':7,'branch_version':9,'verified_at':'2026-12-26 02:00:00'},'delivered':1,'retry':0,'pending':0}
def serve(route):
    path=urlparse(route.request.url).path
    if path=='/':
        route.fulfill(content_type='text/html',body='<html lang="ar" dir="rtl"><head><link rel="stylesheet" href="/css/base.css"><link rel="stylesheet" href="/css/admin.css"></head><body><main id="app"></main><dialog id="dialog"></dialog><div id="toast" hidden></div></body></html>');return
    if path=='/api.php':
        action=parse_qs(urlparse(route.request.url).query).get('r',[''])[0]
        if action=='branch-sync-now':
            route.fulfill(content_type='application/json',body=json.dumps({'ok':True,'data':sync_response}))
        else:
            route.fulfill(status=503,content_type='application/json',body=json.dumps({'ok':False,'error':'fixture refresh unavailable'}))
        return
    file=root/path.lstrip('/')
    if file.is_file():route.fulfill(path=str(file),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
    else:route.fulfill(status=404)
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':1366,'height':900},device_scale_factor=1)
    page.route('**/*',serve);page.goto('http://127.0.0.1:43184/')
    render="""async value=>{
        const {state}=await import('/js/shared.js');
        const {adminScreens}=await import('/js/admin-screens.js');
        state.data.branch_sync=value;
        document.querySelector('#app').innerHTML=adminScreens.sync[2]({name:'sync'});
    }"""
    page.evaluate(render,fixtures['owner'])
    panel=page.locator('[data-branch-sync-status]')
    assert panel.is_visible()
    assert 'فرع اختبار أ' in panel.inner_text() and 'فرع اختبار ب' in panel.inner_text()
    assert 'غير مفعّلة' in panel.inner_text()
    assert page.locator('[data-erp-do="gov-branch-sync"]').count()==0
    assert 'SECRET_' not in panel.inner_text()
    assert page.locator('[data-governance-drafts]').count()==1
    page.screenshot(path=os.environ['STATUS_SCREENSHOT'],full_page=True)
    page.evaluate(render,fixtures['empty'])
    assert panel.is_visible() and 'لا توجد' in panel.inner_text()
    assert page.locator('[data-erp-do="gov-branch-sync"]').count()==0
    page.evaluate(render,fixtures['unauthorized'])
    assert panel.count()==0
    assert page.locator('[data-governance-drafts]').count()==1
    active=dict(fixtures['owner'],runtime_active=True,manual_sync_allowed=True,mode='BRANCH_ACTIVE',global_policy={'status':'APPLIED','root_version':7,'branch_version':9,'applied_at':'2026-12-26 02:00:00','snapshot_wire':'SECRET_NOT_RENDERED'})
    page.evaluate(render,active)
    assert panel.is_visible() and 'سياسة مركزية موثقة ومطبقة محليًا' in panel.inner_text() and 'لا يثبت اتصال المركز' in panel.inner_text()
    assert page.locator('[data-erp-do="gov-branch-sync"]').count()==1
    assert 'SECRET_' not in panel.inner_text()
    page.evaluate(render,dict(active,global_policy={'status':'WAITING'}))
    assert 'بانتظار سياسة مركزية موثقة' in panel.inner_text()
    page.evaluate(render,dict(active,global_policy={'status':'UNVERIFIED'}))
    assert 'تعذر إثبات آخر سياسة' in panel.inner_text()
    action="""async()=>{
        const {state}=await import('/js/shared.js'); const {governanceActions}=await import('/js/admin-governance.js');
        state.session={org:{id:'11111111111111111111111111111111'},csrf:'fixture'};
        await governanceActions['gov-branch-sync']();
    }"""
    page.evaluate(action)
    assert 'تم التحقق وتطبيق سياسة المركز' in page.locator('#toast').inner_text()
    sync_response={'policy':{'status':'UNCHANGED'},'delivered':0,'retry':0,'pending':0}
    page.evaluate(action)
    assert 'لا تغييرات' in page.locator('#toast').inner_text()
    sync_response={'policy':{'status':'RETRY'},'delivered':0,'retry':1,'pending':2}
    page.evaluate(action)
    assert 'لم يتم التحقق من سياسة المركز' in page.locator('#toast').inner_text() and 'بانتظار الإقرار' in page.locator('#toast').inner_text()
    assert page.locator('#toast').get_attribute('data-type')=='info'
    print('PASS real sync route including policy applied/waiting/unverified display and manual applied/unchanged/retry toast; fixture only')
    print('PASS real sync route status panel, absent unauthorized panel, unchanged local-draft panel, no inactive manual sync')
    browser.close()
