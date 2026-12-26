"""Test visible administrative operations without recording on the genuine installed local MRASIM server."""
from datetime import datetime, timedelta
from pathlib import Path
import base64
import json
import os
import shutil
import sys
import time
import hashlib
import traceback
import subprocess
from datetime import timezone
from evidence import visible_start,visible_end
from urllib.parse import quote
from playwright.sync_api import sync_playwright
from followup_contract import business_fingerprint, all_roles_passed
from visible_navigation import navigate,close_mobile_drawer, parts

out = Path(sys.argv[1]).resolve()
exports = out / "exports"
exports.mkdir(parents=True,exist_ok=True)
base = "http://127.0.0.1:43789"
report = {"surface":"actual installed MRASIM administration on Windows via visible controls only","uiOnly":True,"navigation":[],"networkErrors":[], "synthetic":True,
          "excluded":[], "chapters":[], "finalCases":{}, "verifiedJourneyActions":[], "dialogProbes":[], "inventoryByState":{}, "recovery":[]}
began = time.monotonic()
def write():
    tmp=out/"functional-audit.tmp"; tmp.write_text(json.dumps(report, ensure_ascii=False, indent=2),encoding="utf-8"); os.replace(tmp,out/"functional-audit.json")
def mark(title,status,reason=""):
    report["chapters"].append({"utc":datetime.now(timezone.utc).isoformat(),"title":title,"status":status,"adminElapsedSeconds":round(time.monotonic()-began,1),"note":reason})
    write()
    safe_console=f"ADMIN CHAPTER {status}: {title} {reason}".encode("utf-8").decode("utf-8")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    print(safe_console,flush=True)
current_actions=set()
write_attempted=False
def selector(s):
    return page.locator(s).first
def action(name, extra=""):
    return selector(f'[data-erp-do="{name}"]{extra}:visible')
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
    page.wait_for_timeout(230)
def enabled_option(parent,name,value):
    loc=parent.locator(f'input[name="{name}"][value="{value}"]').first
    if loc.count(): loc.check(timeout=5000)
def submit(f=None, timeout=9):
    global write_attempted
    write_attempted=True
    f=f or wait_dialog()
    f.locator('button[type=submit]').first.click(timeout=6000)
    invalid=f.locator(':invalid').evaluate_all("(els)=>els.filter(e=>e.name).map(e=>e.name)")
    if invalid: raise AssertionError("حقول النموذج غير الصالحة: "+', '.join(invalid))
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        error=selector('#dialog[open] .form-error:not([hidden])')
        if error.count() and error.is_visible(): raise RuntimeError(error.inner_text()[:180])
        if not dialog().count(): return
        page.wait_for_timeout(160)
    raise AssertionError("لم يُغلق نموذج الحفظ")
def rs(collection):
    return page.evaluate("async k=>{const {state}=await import('/js/shared.js');return state.data[k]||[]}",collection)
def row(collection,key,value):
    limit=time.monotonic()+12
    while time.monotonic()<limit:
        found=[x for x in rs(collection) if str(x.get(key))==str(value)]
        if found:return found[-1]
        page.wait_for_timeout(200)
    raise AssertionError("لم يظهر السجل بعد الحفظ: "+collection)
def route(name,suffix=""):
    page_errors.clear()
    navigate(page,name,suffix,report['navigation'])
    page.wait_for_timeout(250)
def click(name,extra=""):
    locator=action(name,extra); locator.wait_for(state="visible",timeout=12000)
    locator.click(timeout=12000);current_actions.add(name)
    page.wait_for_timeout(270)
def verify_action(name,reason):
    current_actions.add(name)
    report.setdefault('directActionProofs',{})[name]=reason
    report['verifiedJourneyActions']=sorted(set(report['verifiedJourneyActions'])|{name})
    write()
def authoritative_hash():
    try:
        data=page.evaluate("async()=> (await import('/js/shared.js')).state.data")
        return business_fingerprint(data)
    except Exception:return None
def recover_surface():
    # Do not click again while a write may be pending. Read authoritative state first.
    try:
        if dialog().count() and not dialog().locator('[aria-busy=true], button[type=submit]:disabled').count():
            selector('#dialog[open] .dialog-close').click(timeout=2000)
    except Exception:pass
    try:
        page.reload(wait_until='domcontentloaded',timeout=20000)
        page.locator('#app').wait_for(state='visible',timeout=20000)
        page.wait_for_timeout(600)
        page.locator('#app').wait_for(state='visible',timeout=10000)
        if not page.evaluate("async()=>!!(await import('/js/shared.js')).state.session.staff"):login_owner()
    except Exception:
        pass
def snapshot(title,status):
    try:
        img=out/'screenshots'/f'{len(report["chapters"]):04d}-{status}.png';img.parent.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(img),full_page=True,timeout=10000,mask=[page.locator('input[type=password], input[name=token], .erp-copy-value')])
    except Exception:pass
def owner_surface():
    return page.locator('.erp-shell').is_visible() and bool(page.evaluate("async()=>!!(await import('/js/shared.js')).state.session.staff"))
def step(title, fn):
    global write_attempted
    # A failed role switch must not masquerade as dozens of product failures.
    if not owner_surface():
        try:
            login_owner()
            assert owner_surface(), 'Owner UI not restored'
        except Exception as exc:
            snapshot(title,'blocked-owner')
            mark(title,'blocked','Administrator session unavailable; dependent operation not attempted')
            report['finalCases'][title]='BLOCKED';write();return
    if fn in (media,reservations) and not any(x.get('item_code')=='DEMOHALL' for x in rs('items')):
        mark(title,"blocked","تعذر إنشاء القاعة اللازمة للاختبار");report['finalCases'][title]='BLOCKED';write();return
    if fn in (work,quote,invoice,receipt) and not report.get('bookingId'):
        mark(title,"blocked","لم يتوفر حجز تجريبي صالح");report['finalCases'][title]='BLOCKED';write();return
    ev=visible_start(page,out,title,'functional');
    for attempt in (1,2):
        current_actions.clear(); write_attempted=False; before=authoritative_hash();mark(title,"started" if attempt==1 else "retry")
        try:
            fn();snapshot(title,'verified');mark(title,"verified")
            report['finalCases'][title]='PASS';report['verifiedJourneyActions']=sorted(set(report['verifiedJourneyActions'])|current_actions);visible_end(page,out,ev,True,sorted(current_actions),report.get('directActionProofs',{}));write();return
        except Exception as err:
            local=str(err).splitlines()[0] if str(err) else type(err).__name__
            if any(s in local.lower() for s in ('password','token','secret','cookie')):local=type(err).__name__
            snapshot(title,'attempt-failed')
            # After uncertain write, only retry if an authoritative state read confirms the business collections did not change.
            after=authoritative_hash()
            recover_surface()
            confirmed=authoritative_hash()
            if attempt==1 and not write_attempted and before and before==after==confirmed:
                report['recovery'].append({'case':title,'mechanism':'reload + authoritative unchanged-state verification','reason':local[:220]})
                mark(title,"recovered-surface",local[:220]);continue
            mark(title,"not_verified",local[:220]);report['finalCases'][title]='FAIL';write();return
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
    if not any(x.get('unit_code')=='DEMOB' for x in rs('branches')):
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
def catalog(kind,name,code,price,capacity=None,branch_id=None,publish=False,offering=None):
    existing=[x for x in rs('items') if x.get('item_code')==code]
    if existing:return existing[-1]
    route('resources' if kind=='HALL' else 'services')
    page.locator('a[href*="#/resource-edit"][href*="kind='+kind+'"]').first.click(timeout=7000)
    page.get_by_role('button',name='إضافة البيانات',exact=True).click(timeout=7000)
    f=wait_dialog()
    fill(f,'name',name);fill(f,'item_code',code);choose(f,'item_kind',kind)
    choose(f,'unit_id',branch_id or row('branches','unit_code','DEMOB')['id'])
    if publish:f.locator('[name=is_public]').check()
    if offering is not None:choose(f,'offering',offering)
    fill(f,'base_price',price)
    if capacity: fill(f,'capacity',capacity)
    submit(f);return row('items','item_code',code)
def halls():
    record=catalog('HALL','قاعة الياسمين التجريبية','DEMOHALL',80000,100)
    route('resource-edit','/'+record['id']);click('catalog-save')
    f=wait_dialog();fill(f,'capacity','120');fill(f,'base_price','85000');submit(f)
    record=row('items','item_code','DEMOHALL')
    assert int(record['capacity'])==120
def second_hall():
    item=catalog('HALL','قاعة الورد التجريبية','DEMOHALLB',75000,90)
    assert item['item_code']=='DEMOHALLB'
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
    global write_attempted
    date=datetime.now()+timedelta(days=12)
    route('booking-new')
    f=selector('form[data-erp-submit="booking-save"]')
    choose(f,'resource_id',row('items','item_code','DEMOHALL')['id']);choose(f,'event_type','WEDDING')
    fill(f,'start',date.strftime('%Y-%m-%d')+'T17:00');fill(f,'end',date.strftime('%Y-%m-%d')+'T21:00')
    fill(f,'customer_name','عميل تجربة الياسمين');fill(f,'phone','777000001');fill(f,'expected_guests','45')
    fill(f,'requirements','تجهيز الطاولات قبل المناسبة\nالتحقق من مخارج الطوارئ')
    write_attempted=True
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
    route('tasks')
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
    route('report-bookings');f=page.locator('form[data-erp-report]')
    fill(f,'from',start);fill(f,'to',end);f.locator('button[type=submit]').click()
    page.wait_for_timeout(400)
    link=selector('a[href*="format=csv"]')
    with page.expect_download(timeout=12000) as info: link.click()
    download=info.value
    target=exports/'MRASIM_Demo_Bookings.csv';download.save_as(target);assert target.stat().st_size>5
    report.setdefault('exports',[]).append(target.name)
    link=selector('a[href*="print.php"][href*="type=report"]:not([href*="format=csv"])')
    if not link.count(): return
    with page.expect_popup(timeout=9000) as info: link.click()
    printable=info.value
    printable.wait_for_load_state()
    assert printable.locator('body').inner_text().strip()
    report['printPreviewVerified']=True
    report['pdfExportStatus']='NOT_VERIFIED_BY_NATIVE_PRINT_DIALOG'
    printable.screenshot(path=str(exports/'MRASIM_Print_Preview.png'),full_page=True)
    worker=subprocess.Popen(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(Path(__file__).with_name('native-print-ui.ps1')),'-OutputFile',str(exports/'MRASIM_Native_Report.pdf'),'-Evidence',str(out)])
    try:
        printable.bring_to_front();printable.locator('#print-document').wait_for(state='visible',timeout=10000);printable.locator('#print-document').click(timeout=10000)
        assert worker.wait(timeout=120)==0 and (exports/'MRASIM_Native_Report.pdf').read_bytes().startswith(b'%PDF-'),'Native print dialog did not produce PDF'
        report['pdfExportStatus']='VERIFIED_VIA_NATIVE_DIALOG'
    finally:
        if worker.poll() is None:worker.kill();worker.wait()
        printable.close()
def apk_export():
    desktop=Path.home()/'Desktop'/'MRASIM-Android'
    existing=[Path(os.environ["MRASIM_QA_APK"])] if os.environ.get("MRASIM_QA_APK") else list(desktop.glob('*.apk'))
    assert existing and existing[0].stat().st_size>1024, "لم يظهر ملف APK المصدّر أثناء التهيئة"
    target=exports/'MRASIM_Demo_Organization.apk';shutil.copyfile(existing[0],target)
    report.setdefault('exports',[]).append(target.name)

def maintenance_blackout():
    hall=row('items','item_code','DEMOHALL')
    when=(datetime.now()+timedelta(days=61)).strftime('%Y-%m-%d')
    before={x['id'] for x in rs('blocks')}
    route('blackouts');click('block');f=wait_dialog()
    choose(f,'resource_id',hall['id']);fill(f,'start',when+'T08:00');fill(f,'end',when+'T10:00')
    fill(f,'reason','B35 continuation maintenance');submit(f)
    matches=[x for x in rs('blocks') if x['id'] not in before and x.get('resource_id')==hall['id'] and x.get('block_kind')=='BLACKOUT' and x.get('state')=='ACTIVE']
    assert len(matches)==1,'Expected exactly one new active blackout'
    report['continuationBlackoutId']=matches[0]['id'];write()
    verify_action('block','New ACTIVE blackout persisted for the chosen hall after visible submission')

def maintenance_release():
    bid=report.get('continuationBlackoutId')
    assert bid,'No independently verified blackout fixture'
    route('blackouts');click('unblock',f'[data-id="{bid}"]');f=wait_dialog()
    if f.locator('[name=reason]').count():fill(f,'reason','B35 continuation maintenance complete')
    submit(f);assert row('blocks','id',bid)['state']=='RELEASED'
    verify_action('unblock','Same persisted blackout became RELEASED after visible action')

def document_revision():
    docs=rs('documents')
    # Original quote may have an issued dependent invoice; that must be rejected
    # by business rules. Use the independent customer quote instead.
    dependent={d.get('related_doc_id') for d in docs if d.get('state')=='ISSUED'}
    previous={d.get('previous_doc_id') for d in docs}
    candidates=[d for d in docs if d.get('doc_kind')=='QUOTE' and d.get('state')=='ISSUED' and d['id'] not in dependent and d['id'] not in previous]
    assert candidates,'No issued quote without issued dependents'
    original=candidates[0]['id'];prior=row('documents','id',original)
    before={x['id'] for x in rs('documents')}
    route('document','/'+original);click('doc-revise',f'[data-id="{original}"]')
    f=wait_dialog();fill(f,'reason','B35 continuation revision test');submit(f)
    new=[x for x in rs('documents') if x['id'] not in before and x.get('previous_doc_id')==original]
    assert len(new)==1 and new[0]['state']=='DRAFT','Revision did not preserve original and create draft'
    assert row('documents','id',original)['state']=='ISSUED'
    report['continuationRevisionId']=new[0]['id'];write()
    verify_action('doc-revise','A new linked DRAFT revision was saved while the original remains ISSUED')

def document_revision_edit():
    did=report.get('continuationRevisionId')
    assert did,'No independently verified revision fixture'
    prior=row('documents','id',did);assert prior['state']=='DRAFT'
    route('document','/'+did);click('doc-edit',f'[data-id="{did}"]')
    f=wait_dialog();fill(f,'terms','B35 continuation edited terms');submit(f)
    saved=row('documents','id',did)
    assert saved['state']=='DRAFT' and int(saved['row_version'])>int(prior['row_version'])
    assert 'B35 continuation edited terms' in json.dumps(saved.get('terms_snapshot'),ensure_ascii=False)
    verify_action('doc-edit','Draft edit persisted new terms and advanced row version')

def continuation_branch_move():
    root=page.evaluate("async()=> (await import('/js/shared.js')).state.data.org.id")
    parent=row('branches','unit_code','DEMOB')
    route('branch-edit');click('branch-save');f=wait_dialog()
    fill(f,'display_name','B35 continuation branch');fill(f,'unit_code','B35MOVE')
    if f.locator('[name=parent_id]').count():choose(f,'parent_id',root)
    submit(f);record=row('branches','unit_code','B35MOVE')
    assert record['parent_id']==root,'New move fixture must begin under organization'
    route('branch-edit','/'+record['id']);click('branch-move',f'[data-id="{record["id"]}"]');f=wait_dialog()
    choose(f,'parent_id',parent['id']);fill(f,'reason','B35 continuation branch move');submit(f)
    assert row('branches','id',record['id'])['parent_id']==parent['id']
    verify_action('branch-move','New synthetic branch moved under verified destination')

def continuation_work_draft():
    bid=bids();route('tasks')
    click('work-new');f=wait_dialog();choose(f,'booking_id',bid);choose(f,'work_kind','INTERNAL_TASK')
    fill(f,'title','B35 continuation work draft');fill(f,'due_at',(datetime.now()+timedelta(days=8)).strftime('%Y-%m-%dT15:00'))
    if f.locator('[name=line_description]').count():fill(f,'line_description','B35 continuation internal task')
    f.locator('input[name=draft]').check();submit(f)
    record=row('workOrders','title','B35 continuation work draft')
    assert record['state']=='DRAFT'
    report['continuationWorkId']=record['id'];write()

def continuation_work_edit():
    wid=report.get('continuationWorkId');assert wid,'No draft work fixture'
    route('work','/'+wid);click('work-edit',f'[data-id="{wid}"]');f=wait_dialog()
    fill(f,'title','B35 continuation work edited');submit(f)
    saved=row('workOrders','id',wid)
    assert saved['title']=='B35 continuation work edited' and saved['state']=='DRAFT'
    verify_action('work-edit','Synthetic saved draft retained its ID and new title')

def continuation_work_issue():
    wid=report.get('continuationWorkId');assert wid,'No draft work fixture'
    route('work','/'+wid);click('work-issue',f'[data-id="{wid}"]');submit()
    assert row('workOrders','id',wid)['state']=='ISSUED'
    verify_action('work-issue','Synthetic draft issued via actual admin action')

def continuation_work_progress():
    wid=report.get('continuationWorkId');assert wid,'No issued work fixture'
    route('work','/'+wid);click('work-progress',f'[data-id="{wid}"]');f=wait_dialog()
    fill(f,'progress','35');fill(f,'note','B35 continuation progress test');submit(f)
    assert row('workOrders','id',wid)['state']=='IN_PROGRESS'
    assert any(x.get('work_order_id')==wid and x.get('state')=='IN_PROGRESS' for x in rs('workLines'))
    verify_action('work-progress','Order and a linked work line moved to IN_PROGRESS')

def continuation_internal_line():
    wid=report.get('continuationWorkId');assert wid,'No synthetic work fixture'
    lines=[x for x in rs('workLines') if x.get('work_order_id')==wid and x.get('state') in ('OPEN','IN_PROGRESS')]
    assert lines,'No open line in synthetic work'
    lid=lines[0]['id'];route('work','/'+wid)
    click('internal-line',f'[data-line="{lid}"][data-done="1"]');submit()
    assert row('workLines','id',lid)['state']=='ACCEPTED'
    click('internal-line',f'[data-line="{lid}"][data-done="0"]');submit()
    assert row('workLines','id',lid)['state']=='OPEN'
    verify_action('internal-line','Same line accepted, then reopened and persisted OPEN')

def continuation_work_reassign():
    wid=report.get('continuationWorkId');assert wid,'No synthetic work fixture'
    owner=page.evaluate("async()=> (await import('/js/shared.js')).state.session.user.id")
    route('work','/'+wid);click('work-reassign',f'[data-id="{wid}"]')
    f=wait_dialog();choose(f,'assignee_user_id',owner);fill(f,'reason','UI-only synthetic reassignment');submit(f)
    assert row('workOrders','id',wid)['assignee_user_id']==owner
    verify_action('work-reassign','Actual visible assignment saved the selected staff identity')

def continuation_work_cancel():
    wid=report.get('continuationWorkId');assert wid,'No synthetic work fixture'
    route('work','/'+wid);click('work-cancel',f'[data-id="{wid}"]');f=wait_dialog()
    fill(f,'reason','B35 continuation cancellation');submit(f)
    assert row('workOrders','id',wid)['state']=='CANCELLED'
    verify_action('work-cancel','Synthetic work cancelled; persisted record remains')

def continuation_complaint():
    bid=bids();route('complaints');click('complaint-new');f=wait_dialog()
    choose(f,'booking_id',bid);fill(f,'title','B36 UI-only synthetic complaint')
    fill(f,'specification','Synthetic test complaint for the real recorded booking');submit(f)
    saved=row('workOrders','title','B36 UI-only synthetic complaint')
    assert saved['booking_id']==bid and saved['work_kind']=='COMPLAINT'
    verify_action('complaint-new','Visible complaint saved against the chosen booking')

def continuation_requirements():
    bid=bids();route('event','/'+bid);click('requirements-build',f'[data-id="{bid}"]');submit()
    records=[r for r in rs('workOrders') if r.get('booking_id')==bid and str(r.get('order_no','')).startswith('REQ-')]
    assert len(records)==1
    assert any(x.get('work_order_id')==records[0]['id'] for x in rs('workLines'))
    verify_action('requirements-build','Visible requirements action displayed one linked persisted requirements order with lines')

def continuation_cash_close_request():
    account=row('accounts','account_code','DEMOBOX')
    route('cash-close');click('cash-request',f'[data-id="{account["id"]}"]');f=wait_dialog()
    choose(f,'account_id',account['id'])
    day=(datetime.now()-timedelta(days=1)).strftime('%Y-%m-%d')
    fill(f,'from',day+'T10:00');fill(f,'to',day+'T11:00');fill(f,'counted_amount','0')
    if f.locator('[name=reason]').count():fill(f,'reason','B36 synthetic cash closing request')
    before={r['id'] for r in rs('approvals')};submit(f)
    saved=[r for r in rs('approvals') if r['id'] not in before and r.get('decision_kind')=='CASH_CLOSE' and r.get('state')=='PENDING']
    assert len(saved)==1
    assert saved[0].get('request_summary',{}).get('account_id')==account['id']
    verify_action('cash-request','Visible cash closing request produced a pending independent approval for the selected account')

def continuation_org_setup():
    route('setup');click('org-setup');f=wait_dialog()
    fill(f,'hold_minutes','25');submit(f)
    updated=page.evaluate("async()=> (await import('/js/shared.js')).state.data")
    assert int(updated['org']['hold_minutes'])==25
    verify_action('org-setup','Actual setup save persisted a new hold duration via server read')

def continuation_attach_booking():
    bid=bids()
    stock=Path(os.environ.get('MRASIM_QA_INSTALL',str(Path(os.environ['ProgramFiles'])/'MRASIM')))/'public'/'assets'/'mrasim-startup.png'
    attach=out.parent/'B35_Continuation_Booking_Proof.png';shutil.copyfile(stock,attach)
    route('booking','/'+bid);click('attach',f'[data-target="booking"][data-id="{bid}"]')
    f=wait_dialog();choose(f,'file_purpose','CUSTOMER_DOCUMENT')
    f.locator('input[name=attachment]').set_input_files(str(attach));submit(f)
    saved=row('attachments','original_name',attach.name)
    assert saved['state']=='CLEAN' and saved['target_booking_id']==bid
    verify_action('attach','Actual attachment upload saved CLEAN file on correct booking')

def continuation_mobile_navigation():
    try:
        page.set_viewport_size({'width':430,'height':932});route('overview')
        nav=page.locator('[data-menu]:visible').first
        assert nav.is_visible(),'Mobile menu is not visible'
        if nav.get_attribute('aria-expanded')=='true':close_mobile_drawer(page)
        nav.click(timeout=5000);page.locator('[data-menu][aria-expanded=true]').wait_for(state='visible',timeout=5000)
        page.locator('#erp-side').wait_for(state='visible',timeout=5000)
        assert page.locator('[data-erp-shell]').evaluate("(e)=>e.classList.contains('nav-open')")
        close_mobile_drawer(page);assert nav.get_attribute('aria-expanded')=='false'
        assert page.locator('.erp-scrim').is_hidden()
        assert not page.locator('[data-erp-shell]').evaluate("(e)=>e.classList.contains('nav-open')")
        verify_action('toggle-nav','Mobile administrative menu opened and closed with matching ARIA state')
    finally:page.set_viewport_size({'width':1440,'height':1000})

def continuation_logout():
    route('overview')
    button=page.locator('[data-erp-do="log-out"]').first
    if not button.is_visible():
        owner=page.locator('details').filter(has=page.locator('[data-erp-do="log-out"]')).first
        owner.locator('summary').click(timeout=6000)
    click('log-out')
    page.wait_for_url('**/#/login?mode=staff',timeout=15000)
    assert page.locator('form[data-p-form=login]').is_visible()
    assert not page.evaluate("async()=>Boolean((await import('/js/shared.js')).state.session.user)")
    verify_action('log-out','Actual admin menu logout invalidated server session')
    login_owner()

def login_owner():
    if owner_surface():
        route('overview');return
    if page.url=='about:blank' or not page.locator('#app').count():
        page.goto(base+'/#/login?mode=staff',wait_until='domcontentloaded',timeout=30000)
    elif page.evaluate("async()=>!!(await import('/js/shared.js')).state.session.user"):
        navigate(page,'profile',trail=report['navigation'])
        page.locator('[data-p-action=logout]:visible').first.click(timeout=10000)
        from remaining_ui import wait_rendered
        wait_rendered(page,"async()=>!(await import('/js/shared.js')).state.session.user",timeout=15)
    if not page.locator('form[data-p-form=login]').is_visible():
        navigate(page,'login','?mode=staff',report['navigation'])
    elif 'mode=staff' not in page.url:
        link=page.locator('a[href="#/login?mode=staff"]:visible').first
        if link.count():link.click(timeout=10000)
    f=selector('form[data-p-form="login"]')
    f.wait_for(state='visible',timeout=30000)
    f.locator('input[name=email]').fill('qaowner')
    f.locator('input[name=password]').fill(os.environ['QA_OWNER_PASSWORD'])
    f.locator('button[type=submit]').click()
    selector('.erp-shell').wait_for(timeout=45000)
    assert page.evaluate("async()=>!!(await import('/js/shared.js')).state.session.staff")
    route('overview')

# Actions verified by opening and cancelling a dialog are deliberately not counted as business-operation passes.
SAFE_DIALOGS=set("""block unblock booking-state booking-time booking-answer link-client doc-new doc-edit doc-issue doc-accept doc-revise org-setup org-policy branch-save branch-move invite user-state role-save grant-save grant-revoke catalog-save catalog-price media-upload supplier-save beneficiary-change work-new work-edit work-issue work-progress work-reassign work-complete work-cancel work-submit complaint-new event-end line-inspect internal-line line-check line-exception approval-decide finance-account cash-request receipt-new finance-match finance-source expense-new finance-execute finance-advance finance-credit finance-reverse finance-transfer finance-cancel attach""".split())
def inventory_controls():
    return page.locator('#app button, #app a[href], #app input, #app select, #app textarea, #app summary, #app [role=button], #app [role=tab], #app [contenteditable], dialog[open] input, dialog[open] select, dialog[open] textarea, dialog[open] button').evaluate_all("""els=>els.filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>({tag:e.tagName,label:(e.getAttribute('aria-label')||e.getAttribute('title')||e.labels?.[0]?.textContent||e.textContent||e.name||'').trim().slice(0,100),name:e.name||null,type:e.type||null,action:e.dataset.erpDo||e.dataset.pAction||null,command:e.dataset.command||null,id:e.dataset.id||null,href:e.tagName==='A'?e.getAttribute('href'):null,disabled:!!e.disabled||e.getAttribute('aria-disabled')==='true',required:!!e.required}))""")
def safe_probe(name, ctl, key):
    if not ctl['action'] in SAFE_DIALOGS or ctl['disabled']:return
    actname=ctl['action']
    locator=page.locator('[data-erp-do="'+actname+'"]')
    if ctl['id']:locator=locator.and_(page.locator('[data-id="'+ctl['id']+'"]'))
    if ctl['command']:locator=locator.and_(page.locator('[data-command="'+ctl['command']+'"]'))
    visible=next((locator.nth(i) for i in range(locator.count()) if locator.nth(i).is_visible() and locator.nth(i).is_enabled()),None)
    if visible is None:return
    record={'route':name,'action':actname,'command':ctl['command'],'entity':ctl['id'],'context':key,'status':'NOT_RUN'}
    before=authoritative_hash()
    try:
        visible.click(timeout=5000); form=dialog()
        if form.is_visible():
            record['fields']=inventory_controls()
            page.locator('#dialog[open] .dialog-close').click(timeout=4000)
            page.locator('#dialog[open]').wait_for(state='hidden',timeout=3000)
            after=authoritative_hash()
            record['status']='OPEN_CANCELLED_NO_BUSINESS_CHANGE' if before and before==after else 'OPEN_CANCELLED_UNVERIFIED_STATE'
        else:record['status']='NO_DIALOG_OR_CONDITIONAL_ACTION'
    except Exception as e:
        record['status']='PROBE_FAILED';record['reason']=type(e).__name__
        recover_surface()
    report['dialogProbes'].append(record);write()
def dynamic_inventory():
    # Details are visited with persisted record IDs, not just empty placeholders.
    collection={'booking':'bookings','booking-new':'bookings','booking-change':'bookings','event':'bookings','document':'documents','work':'workOrders','approval':'approvals','supplier':'suppliers','account-user':'users','role-permissions':'roles','resource-edit':'items','branch-edit':'branches','audit-event':'audit'}
    names=page.evaluate("async()=> (await import('/js/admin.js')).adminRoutes")
    registered=page.evaluate("async()=> (await import('/js/admin.js')).registeredAdminActions")
    report['registeredAdminActions']=registered; report['routeInventory']=names
    tested=set()
    image_dir=out/'route-screenshots';image_dir.mkdir(exist_ok=True)
    for width,height in [(1440,1000),(430,932)]:
        page.set_viewport_size({'width':width,'height':height})
        for name in names:
            # Standalone core must not fabricate independent authority navigation.
            if name in ('branch-intents','branch-external-access','branch-external-recovery'):
                report.setdefault('conditionalInventoryExclusions',{})[f'{width}x{height}:{name}']={'reason':'Requires verified independent branch/center runtime; tested in separate lanes'}
                assert not page.locator('a[href^="#/'+name+'"]:visible').count(),'Independent-only route exposed to standalone owner'
                continue
            records=rs(collection[name]) if name in collection else []
            if name=='booking-new':records=[x for x in records if x.get('state')=='DRAFT']
            if name=='booking-change':
                # The product deliberately omits the change link for terminal bookings.
                # Record the exclusion, never fabricate a hidden route or a PASS for it.
                terminal=[x for x in records if x.get('state') not in ('DRAFT','UNDER_REVIEW','AWAITING_ALTERNATIVE','ON_HOLD','CONFIRMED','IN_PROGRESS')]
                for x in terminal:
                    report.setdefault('conditionalInventoryExclusions',{})[f'{width}x{height}:{name}/{x["id"]}']={'state':x.get('state'),'reason':'No change control offered by design for terminal booking'}
                records=[x for x in records if x not in terminal]
            distinct={}
            for row_ in records:
                if row_.get('id'):distinct.setdefault(str(row_.get('state',row_.get('doc_kind',row_.get('item_kind','DEFAULT')))),row_)
            if name=='booking-change' and not records:continue
            if name in collection and not records and name not in ('booking-new','branch-edit','resource-edit','account-user','work'):
                report['inventoryByState'][f'{width}x{height}:{name}']={'status':'NO_FIXTURE','reason':'No persisted example reachable via UI'};write();continue
            variants=([''] if not records else [])+['/'+x['id'] for x in list(distinct.values())[:8]]
            for variant in variants:
                key=f'{width}x{height}:{name}{variant}'
                try:
                    try:route(name,variant)
                    except AssertionError:
                        # Reopen and clear the visible booking list filters if
                        # an earlier inventory probe left a scoped list.
                        if name!='booking-new' or not variant:raise
                        route('bookings')
                        reset=page.get_by_role('link',name='مسح',exact=True)
                        if reset.count() and reset.first.is_visible():reset.first.click()
                        route(name,variant)
                    page.locator('#app').wait_for(state='visible',timeout=12000)
                    body=page.locator('#app').inner_text(); controls=inventory_controls()
                    rendered=bool(body.strip()) and 'تعذر فتح هذه الشاشة' not in body and not page_errors
                    missing='السجل غير متاح' in body
                    unknown=sorted({c['action'] for c in controls if c['action'] and c['action'] not in registered and c['tag']=='BUTTON'})
                    report['inventoryByState'][key]={'status':'FAIL' if not rendered or unknown or (variant and missing) else 'EMPTY_DETAIL' if missing else 'RENDERED','controls':controls,'unknownActions':unknown}
                    img=image_dir/f'{hashlib.sha256(key.encode()).hexdigest()[:14]}.png'
                    page.screenshot(path=str(img),full_page=True,timeout=10000,mask=[page.locator('input[type=password], input[name=token], .erp-copy-value')])
                    report['inventoryByState'][key]['screenshot']=img.name
                    # Use a fresh matching context for an action/type/state rather than thousands of identical menu links.
                    if width==1440 and rendered and not missing:
                        for c in controls:
                            t=(name,c['action'],c['command'],bool(variant))
                            if c['action'] and t not in tested:
                                tested.add(t);route(name,variant);safe_probe(name,c,key)
                except Exception as e:
                    report['inventoryByState'][key]={'status':'NOT_REACHED_VIA_VISIBLE_UI','reason':type(e).__name__+': '+str(e).splitlines()[0][:180]}
                    try: page.screenshot(path=str(image_dir/f'{hashlib.sha256(key.encode()).hexdigest()[:14]}-failed.png'),full_page=True,timeout=4000)
                    except Exception: pass
                write()
    page.set_viewport_size({'width':1440,'height':1000})
    seen={c.get('action') for v in report['inventoryByState'].values() for c in v.get('controls',[]) if c.get('action')}
    verified=set(registered)&set(report['verifiedJourneyActions'])
    report['coverage']={'registered':len(registered),'visibleKeys':sorted(set(registered)&seen),'verifiedJourneyKeys':sorted(verified),'registeredNotObserved':sorted(set(registered)-(seen|verified)),'notYetVerifiedInJourney':sorted(set(registered)-verified)}
    report['actionMatrix']=[]
    for name in sorted(registered):
        probes=sorted({r['status'] for r in report['dialogProbes'] if r.get('action')==name})
        report['actionMatrix'].append({'action':name,'status':'VERIFIED_JOURNEY' if name in verified else 'VISIBLE_NOT_VERIFIED' if name in seen else 'NOT_OBSERVED',
            'proof':report.get('directActionProofs',{}).get(name),'probeStatuses':probes})
    (out/'action-matrix.json').write_text(json.dumps(report['actionMatrix'],ensure_ascii=False,indent=2),encoding='utf-8')
    write()
def guest_inventory():
    from collections import deque
    link=page.locator('a[href="#/home"]:visible').first
    if not link.count():raise AssertionError('Visible public portal navigation unavailable')
    href=link.get_attribute('href')
    assert href=='#/home'
    guest=browser.new_context(viewport={'width':1440,'height':1000})
    g=guest.new_page();report['guestRoutes']={}
    try:
        g.goto(base+'/'+href,timeout=30000)
        g.locator('#app').wait_for(state='visible',timeout=15000)
        for w,h in [(1440,1000),(430,932)]:
            g.set_viewport_size({'width':w,'height':h})
            queue=deque([('home','')]);seen=set()
            while queue and len(seen)<45:
                name,suffix=queue.popleft();key=f'{w}x{h}:{name}{suffix}'
                if key in seen:continue
                seen.add(key)
                try:
                    navigate(g,name,suffix)
                    body=g.locator('#app').inner_text()
                    report['guestRoutes'][key]={'status':'RENDERED' if len(body.strip())>10 and 'تعذر فتح هذه الشاشة' not in body else 'FAIL','controls':g.locator('#app button,#app a[href]').count()}
                    # Only publicly visible navigation links; do not invent paths or invoke backend methods.
                    for val in g.locator('#app a[href^="#/"]:visible').evaluate_all("els=>els.map(e=>e.getAttribute('href'))"):
                        p,q=parts(val)
                        if p and not q and p.count('/')==1 and p.split('/')[1] in ('home','catalog','branches','halls','packages','offers','favorites','guide','login','signup'):
                            queue.append((p.split('/')[1],''))
                except Exception as exc:report['guestRoutes'][key]={'status':'UNREACHABLE_VISIBLE_LINK','reason':type(exc).__name__}
                write()
    finally:guest.close()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="msedge",headless=False,args=['--start-maximized','--no-first-run','--disable-features=Translate,TranslateUI','--disable-translate'])
    context=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
    page=context.new_page();page.set_default_timeout(10000);page_errors=[]
    page.on('pageerror',lambda error:page_errors.append(type(error).__name__))
    def observed_response(response):
        try:
            u=response.url
            if '/api.php' not in u:return
            ct=response.headers.get('content-type','')
            if response.status==200 and 'json' in ct.lower():
                report['observedJsonResponses']=report.get('observedJsonResponses',0)+1
            if response.status>=400 or 'json' not in ct.lower():
                report['networkErrors'].append({'status':response.status,'contentType':ct[:120],'path':'/api.php'})
                write()
        except Exception:pass
    page.on('response',observed_response)
    planned_network_requests=set()
    def observe_failed_request(request):
        if request in planned_network_requests:
            planned_network_requests.discard(request)
            report.setdefault('plannedNetworkFaults',[]).append({'reason':'Synthetic single reconnect session-read outage','path':request.url.split('?')[0],'error':request.failure})
            return
        report['networkErrors'].append({'status':'NETWORK_FAILED','path':request.url.split('?')[0].split('#')[0],'error':request.failure,'elapsedSeconds':round(time.monotonic()-began,1)})
    page.on('requestfailed',observe_failed_request)
    login_owner();mark('لوحة الإدارة عبر Edge على الخادم المثبت (ليست نافذة Native)','verified')
    if os.environ.get('MRASIM_TARGETED_CATALOG')=='1':
        report['surface']='FINAL_INSTALLER_UI: targeted catalog booking only; prior 175 accepted cases are not repeated'
        try:
            branch_demo();halls()
            branch=row('branches','unit_code','DEMOB');hall=row('items','item_code','DEMOHALL')
            route('branch-edit','/'+branch['id']);click('branch-save');form=wait_dialog()
            form.locator('[name=public_listing]').check();submit(form)
            route('resource-edit','/'+hall['id']);click('catalog-save');form=wait_dialog()
            form.locator('[name=is_public]').check();submit(form)
            assert int(row('branches','id',branch['id']).get('public_listing') or 0)==1
            assert int(row('items','id',hall['id']).get('is_public') or 0)==1
            from expanded_catalog import run_expanded_catalog
            report['expandedCatalog']=run_expanded_catalog(globals(),targeted_only=True)
        except Exception as exc:
            report['expandedCatalog']={'accepted':False,'failure':type(exc).__name__,'failure_phase':'visible-owner-preparation'};snapshot('targeted-catalog-preparation','failed')
        report['acceptancePassed']=report['expandedCatalog']['accepted'] is True
        report['targetedCatalogOnly']=True
        write();browser.close();sys.exit(0 if report['acceptancePassed'] else 2)
    if os.environ.get('MRASIM_TARGETED_FINAL_SUPPLEMENT')=='1':
        report['surface']='FINAL_INSTALLER_UI: targeted Android-only visible APK preconditions; not a full core replay'
        def publish_targeted():
            branch=row('branches','unit_code','DEMOB')
            route('branch-edit','/'+branch['id']);click('branch-save');f=wait_dialog()
            f.locator('input[name=public_listing]').check();submit(f)
            assert int(row('branches','id',branch['id']).get('public_listing') or 0)==1
            for code in ('DEMOHALL','DEMOHALLB'):
                item=row('items','item_code',code);route('resource-edit','/'+item['id']);click('catalog-save');f=wait_dialog()
                f.locator('input[name=is_public]').check();submit(f)
                assert int(row('items','id',item['id']).get('is_public') or 0)==1
        for title,fn in [('إعداد سياسة المؤسسة',manage_policy),('إنشاء وتعديل الفرع',branch_demo),('إنشاء وتعديل القاعة والسعر والسعة',halls),('إنشاء القاعة الثانية بهوية مستقلة',second_hall),('تفعيل بوابة العملاء',enable_customer_portal),('نشر الفرع والقاعتين',publish_targeted)]:
            step(title,fn)
        prepared=len(report['finalCases'])==6 and all(x=='PASS' for x in report['finalCases'].values())
        report['targetedFixturesPrepared']=prepared
        report['acceptancePassed']=prepared
        report['targetedAndroidOnly']=True
        write();browser.close();sys.exit(0 if report['acceptancePassed'] else 2)
    if os.environ.get('MRASIM_SOURCE_APK_PREFLIGHT')=='1':
        report['surface']='ENGINEERING_SOURCE: visible hall fixtures only for native APK export preflight'
        for title,fn in [('إعداد سياسة المؤسسة',manage_policy),('إنشاء وتعديل الفرع',branch_demo),('إنشاء وتعديل القاعة والسعر والسعة',halls),('إنشاء القاعة الثانية بهوية مستقلة',second_hall)]:
            step(title,fn)
        report['acceptancePassed']=len(report['finalCases'])==4 and all(x=='PASS' for x in report['finalCases'].values())
        write();browser.close();sys.exit(0 if report['acceptancePassed'] else 2)
    if os.environ.get('MRASIM_MATRIX_ONLY')=='1':
        from portal_branch_matrix import run_matrix
        try:
            report['portalBranchMatrix']=run_matrix(globals());report['acceptancePassed']=report['portalBranchMatrix']['accepted']
        except Exception as e:
            report['portalBranchMatrix']={'accepted':False,'error':type(e).__name__};snapshot('portal-and-branch-matrix','failed');report['acceptancePassed']=False
        write();browser.close();sys.exit(0 if report['acceptancePassed'] else 2)
    from portal_branch_matrix import initial_pair
    initial_pair(globals(),'10')
    for title,fn in [('إعداد سياسة المؤسسة',manage_policy),('إنشاء وتعديل الفرع',branch_demo),
        ('إنشاء وتعديل دور مراجعة التقارير',role_demo),('إنشاء وتعديل القاعة والسعر والسعة',halls),
        ('إنشاء القاعة الثانية بهوية مستقلة',second_hall),('إضافة خدمة للفرع',lambda:catalog('SERVICE','تنسيق القاعة','DEMOSVC',5000)),
        ('تمييز نموذج تعديل القاعة عن الأسعار',audit_hall_edit_dialog),
        ('زر الأسعار الموسمية المنفصل',audit_hall_seasonal_dialog),('رفع صورة قاعة من ملف',media),
        ('إنشاء وتعديل سجل المورد داخل الإدارة',suppliers),('عميل داخلي ومسودة حجز وتعديلها ومراجعتها وتأكيدها',reservations),
        ('إنشاء مهمة تشغيل إدارية',work),('إصدار عرض سعر',quote),('إصدار فاتورة',invoice),
        ('إنشاء صندوق مالي للفرع من الواجهة',cash_account),('تسجيل دفعة وإظهار حالة المطابقة',receipt),
        ('أرشفة الخدمة والمورد والدور دون حذف التاريخ',archive_unused_records),
        ('تفعيل بوابة العملاء بعد اكتمال الحجز الداخلي',enable_customer_portal),
        ('فتح التقرير وتصدير CSV ومعاينة الطباعة',capture_report)]:
        try:step(title,fn)
        except Exception as exc:mark(title,'not_verified',type(exc).__name__);report['finalCases'][title]='FAIL';recover_surface();write()
    try:
        if report.get('bookingId'):
            from role_journeys import run_roles
            report['roleJourneys']=run_roles(page,globals(),report['bookingId'],out)
        else:report['roleJourneys']={'status':'BLOCKED','reason':'No confirmed booking'}
    except Exception as e:report['roleJourneys']={'status':'FAIL','reason':type(e).__name__};snapshot('roles','failed')
    finally:
        write()
        try:login_owner()
        except Exception:recover_surface()
    for title,fn in [('حظر فترة صيانة فعلية',maintenance_blackout),('تحرير فترة الصيانة نفسها',maintenance_release),
        ('إنشاء إصدار بديل مع حفظ الأصل',document_revision),('تعديل مسودة الإصدار البديل',document_revision_edit),
        ('نقل فرع مستقل تجريبي',continuation_branch_move),('إنشاء مسودة عمل مستقلة',continuation_work_draft),
        ('تعديل مسودة العمل',continuation_work_edit),('إصدار مسودة العمل',continuation_work_issue),
        ('تحديث تقدم العمل',continuation_work_progress),('إنجاز وإعادة فتح بند داخلي',continuation_internal_line),
        ('إعادة إسناد العمل التجريبي',continuation_work_reassign),
        ('إلغاء العمل التجريبي وحفظ سجلّه',continuation_work_cancel),
        ('إنشاء شكوى مرتبطة بالحجز',continuation_complaint),('إنشاء قائمة متطلبات المناسبة',continuation_requirements),
        ('طلب إقفال الصندوق للمراجعة',continuation_cash_close_request),
        ('حفظ إعدادات المنشأة',continuation_org_setup),('رفع مرفق على حجز حقيقي',continuation_attach_booking),
        ('فتح وإغلاق قائمة الهاتف',continuation_mobile_navigation),('تسجيل الخروج من قائمة الإدارة',continuation_logout)]:
        try:step(title,fn)
        except Exception as exc:mark(title,'not_verified',type(exc).__name__);report['finalCases'][title]='FAIL';recover_surface();write()
    from remaining_ui import run_remaining
    run_remaining(globals())
    try:
        if not owner_surface():login_owner()
        assert owner_surface(),'Administrator session unavailable'
        dynamic_inventory()
    except Exception as e:report['inventoryError']=str(e)[:180];write()
    try:guest_inventory()
    except Exception as e:report['guestInventoryError']=type(e).__name__;write()
    # Real refreshes of the visible administrative page prove the installed
    # standalone FastCGI service survives its original 500-request retirement.
    # Count observed successful JSON responses of the principal page only.
    try:
        login_owner();route('overview')
        from remaining_ui import wait_rendered
        refreshes=0
        while report.get('observedJsonResponses',0)<550 and refreshes<200:
            page.reload(wait_until='domcontentloaded',timeout=20000)
            wait_rendered(page,"async()=>{const {state}=await import('/js/shared.js');return state.ready&&!!state.session.staff}",timeout=20)
            page.locator('.erp-shell').wait_for(state='visible',timeout=20000)
            refreshes+=1
        assert report.get('observedJsonResponses',0)>=550,'Fewer than 550 observed successful responses'
        report['transportEndurance']={'status':'PASS','observedJsonResponses':report['observedJsonResponses'],'visiblePageRefreshes':refreshes}
    except Exception as exc:
        report['transportEndurance']={'status':'FAIL','reason':type(exc).__name__,'observedJsonResponses':report.get('observedJsonResponses',0)}
    write()
    from expanded_catalog import run_expanded_catalog
    report['expandedCatalog']=run_expanded_catalog(globals());write()
    # The UI inventory and dialog probes do NOT prove all underlying operations.
    legacy=set(json.loads((Path(__file__).parent.parent/'final-ui'/'acceptance-plan.json').read_text(encoding='utf-8'))['legacy_admin_actions'])
    applicable=legacy-{'gov-backup','gov-branch-node'}
    report['standardLegacyCoverage']={'historicalTotal':66,'applicableCombined':65,'requiredStandard':64,'verifiedStandard':sorted(applicable&set(report.get('coverage',{}).get('verifiedJourneyKeys',[]))),'missingStandard':sorted(applicable-set(report.get('coverage',{}).get('verifiedJourneyKeys',[]))),'modeSpecificSQLite':'NOT_APPLICABLE','actualNativeBranchRegistration':'DEFERRED'}
    report['acceptancePassed']=report.get('expandedCatalog',{}).get('accepted') is True and report.get('transportEndurance',{}).get('status')=='PASS' and bool(report.get('coverage')) and not report['standardLegacyCoverage']['missingStandard'] and report.get('portalSessionLifecycle',{}).get('accepted') is True and report.get('pdfExportStatus')=='VERIFIED_VIA_NATIVE_DIALOG' and all(x=='PASS' for x in report['finalCases'].values()) and bool(report['inventoryByState']) and all(x.get('status')=='RENDERED' for x in report['inventoryByState'].values()) and bool(report.get('guestRoutes')) and all(x.get('status')=='RENDERED' for x in report['guestRoutes'].values()) and all_roles_passed(report.get('roleJourneys')) and 'inventoryError' not in report and 'guestInventoryError' not in report and not any(x['status'] in ('not_verified','blocked') for x in report['chapters'])
    write();browser.close()
    if not report['acceptancePassed']:sys.exit(2)
