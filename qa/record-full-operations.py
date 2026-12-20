"""Record actual administrative operations in the installed native MRASIM window."""
from datetime import datetime, timedelta
from pathlib import Path
import base64
import json
import os
import shutil
import sys
import time
from playwright.sync_api import sync_playwright
from urllib.request import urlopen
from urllib.error import URLError

def wait_native_debug_endpoint(timeout=60):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        try:
            with urlopen("http://127.0.0.1:9222/json/version",timeout=2) as response:
                metadata=json.load(response)
            if metadata.get("webSocketDebuggerUrl"):
                return
        except (URLError,TimeoutError,ConnectionError,ValueError):
            pass
        time.sleep(0.5)
    raise AssertionError("The installed native WebView2 debugging endpoint never became ready; no alternate browser was used")

out = Path(sys.argv[1]).resolve()
exports = out / "exports"
exports.mkdir(parents=True,exist_ok=True)
base = "http://127.0.0.1:43789"
report = {"surface":"visible installed MRASIM WebView2 on the continuously recorded desktop", "synthetic":True, "excluded":["physical Android execution", "every possible permission/state combination"], "chapters":[]}
began = time.monotonic()
def write():
    (out/"functional-audit.json").write_text(json.dumps(report, ensure_ascii=False, indent=2),encoding="utf-8")
def mark(title,status,reason=""):
    report["chapters"].append({"title":title,"status":status,"adminElapsedSeconds":round(time.monotonic()-began,1),"videoSeconds":round(float(os.getenv("MRASIM_VIDEO_OFFSET_SECONDS","0"))+time.monotonic()-began,1),"note":reason})
    write()
    safe_console=f"ADMIN CHAPTER {status}: {title} {reason}".encode("utf-8").decode("utf-8")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    print(safe_console,flush=True)
def selector(s):
    return page.locator(s).first
def action(name, extra=""):
    return selector(f'[data-erp-do="{name}"]{extra}')
def dialog():
    return selector('#dialog[open] form')
def wait_dialog():
    f=dialog()
    stop=time.monotonic()+9
    while time.monotonic()<stop:
        if f.is_visible(): return f
        toast=selector('#toast[data-type="error"]:not([hidden])')
        if toast.is_visible(): raise RuntimeError("رسالة الواجهة: "+toast.inner_text()[:160])
        if page_errors: raise RuntimeError("خطأ واجهة: "+page_errors[-1][:150])
        page.wait_for_timeout(160)
    raise AssertionError("لم يفتح النموذج المرئي")
def choose(parent,name,value=None,label=None):
    loc=parent.locator(f'select[name="{name}"]').first
    if value is None and label is None:
        opts=loc.locator('option').evaluate_all("(opts)=>opts.filter(x=>x.value&&!x.disabled).map(x=>x.value)")
        if not opts: raise AssertionError("لا يوجد اختيار صالح في "+name)
        value=opts[0]
    if label is not None: loc.select_option(label=label,timeout=6500)
    else: loc.select_option(str(value),timeout=6500)
def fill(parent,name,value):
    parent.locator(f'[name="{name}"]').first.fill(str(value),timeout=6000)
    page.wait_for_timeout(650)
def enabled_option(parent,name,value):
    loc=parent.locator(f'input[name="{name}"][value="{value}"]').first
    if loc.count(): loc.check(timeout=5000)
def submit(f=None):
    f=f or wait_dialog()
    f.locator('button[type=submit]').first.click(timeout=6000)
    invalid=f.locator(':invalid').evaluate_all("(els)=>els.filter(e=>e.name).map(e=>e.name)")
    if invalid: raise AssertionError("حقول النموذج غير الصالحة: "+', '.join(invalid))
    deadline=time.monotonic()+9
    while time.monotonic()<deadline:
        error=selector('#dialog[open] .form-error:not([hidden])')
        if error.count() and error.is_visible(): raise RuntimeError(error.inner_text()[:180])
        if not dialog().count(): return
        page.wait_for_timeout(160)
    raise AssertionError("لم يُغلق نموذج الحفظ")
def rs(collection):
    return page.evaluate("async k=>{const {state}=await import('/js/shared.js');return state.data[k]||[]}",collection)
def row(collection,key,value):
    found=[x for x in rs(collection) if str(x.get(key))==str(value)]
    if not found: raise AssertionError("لم يظهر السجل بعد الحفظ: "+collection)
    return found[-1]
def route(name,suffix=""):
    page_errors.clear()
    target=f'#/{name}{suffix}'
    page.evaluate("(dest)=>{location.hash=dest}",target)
    deadline=time.monotonic()+11
    while not page.evaluate("async ([route,target])=>{const {state}=await import('/js/shared.js');return state.route.name===route && location.hash===target}",[name,target]):
        if time.monotonic()>deadline: raise AssertionError('route not active: '+name)
        page.wait_for_timeout(40)
    page.bring_to_front()
    page.wait_for_timeout(1600)
def click(name,extra=""):
    action(name,extra).click(timeout=6500)
    page.wait_for_timeout(270)
def step(title, fn):
    if fn in (media,reservations) and not any(x.get('item_code')=='DEMOHALL' for x in rs('items')):
        mark(title,"blocked","تعذر إنشاء القاعة اللازمة للاختبار")
        return
    if fn in (work,quote,invoice,receipt) and not report.get('bookingId'):
        mark(title,"blocked","لم يتوفر حجز تجريبي صالح من الخطوات السابقة")
        return
    mark(title,"started")
    try:
        fn()
        image=out/'screenshots'/f'{len(report["chapters"]):03d}-verified.png'
        image.parent.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(image),full_page=True)
        mark(title,"verified")
        page.wait_for_timeout(2200)
    except Exception as err:
        local=str(err).splitlines()[0]
        # The UI is synthetic, but do not expose any credential-like material to logs.
        if "password" in local.lower() or "token" in local.lower(): local=type(err).__name__
        mark(title,"not_verified",local[:220])
        image=out/'screenshots'/f'{len(report["chapters"]):03d}-failed.png'
        image.parent.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(image),full_page=True)
        if dialog().count():
            try: selector('#dialog[open] .dialog-close').click(timeout=2000)
            except Exception: page.keyboard.press('Escape')
def manage_policy():
    route('policies');click('org-policy');f=wait_dialog()
    fill(f,'hold_minutes','20');fill(f,'deposit_percent','0')
    for name,enabled in [('suppliers',True),('customers',False),('contract_required',False)]:
        loc=f.locator(f'input[type=checkbox][name={name}]').first
        if loc.count(): loc.set_checked(enabled,timeout=4500)
    submit(f)
    modules=page.evaluate("async()=> (await import('/js/shared.js')).state.session.modules || {}")
    assert modules.get('suppliers') is True, "لم تظهر وحدة الموردين الداخلية"
def branch_demo():
    route('branch-edit');click('branch-save')
    f=wait_dialog();fill(f,'display_name','فرع الياسمين التجريبي');fill(f,'unit_code','DEMOB');fill(f,'address','تعز - موقع تجريبي');submit(f)
    record=row('branches','unit_code','DEMOB')
    route('branch-edit','/'+record['id']);click('branch-save')
    f=wait_dialog();fill(f,'display_name','فرع الياسمين - الإدارة');submit(f)
    row('branches','display_name','فرع الياسمين - الإدارة')
def enable_customer_portal():
    route('policies');click('org-policy');f=wait_dialog()
    f.locator('input[name=customers]').check();submit(f)
    assert page.evaluate("async()=> (await import('/js/shared.js')).state.session.modules.customers")
def role_demo():
    route('roles');click('role-save');f=wait_dialog()
    fill(f,'label','مراجع التقارير التجريبي');fill(f,'role_code','DEMOREPORT')
    enabled_option(f,'permissions','reports');submit(f)
    record=row('roles','role_code','DEMOREPORT')
    route('role-permissions','/'+record['id']);click('role-save')
    f=wait_dialog();fill(f,'description','قراءة التقارير فقط في العرض التجريبي');submit(f)
    row('roles','role_code','DEMOREPORT')
def catalog(kind,name,code,price,capacity=None):
    route('resources' if kind=='HALL' else 'services')
    page.locator('a[href*="#/resource-edit"][href*="kind='+kind+'"]').first.click(timeout=7000)
    page.get_by_role('button',name='إضافة البيانات',exact=True).click(timeout=7000)
    f=wait_dialog()
    fill(f,'name',name);fill(f,'item_code',code);choose(f,'item_kind',kind)
    choose(f,'unit_id',row('branches','unit_code','DEMOB')['id'])
    fill(f,'base_price',price)
    if capacity: fill(f,'capacity',capacity)
    submit(f);return row('items','item_code',code)
def halls():
    record=catalog('HALL','قاعة الياسمين التجريبية','DEMOHALL',80000,100)
    route('resource-edit','/'+record['id']);click('catalog-save')
    f=wait_dialog();fill(f,'capacity','120');fill(f,'base_price','85000');submit(f)
    record=row('items','item_code','DEMOHALL')
    assert int(record['capacity'])==120
def edit_service():
    service=row('items','item_code','DEMOSVC')
    route('resource-edit','/'+service['id']);click('catalog-save');f=wait_dialog()
    fill(f,'name','تنسيق القاعة - خدمة معدلة');fill(f,'base_price','5500');submit(f)
    assert row('items','id',service['id'])['name']=='تنسيق القاعة - خدمة معدلة'
def verify_saved_records():
    fields={
        'branches':('unit_code','DEMOB',['display_name']),
        'items':('item_code','DEMOHALL',['name','capacity','base_price','price_rules']),
        'roles':('role_code','DEMOREPORT',['state']),
        'suppliers':('supplier_code','DEMOSUP',['state','terms_summary']),
        'accounts':('account_code','DEMOBOX',['account_name','account_kind'])}
    before={}
    for collection,(key,value,columns) in fields.items():
        record=row(collection,key,value)
        before[collection]={'id':record['id'],'fields':{field:record.get(field) for field in columns}}
    before['bookings']={'id':report['bookingId'],'fields':{'state':'CONFIRMED'}}
    before['documents']={'id':report['invoiceId'],'fields':{'state':'ISSUED'}}
    page.reload();page.locator('.erp-shell').wait_for(timeout=20000)
    for collection,expected in before.items():
        record=row(collection,'id',expected['id'])
        assert all(record.get(field)==value for field,value in expected['fields'].items()),collection
    assert row('items','item_code','DEMOSVC')['state']=='ARCHIVED'
    assert row('operations','external_reference','DEMO-CASH-01')['state']==report['receiptState']
    report['persistedEvidence']=before
def audit_hall_edit_dialog():
    item=row('items','item_code','DEMOHALL')
    route('resource-edit','/'+item['id'])
    click('catalog-save')
    f=wait_dialog()
    assert f.locator('[name=name]').is_visible(),"زر تعديل القاعة يعرض نموذج الأسعار بدل حقول القاعة"
    assert f.locator('[name=capacity]').is_visible(),"حقل السعة غير متاح في تعديل القاعة"
    selector('#dialog[open] .dialog-close').click()
def audit_hall_seasonal_dialog():
    item=row('items','item_code','DEMOHALL')
    route('pricing')
    click('catalog-price',f'[data-id="{item["id"]}"]')
    f=wait_dialog()
    assert f.locator('[name=rules]').is_visible(),"لم تظهر القواعد الموسمية"
    assert not f.locator('[name=capacity]').count(),"نموذج الأسعار يعرض نموذج تعديل القاعة خطأً"
    rules=[{'priority':5,'unit_price':90000,'currency':'YER-OLD','effective_window':{
        'from':(datetime.now()+timedelta(days=60)).strftime('%Y-%m-%dT00:00'),
        'to':(datetime.now()+timedelta(days=90)).strftime('%Y-%m-%dT00:00')}}]
    fill(f,'rules',json.dumps(rules));submit(f)
    saved=row('items','id',item['id'])
    assert int(float(saved['price_rules']['rules'][0]['unit_price']))==90000
    assert int(saved['capacity'])==120
def media():
    stock=Path(os.environ.get('MRASIM_QA_INSTALL',str(Path(os.environ['ProgramFiles'])/'MRASIM')))/'public'/'assets'/'mrasim-startup.png'
    if not stock.is_file(): raise AssertionError("صورة القاعة المضمنة غير متاحة")
    cover=out.parent/'Demo_Hall_Cover.png'
    shutil.copyfile(stock,cover)
    route('media');click('media-upload');f=wait_dialog()
    choose(f,'target_id',row('items','item_code','DEMOHALL')['id'])
    f.locator('input[name=file]').set_input_files(str(cover))
    page.wait_for_timeout(700);submit(f)
    row('attachments','original_name',cover.name)
def suppliers():
    route('suppliers');click('supplier-save');f=wait_dialog()
    fill(f,'supplier_name','مورد الزهور التجريبي');fill(f,'supplier_code','DEMOSUP')
    enabled_option(f,'service_tags','FLOWERS');submit(f)
    record=row('suppliers','supplier_code','DEMOSUP')
    route('supplier','/'+record['id']);click('supplier-save');f=wait_dialog()
    fill(f,'terms_summary','التسليم قبل المناسبة في الفرع التجريبي');submit(f)
    row('suppliers','supplier_code','DEMOSUP')
def reservations():
    date=datetime.now()+timedelta(days=12)
    route('booking-new')
    f=selector('form[data-erp-submit="booking-save"]')
    choose(f,'resource_id',row('items','item_code','DEMOHALL')['id']);choose(f,'event_type','WEDDING')
    fill(f,'start',date.strftime('%Y-%m-%d')+'T17:00');fill(f,'end',date.strftime('%Y-%m-%d')+'T21:00')
    fill(f,'customer_name','عميل تجربة الياسمين');fill(f,'phone','777000001');fill(f,'expected_guests','45')
    f.locator('button[name=mode][value=draft]').click()
    page.wait_for_url('**/#/booking/*',timeout=10000)
    # Earlier acceptance stages leave other DRAFT rows in this same real database.
    # Bind to the newly saved booking opened by the UI, never an arbitrary draft.
    bid=page.url.split('#/booking/',1)[1].split('?',1)[0]
    record=row('bookings','id',bid)
    assert record['state']=='DRAFT', 'الحجز الجديد لم يُحفظ كمسودة'
    report['draftBookingId']=bid;write()
    route('booking-new','/'+bid);f=selector('form[data-erp-submit="booking-save"]')
    fill(f,'expected_guests','50');f.locator('button[value=edit]').click();page.wait_for_url('**/#/booking/'+bid,timeout=10000)
    for cmd,status in [('submit','UNDER_REVIEW'),('hold','ON_HOLD'),('confirm','CONFIRMED')]:
        click('booking-state',f'[data-command="{cmd}"]');submit()
        assert row('bookings','id',bid)['state']==status, "الحالة لم تتطابق مع "+status
    report['bookingId']=bid;write()
    route('calendar')
def bids():
    if not report.get('bookingId'): raise AssertionError("الحجز التجريبي غير متاح")
    return report['bookingId']
def work():
    bid=bids()
    route('work','?kind=INTERNAL_TASK&booking_id='+bid)
    click('work-new');f=wait_dialog()
    choose(f,'booking_id',bid);choose(f,'work_kind','INTERNAL_TASK')
    fill(f,'title','تجهيز قاعة الياسمين')
    fill(f,'due_at',(datetime.now()+timedelta(days=10)).strftime('%Y-%m-%d')+'T15:00')
    if f.locator('[name=line_description]').count(): fill(f,'line_description','ترتيب الطاولات وتجهيز الإضاءة')
    submit(f); row('workOrders','title','تجهيز قاعة الياسمين')
def document(kind, route_name):
    bid=bids();route(route_name,'?booking_id='+bid);click('doc-new');f=wait_dialog()
    choose(f,'booking_id',bid);choose(f,'doc_kind',kind)
    choose_count=f.locator('[data-erp-form=add-line], [data-erp-do=add-line]')
    if choose_count.count(): choose_count.first.click(timeout=4000)
    if kind=='QUOTE' and f.locator('[name=due_at]').count():
        fill(f,'due_at',(datetime.now()+timedelta(days=2)).strftime('%Y-%m-%dT16:00'))
    if kind=='INVOICE' and report.get('quoteId') and f.locator(f'select[name=related_doc_id] option[value="{report["quoteId"]}"]').count():
        choose(f,'related_doc_id',report['quoteId'])
    # The existing form validates its line inputs even when a source document is selected.
    fill(f,'line_description','استئجار قاعة الياسمين');fill(f,'line_quantity','1');fill(f,'line_price','85000')
    submit(f)
    docs=[d for d in rs('documents') if d.get('booking_id')==bid and d.get('doc_kind')==kind]
    assert docs,"المستند لم يُحفظ"
    did=docs[-1]['id']
    route('document','/'+did);click('doc-issue');submit()
    assert row('documents','id',did)['state']=='ISSUED'
    return did
def quote():
    qid=document('QUOTE','quote')
    report['quoteId']=qid
    if action('doc-accept').count():
        click('doc-accept');f=wait_dialog()
        if f.locator('[name=note]').count(): fill(f,'note','موافقة تجريبية مسجلة لدى الإدارة')
        submit(f)
def invoice(): report['invoiceId']=document('INVOICE','invoice')
def receipt():
    bid=bids()
    route('receipts','?booking_id='+bid);click('receipt-new')
    f=wait_dialog();choose(f,'booking_id',bid)
    if report.get('invoiceId'):
        choose(f,'purpose','RENT');choose(f,'invoice_id',report['invoiceId'])
    else: choose(f,'purpose','ADVANCE')
    choose(f,'channel','CASH');fill(f,'amount','15000');fill(f,'reference','DEMO-CASH-01')
    submit(f)
    ops=[o for o in rs('operations') if o.get('external_reference')=='DEMO-CASH-01']
    assert ops,"لم تظهر الدفعة في السجل"
    assert ops[-1]['state'] in ('PENDING_VERIFICATION','POSTED'), ops[-1]['state']
    report['receiptState']=ops[-1]['state']
    route('reconciliation')
def cash_account():
    route('accounts');click('finance-account');f=wait_dialog()
    fill(f,'account_name','صندوق فرع الياسمين');fill(f,'account_code','DEMOBOX')
    choose(f,'unit_id',row('branches','unit_code','DEMOB')['id']);choose(f,'account_kind','CASH')
    submit(f);row('accounts','account_code','DEMOBOX')
def archive_unused_records():
    service=row('items','item_code','DEMOSVC')
    route('resource-edit','/'+service['id']);click('catalog-save');f=wait_dialog()
    choose(f,'state','ARCHIVED');submit(f)
    assert row('items','id',service['id'])['state']=='ARCHIVED'
    supplier=row('suppliers','supplier_code','DEMOSUP')
    route('supplier','/'+supplier['id']);click('supplier-save');f=wait_dialog()
    choose(f,'state','ARCHIVED');submit(f)
    assert row('suppliers','id',supplier['id'])['state']=='ARCHIVED'
    role=row('roles','role_code','DEMOREPORT')
    route('role-permissions','/'+role['id']);click('role-save');f=wait_dialog()
    choose(f,'state','ARCHIVED');submit(f)
    assert row('roles','id',role['id'])['state']=='ARCHIVED'
def capture_report():
    start=datetime.now().strftime('%Y-%m-%d')
    end=(datetime.now()+timedelta(days=28)).strftime('%Y-%m-%d')
    route('report-bookings',f'?from={start}&to={end}')
    link=selector('a[href*="format=csv"]')
    with page.expect_download(timeout=12000) as info: link.click()
    download=info.value
    target=exports/'MRASIM_Demo_Bookings.csv';download.save_as(target);assert target.stat().st_size>5
    report.setdefault('exports',[]).append(target.name)
    link=selector('a[href*="print.php"][href*="type=report"]:not([href*="format=csv"])')
    assert link.count(), "لم يظهر رابط طباعة التقرير؛ لا يُعد تصدير PDF ناجحًا"
    href=link.get_attribute('href')
    from urllib.parse import urljoin
    previous=page.url
    page.goto(urljoin(previous,href));page.wait_for_load_state()
    assert page.locator('body').inner_text().strip()
    page.wait_for_timeout(2500)
    pdf=exports/'MRASIM_Demo_Bookings.pdf'
    session=context.new_cdp_session(page)
    decoded=base64.b64decode(session.send('Page.printToPDF',{'printBackground':True})['data'])
    assert decoded.startswith(b'%PDF');pdf.write_bytes(decoded)
    report.setdefault('exports',[]).append(pdf.name)
    page.goto(previous);page.locator('.erp-shell').wait_for()
def apk_export():
    desktop=Path.home()/'Desktop'/'MRASIM-Android'
    existing=[Path(os.environ["MRASIM_QA_APK"])] if os.environ.get("MRASIM_QA_APK") else list(desktop.glob('*.apk'))
    assert existing and existing[0].stat().st_size>1024, "لم يظهر ملف APK المصدّر أثناء التهيئة"
    target=exports/'MRASIM_Demo_Organization.apk';shutil.copyfile(existing[0],target)
    report.setdefault('exports',[]).append(target.name)
password=os.environ["QA_OWNER_PASSWORD"]
wait_native_debug_endpoint()
with sync_playwright() as pw:
    browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9222',timeout=45000,slow_mo=100)
    pages=[p for context in browser.contexts for p in context.pages if p.url.startswith(base+'/')]
    if not pages:raise AssertionError('The visible installed MRASIM window is not exposed by WebView2')
    page=next((p for p in reversed(pages) if '#/overview' in p.url),None)
    if page is None:raise AssertionError('The actual signed-in overview window was not found')
    from record_native_management import activate
    activate('نظرة عامة')
    context=page.context
    page.bring_to_front();page.set_default_timeout(12000)
    page_errors=[];page.on('pageerror',lambda error:page_errors.append(str(error)))
    selector('.erp-shell').wait_for(timeout=35000)
    assert page.evaluate("async()=>Boolean((await import('/js/shared.js')).state.session.staff)")
    route('overview');mark('لوحة الإدارة داخل نافذة مراسيم المثبّت نفسه','verified')
    report['routeInventory']=page.evaluate("async()=> (await import('/js/admin.js')).adminRoutes")
    for title,fn in [('إعداد سياسة المؤسسة',manage_policy),('إنشاء وتعديل الفرع',branch_demo),
        ('إنشاء وتعديل دور مراجعة التقارير',role_demo),('إنشاء وتعديل القاعة والسعر والسعة',halls),
        ('إضافة خدمة للفرع',lambda:catalog('SERVICE','تنسيق القاعة','DEMOSVC',5000)),
        ('تعديل اسم الخدمة وسعرها',edit_service),('تمييز نموذج تعديل القاعة عن الأسعار',audit_hall_edit_dialog),
        ('زر الأسعار الموسمية المنفصل',audit_hall_seasonal_dialog),('رفع صورة قاعة من ملف',media),
        ('إنشاء وتعديل سجل المورد داخل الإدارة',suppliers),('عميل داخلي ومسودة حجز وتعديلها ومراجعتها وتأكيدها',reservations),
        ('إنشاء مهمة تشغيل إدارية',work),('إصدار عرض سعر',quote),('إصدار فاتورة',invoice),
        ('إنشاء صندوق مالي للفرع من الواجهة',cash_account),('تسجيل دفعة وإظهار حالة المطابقة',receipt),
        ('أرشفة الخدمة والمورد والدور دون حذف التاريخ',archive_unused_records),
        ('تفعيل بوابة العملاء بعد اكتمال الحجز الداخلي',enable_customer_portal),
        ('فتح التقرير وتصدير CSV وPDF',capture_report),('التحقق من ملف APK المصدّر دون تشغيله',apk_export),('إعادة تحميل النظام والتحقق من السجلات المحفوظة',verify_saved_records)]:
        step(title,fn)
    report['notDemonstrated']=['physical Android runtime','independent-server network loss','all possible state/permission permutations']
    report['controlsByRoute']={}
    registered=page.evaluate("async()=> (await import('/js/admin.js')).registeredAdminActions")
    for name in report['routeInventory']:
        try:
            route(name)
            controls=page.locator('#app button, #app [role=button], #app a[href^="#"]').evaluate_all("""els=>els.filter(e=>e.getClientRects().length).map(e=>({label:(e.getAttribute('aria-label')||e.textContent).trim().slice(0,90),action:e.dataset.erpDo||null,disabled:e.disabled===true||e.getAttribute('aria-disabled')==='true',internal:e.tagName==='A'}))""")
            unknown=[c['action'] for c in controls if c['action'] and c['action'] not in registered]
            report['controlsByRoute'][name]={'rendered': 'تعذر فتح هذه الشاشة' not in page.locator('#app').inner_text() and not page_errors,'controls':controls,'unregisteredActions':unknown}
            assert not unknown,('buttons without handlers',name,unknown)
        except Exception as error:
            report['controlsByRoute'][name]={'rendered':False,'error':str(error).splitlines()[0][:180]}
        write()
    from record_role_journeys import run_roles
    role_helpers={name:globals()[name] for name in ['route','click','wait_dialog','choose','fill','submit','row','rs','mark','step']}
    report['roleJourneys']=run_roles(page,role_helpers,report['bookingId'],out)
    from record_native_management import run_management
    report['nativeManagement']=run_management(browser,out,mark)
    page.bring_to_front();route('overview')
    report['guestRoutes']={}
    mark('فتح المسارات العامة والدخول الثلاثة في النافذة نفسها','started')
    route('login','?mode=staff');page.locator('[data-p-action=logout]').first.click()
    page.wait_for_function("async()=>!(await import('/js/shared.js')).state.session.user")
    for dest in ('home','branches','halls','packages','offers','favorites','guide','login?mode=staff','login?mode=customer','login?mode=supplier'):
        name,_,query=dest.partition('?');route(name,'?'+query if query else '')
        if name=='login':page.locator('form[data-p-form=login] [type=submit]').wait_for()
        report['guestRoutes'][dest]=len(page.locator('#app').inner_text().strip())>10 and not page_errors
    assert all(report['guestRoutes'].values())
    route('login','?mode=staff');form=page.locator('form[data-p-form=login]')
    fill(form,'email','demoowner');fill(form,'password',password);form.locator('[type=submit]').click()
    page.wait_for_function("async()=>Boolean((await import('/js/shared.js')).state.session.staff)")
    route('overview');mark('فتح المسارات العامة والدخول الثلاثة في النافذة نفسها','verified')
    failed=[x for x in report['chapters'] if x['status'] in ('not_verified','blocked')]
    failed_routes=[name for name,value in report['controlsByRoute'].items() if not value['rendered']]
    failed_guests=[name for name,value in report['guestRoutes'].items() if not value]
    report['acceptancePassed']=not failed and not failed_routes and not failed_guests and bool(report.get('persistedEvidence')) and all(report['roleJourneys'].values()) and all(report['nativeManagement'].values())
    report['failedChapters']=len(failed)
    write()
    if not report['acceptancePassed']:
        raise AssertionError('Installed UI acceptance failed: '+str([x['title'] for x in failed]+failed_routes+failed_guests))
    print("AUDIT SUMMARY", json.dumps({'chapters':len(report['chapters']), 'admin_routes':len(report['controlsByRoute']), 'guest_routes':len(report['guestRoutes']), 'buttons_inventory_only':sum(len(x.get('controls',[])) for x in report['controlsByRoute'].values())}),flush=True)
    write()
