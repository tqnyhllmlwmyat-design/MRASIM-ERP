"""Record the exact installed Build 47. All business writes are visible clicks/form fills.
Read-only DOM/store inspection corroborates saved results; no direct API or SQL writes.
"""
import ctypes, json, os, pathlib, re, subprocess, sys, time, urllib.request
from datetime import date,datetime,timedelta
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
os.environ['NO_PROXY']='127.0.0.1,localhost'

OUT=pathlib.Path(sys.argv[1]).resolve(); OUT.mkdir(parents=True,exist_ok=True)
BASE='http://127.0.0.1:43789'; PORT=9222
RESULT={'surface':'installed Windows native WebView2','synthetic':True,'chapters':{},'screens':{},'screenControls':{},'limitations':['Opening a screen is not proof of all its functions. Physical Android/branch devices are not available in this recording.','Installed launcher defaults to the retained legacy UI; opening the documented modular application URL is recorded separately, not claimed to be the default launch.']}
START=time.monotonic()
def save():
    tmp=OUT/'native-modular.tmp';tmp.write_text(json.dumps(RESULT,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(OUT/'native-modular.json')
def mark(label,status='PASS',note=''):
    RESULT['chapters'][label]={'status':status,'seconds':round(time.monotonic()-START,2),'note':note};save();print(f'{status}: {label} {note}',flush=True)
def safe_error(e):
    s=str(e).splitlines()[0][:170];return type(e).__name__+': '+(s if not any(k in s.lower() for k in ('password','token','cookie')) else '[redacted]')
def capture(page,label):
    try:
        page.screenshot(path=str(OUT/(re.sub(r'[^A-Za-z0-9_-]','_',label)[:75]+'.png')),mask=[page.locator('input[type=password]')],timeout=8000)
    except Exception:pass

# Loopback is accessed directly even on runners with HTTP(S)_PROXY configured.
DIRECT=urllib.request.build_opener(urllib.request.ProxyHandler({}))
PROBES={}
def targets(port):
    try:
        with DIRECT.open(f'http://127.0.0.1:{port}/json/list',timeout=2) as r:items=json.load(r)
        if not isinstance(items,list):raise ValueError('CDP target list was not an array')
        PROBES[str(port)]={'targets':[{'type':t.get('type'),'host':urlsplit(t.get('url','')).hostname,'path':urlsplit(t.get('url','')).path} for t in items]}
        return items
    except Exception as e:
        PROBES[str(port)]={'probeError':type(e).__name__+': '+str(e).splitlines()[0][:120]};return []

def native_page(p,host,pathprefix,timeout=180):
    global PORT
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        for port in dict.fromkeys((PORT,9222,9223,9224)):
            tsl=targets(port)
            if any(urlsplit(t.get('url','')).hostname==host and urlsplit(t.get('url','')).path.startswith(pathprefix) for t in tsl):
                try:
                    browser=p.chromium.connect_over_cdp(f'http://127.0.0.1:{port}',timeout=8000)
                    for ctx in browser.contexts:
                        for page in ctx.pages:
                            u=urlsplit(page.url)
                            if u.hostname==host and u.path.startswith(pathprefix):
                                PORT=port;RESULT['cdpPort']=port;RESULT['lastCdpProbes']=PROBES.copy();save();return browser,page
                    PROBES[str(port)]['attachError']='CDP reached but matching page not exposed by Playwright'
                except Exception as e:PROBES[str(port)]['attachError']=safe_error(e)
        time.sleep(.5)
    RESULT['lastCdpProbes']=PROBES.copy();save()
    print('NATIVE_CDP_PROBES',json.dumps(PROBES,ensure_ascii=False),flush=True)
    raise RuntimeError('No actual installed WebView2 target: '+host+pathprefix)

def visible(page):
    page.bring_to_front()
    try:
        u=ctypes.windll.user32;u.GetForegroundWindow.restype=ctypes.c_void_p; hwnd=u.GetForegroundWindow();u.ShowWindowAsync(ctypes.c_void_p(hwnd),3)
    except Exception:pass
    page.wait_for_timeout(400)

def reopen_native(kind):
    # The first video proves the native wizard was already displayed, but the installer/shortcut
    # spawned a process without an observable debugging target. Close only the idle native windows,
    # then launch the exact installed executable as a direct child with explicit environment.
    # No data, setup scripts, runtime binaries, or application settings are changed.
    global PORT
    PORT=9223 if kind=='setup' else 9224
    exe=pathlib.Path(os.environ['ProgramFiles'])/'MRASIM'/'deployment'/'windows'/'MRASIM.Desktop.exe'
    assert exe.is_file(), 'Installed desktop executable missing'
    profile=pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM'/'installation.json'
    if kind=='setup':assert not profile.exists(),'Refusing to relaunch setup after initialization'
    else:assert profile.is_file(),'Refusing app relaunch before actual setup completion'
    cmd="$ErrorActionPreference='Stop'; $apps=@(Get-Process -Name MRASIM.Desktop -ErrorAction SilentlyContinue); foreach($p in $apps){if($p.MainWindowHandle -ne [IntPtr]::Zero){[void]$p.CloseMainWindow()}}; foreach($p in $apps){if(!$p.WaitForExit(12000)){throw 'Existing native window did not close normally'}}"
    subprocess.run(['powershell.exe','-NoProfile','-Command',cmd],check=True,timeout=35)
    time.sleep(2)
    env=os.environ.copy()
    env['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS']=f'--force-renderer-accessibility --remote-debugging-port={PORT}'
    env['NO_PROXY']='127.0.0.1,localhost'
    args=[str(exe)]+([] if kind=='setup' else ['--app',BASE+'/'])
    proc=subprocess.Popen(args,env=env,cwd=str(exe.parent))
    RESULT.setdefault('nativeRelaunches',[]).append({'kind':kind,'pid':proc.pid,'port':PORT,'exactInstalledExecutable':True});save()
    mark('إعادة فتح نافذة التطبيق الأصلية','PASS','Direct visible installed EXE, dedicated debugging port; no setup bypass.')

def check_toggle(page,name,wanted):
    q=page.locator(f'input[name={name}]')
    if q.is_checked()!=wanted:page.locator(f'label.switch:has(input[name={name}]) .switch-track').click()
    assert q.is_checked()==wanted

def form_login(page,password):
    f=page.locator('form[data-p-form=login]');f.wait_for(timeout=60000)
    f.locator('input[name=email]').fill('qaowner');f.locator('input[name=password]').fill(password);f.locator('button[type=submit]').click()

def wizard_and_login(p):
    try:browser,page=native_page(p,'setup.mrasim.local','/setup/',15)
    except Exception:reopen_native('setup');browser,page=native_page(p,'setup.mrasim.local','/setup/',75)
    visible(page);page.locator('html[data-native-ready=true]').wait_for(timeout=45000)
    assert page.locator('#stepper .step-item').count()==3
    mark('معالج التهيئة الجديد بثلاث خطوات')
    # Fresh defaults are institution/local; explicitly display local IPv4 selection.
    page.locator('#ip-trigger').click();page.locator('[data-ip-val="127.0.0.1"]').click();page.wait_for_timeout(900)
    mark('نوع التثبيت وبيئة التشغيل والعنوان المحلي')
    page.locator('#btn-next').click();page.locator('input[name=name]').wait_for()
    for k,v in {'name':'مؤسسة مراسيم للتجربة','branch':'الفرع الرئيسي','city':'تعز','owner':'المدير التجريبي','username':'qaowner','password':os.environ['QA_TEMP_PASSWORD'],'confirm':os.environ['QA_TEMP_PASSWORD']}.items():
        page.locator(f'input[name={k}]').fill(v);page.wait_for_timeout(140)
    check_toggle(page,'customers',False);check_toggle(page,'suppliers',False);page.wait_for_timeout(1000)
    mark('بيانات المؤسسة والمالك والبوابتان متوقفتان مبدئيا')
    page.locator('#btn-next').click();page.wait_for_timeout(900);mark('مراجعة إعدادات المؤسسة')
    page.locator('#btn-next').click();page.get_by_role('progressbar').wait_for(timeout=30000)
    page.get_by_role('heading',name='اكتملت التهيئة بنجاح',exact=True).wait_for(timeout=720000)
    assert page.get_by_role('progressbar').get_attribute('aria-valuenow')=='100'
    mark('اكتمال التهيئة الفعلية وإنشاء تطبيق Android')
    capture(page,'wizard-complete');page.wait_for_timeout(1500)
    try:page.locator('#btn-next').click(timeout=15000)
    except Exception:
        if not page.is_closed():raise
    try:browser,page=native_page(p,'127.0.0.1','/',80)
    except Exception:reopen_native('app');browser,page=native_page(p,'127.0.0.1','/',75)
    visible(page);form_login(page,os.environ['QA_TEMP_PASSWORD'])
    form=page.locator('form[data-p-form=password]');form.wait_for(timeout=90000)
    for k,v in {'current_password':os.environ['QA_TEMP_PASSWORD'],'password':os.environ['QA_OWNER_PASSWORD'],'confirm_password':os.environ['QA_OWNER_PASSWORD']}.items():form.locator(f'input[name={k}]').fill(v)
    form.locator('button[type=submit]').click()
    # Wait until the real password form completes; use the visible account/overview link where offered.
    end=time.monotonic()+60
    while time.monotonic()<end:
        if page.locator('.erp-shell').is_visible():break
        if page.locator('form[data-p-form=login]').is_visible():form_login(page,os.environ['QA_OWNER_PASSWORD']);break
        if page.get_by_text('حُفظت كلمة المرور الجديدة.',exact=True).count() or page.get_by_text('حُفظت كلمة المرور الجديدة',exact=True).count():break
        page.wait_for_timeout(250)
    if not page.locator('.erp-shell').is_visible():
        links=page.get_by_role('link',name='مساحة العمل',exact=True)
        if links.count() and links.first.is_visible():links.first.click()
    # The explicit modular entry URL is a navigation only; authentication is real and all subsequent actions are UI.
    if page.locator('.erp-shell').is_visible():mark('تسجيل الدخول بالواجهة الأصلية بعد تغيير كلمة المرور')
    page.goto(BASE+'/modular.php',wait_until='domcontentloaded');page.locator('#appShell[data-sql-ready=true]').wait_for(timeout=45000)
    assert page.evaluate('Boolean(MRASIM.getState().userId)')
    mark('فتح واجهة Build 47 الموديولار داخل WebView2','PASS','Documented modular URL; default launcher still serves legacy UI.')
    capture(page,'native-modular-dashboard');return browser,page


def directory(page,name):
    if not page.locator('#allScreensModal.is-open').count():page.locator('#allScreensBtn').click()
    card=page.locator(f'#dirModalBody [data-jump-page="{name}"]');card.wait_for(timeout=8000)
    if not card.is_enabled():
        page.locator('#closeAllScreensBtn').click();raise RuntimeError('Screen permission/capability unavailable: '+name)
    card.click(timeout=10000);page.locator('#screenMount').wait_for();assert page.evaluate("MRASIM.getState().pageId")==name
    page.wait_for_timeout(450)

def persisted(page,table,terms,timeout=15):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        data=page.evaluate('t=>MRASIM.db.get(t)',table)
        matched=[row for row in data if all(str(row.get(k))==str(v) for k,v in terms.items())]
        if len(matched)==1:return matched[0]
        page.wait_for_timeout(200)
    raise RuntimeError('No single saved record in '+table+' matching the synthetic fixture')

def operation(page,label,fn):
    mark(label,'STARTED')
    try:fn();mark(label);page.wait_for_timeout(1100)
    except Exception as e:
        capture(page,'failure-'+str(len(RESULT['chapters'])));mark(label,'FAIL',safe_error(e))
        # Do not repeat a write with uncertain outcome. Reload only to restore the surface for independent chapters.
        try:page.reload(wait_until='domcontentloaded',timeout=15000);page.locator('#appShell[data-sql-ready=true]').wait_for(timeout=15000)
        except Exception:pass

def pick(page,key,match=None):
    d=page.locator(f'[data-m3a-dd="{key}"]');d.locator('.m3a-dd-btn').click()
    opts=d.locator('.m3a-dd-opt');q=opts.filter(has_text=match) if match else opts
    q.first.click(timeout=8000)

HALL='قاعة الياسمين التجريبية';CUSTOMER='العميل التجريبي للتسجيل';EVENT='مناسبة استعراضية لتجربة مراسيم';BANK='صندوق التجربة النقدي';BRANCH='فرع التعزية التجريبي';SUPPLIER='مؤسسة الورود التجريبية'
def operations(page):
    def org():
        directory(page,'org-settings');page.locator('#org_hold_minutes').fill('60');page.locator('#org_deposit_percent').fill('15');page.locator('#org_save_btn').click();page.wait_for_timeout(600)
        page.reload();page.locator('#appShell[data-sql-ready=true]').wait_for();directory(page,'org-settings');assert page.locator('#org_hold_minutes').input_value()=='60';assert page.locator('#org_deposit_percent').input_value()=='15'
    def branch():
        directory(page,'branches');page.locator('#m1aAddBranchBtn').click();page.locator('#bf_name').fill(BRANCH);page.locator('#bf_code').fill('VIDEO47B');page.locator('#bf_address').fill('تعز، اليمن');page.locator('#m1aModalSaveBtn').click();persisted(page,'org_units',{'unit_code':'VIDEO47B'});page.locator('#m1aBranchStage').get_by_text(BRANCH,exact=True).first.wait_for()
    def hall():
        directory(page,'halls');page.get_by_role('button',name='+ إضافة قاعة رئيسية',exact=True).click();page.locator('#ci_name').fill(HALL);page.locator('#ci_code').fill('VIDEO47HALL');page.locator('#ci_cap').fill('200');page.locator('#ci_price').fill('100000');page.locator('#m2aMSave').click();persisted(page,'catalog_items',{'item_code':'VIDEO47HALL'});table=page.locator('#m2aListTbody');table.get_by_text(HALL,exact=True).wait_for(timeout=15000);page.locator('#m2aListSearch').fill('غير موجود');assert table.get_by_text(HALL,exact=True).count()==0;page.locator('#m2aListSearch').fill(HALL);table.get_by_text(HALL,exact=True).wait_for();page.locator('#screenMount .cf-trigger-btn').first.click();page.locator('#screenMount .cf-popover.is-open').wait_for();page.locator('#m2aListFilter2 .m2a-select-trigger').click();page.locator('#m2aListFilter2 .m2a-select-opt').first.click();page.keyboard.press('Escape');page.reload();page.locator('#appShell[data-sql-ready=true]').wait_for();directory(page,'halls');page.locator('#m2aListTbody').get_by_text(HALL,exact=True).wait_for()
    def customer():
        directory(page,'customers');page.locator('#m3dAddCustBtn').click();page.locator('#m3dName').fill(CUSTOMER);page.locator('#m3dPhone').fill('+967770000001');page.locator('#m3dNotes').fill('بيانات تجريبية للتسجيل');page.get_by_role('button',name='إضافة العميل',exact=True).click();page.locator('#screenMount').get_by_text(CUSTOMER,exact=True).wait_for(timeout=15000)
    def booking():
        directory(page,'bookings-list');page.locator('#quickNewBookingBtn').click();pick(page,'qb_item',HALL);pick(page,'qb_customer',CUSTOMER);page.locator('#m3aQbDate').fill((date.today()+timedelta(days=10)).isoformat());page.locator('#m3aQbTitle').fill(EVENT);page.locator('#m3aQbGuests').fill('120');page.locator('#m3aQbDeposit').fill('15000');page.get_by_role('button',name='حفظ الحجز الآن',exact=True).click();persisted(page,'bookings',{'event_title':EVENT});page.wait_for_timeout(900)
    def quote():
        directory(page,'quotes');page.locator('#m3eNewQtBtn').click();pick(page,'qt_bkg',EVENT);page.locator('#m3eQtNotes').fill('عرض سعر تجريبي للقاعة والخدمات');page.get_by_role('button',name='إصدار عرض السعر',exact=True).click();b=persisted(page,'bookings',{'event_title':EVENT});persisted(page,'documents',{'booking_id':b['id'],'doc_kind':'QUOTE'});page.wait_for_timeout(700)
    def account():
        directory(page,'cash-accounts');page.locator('#m5gNewAccBtn').click();page.locator('#m5gAccCode').fill('VIDEO47CASH');page.locator('#m5gAccName').fill(BANK);page.locator('#m5gAccSaveBtn').click();persisted(page,'financial_accounts',{'account_code':'VIDEO47CASH'});page.locator('#screenMount').get_by_text(BANK,exact=True).first.wait_for()
    def supplier():
        directory(page,'system-modules');q=page.locator('#m1aModSuppliers');
        if 'is-on' not in (q.get_attribute('class') or ''):q.click();page.wait_for_timeout(1000)
        directory(page,'suppliers');page.get_by_role('button',name='+ مورد جديد',exact=True).click();page.locator('[data-m4g-f=code]').fill('VIDEO47SUP');page.locator('[data-m4g-f=name]').fill(SUPPLIER);page.locator('[data-m4g-f=phone]').fill('+967770000002');page.get_by_role('button',name='إضافة المورد',exact=True).click();persisted(page,'suppliers',{'supplier_code':'VIDEO47SUP'});page.wait_for_timeout(500)
    for title,fn in [('إعداد سياسة المؤسسة وحفظ النسبة',org),('إضافة الفرع الثاني',branch),('إنشاء القاعة والبحث والفرز والتحقق بعد إعادة التحميل',hall),('إضافة العميل',customer),('إنشاء حجز فعلي',booking),('إصدار عرض السعر',quote),('إنشاء صندوق نقدي',account),('تفعيل الموردين وإنشاء مورد',supplier)]:operation(page,title,fn)


def scan(page):
    page.locator('#allScreensBtn').click()
    cards=page.locator('#dirModalBody [data-jump-page]').evaluate_all('els=>els.map(e=>({id:e.dataset.jumpPage,title:e.querySelector(".dir-name")?.textContent}))')
    page.locator('#closeAllScreensBtn').click();assert len(cards)==49,len(cards)
    RESULT['screenRegistered']=len(cards);save()
    for card in cards:
        try:
            directory(page,card['id']);assert page.locator('#screenMount').evaluate('(el)=>el.childElementCount>0');
            restricted=page.locator('[data-export-unavailable=true]').is_visible()
            RESULT['screens'][card['id']]={'title':card['title'],'status':'RENDERED_RESTRICTED' if restricted else 'RENDERED'}
            RESULT['screenControls'][card['id']]=page.locator('#screenMount button, #screenMount input,#screenMount select,#screenMount textarea,#screenMount a[href],#screenActions button').evaluate_all('els=>els.filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=="hidden").map(e=>({tag:e.tagName,label:(e.getAttribute("aria-label")||e.title||e.textContent||e.placeholder||e.id||"").trim().slice(0,100),id:e.id,disabled:!!e.disabled}))')
            print('RENDERED',card['id'],card['title'],flush=True);page.wait_for_timeout(650)
        except Exception as e:RESULT['screens'][card['id']]={'title':card['title'],'status':'NOT_VERIFIED','note':safe_error(e)}
        save()
    visited=len([x for x in RESULT['screens'].values() if x['status'] in ('RENDERED','RENDERED_RESTRICTED')]);mark('جرد دليل جميع الشاشات عبر النقر','PASS' if visited==49 else 'PARTIAL', f'{visited}/49 reached; restricted export is not functional proof.')

def management(page):
    q=page.locator('#nativeManagementLaunch');q.wait_for(state='visible',timeout=10000);q.click();mark('فتح مركز التشغيل من القائمة الجانبية في التطبيق الفعلي');page.wait_for_timeout(1800)

with sync_playwright() as p:
    try:
        browser,page=wizard_and_login(p);operations(page);scan(page);directory(page,'system-health');capture(page,'native-end');operation(page,'فتح مركز التشغيل والصيانة',lambda:management(page))
        mark('المسار الأصلي الموديولار من المثبت','COMPLETE')
    except Exception as e:
        mark('المسار الأصلي الموديولار من المثبت','FAIL',safe_error(e));raise
