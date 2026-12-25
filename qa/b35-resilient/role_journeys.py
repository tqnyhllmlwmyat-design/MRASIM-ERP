"""Visible customer/supplier journeys using the same installed WebView2 page."""
from datetime import datetime,timedelta
import os
from pathlib import Path
import secrets
import time
from urllib.parse import urlsplit

def run_roles(page,h,booking_id,out):
    route,click,fm,choose,fill,submit,row,rs,mark=[h[n] for n in ['route','click','wait_dialog','choose','fill','submit','row','rs','mark']]
    results={}
    def wait(expression,arg=None,timeout=25):
        end=time.monotonic()+timeout
        while not page.evaluate(expression,arg):
            if time.monotonic()>end:raise AssertionError('Visible role action did not complete')
            page.wait_for_timeout(100)
    def chapter(title,fn):
        mark(title,'started')
        try:
            fn();page.wait_for_timeout(2200);mark(title,'verified');results[title]=True
        except Exception:
            mark(title,'not_verified','توقف مسار الدور عند عملية لم تكتمل؛ راجع إطار الفشل.')
            results[title]=False
            try:
                route('login','?mode=staff')
                if page.locator('[data-p-action=logout]').first.is_visible(): page.locator('[data-p-action=logout]').first.click()
                login('qaowner',os.environ['QA_OWNER_PASSWORD'])
            except Exception: pass
    def portal_form(name):return page.locator(f'form[data-p-form="{name}"]').first
    def portal_submit(name):
        form=portal_form(name);form.locator('[type=submit]').click()
        invalid=form.locator(':invalid').evaluate_all('(els)=>els.map(el=>el.name)')
        assert not invalid,invalid
    def logout():
        route('login','?mode=staff')
        page.locator('[data-p-action=logout]').first.click()
        wait("async()=>!(await import('/js/shared.js')).state.session.user")
    def login(username,password,mode='staff'):
        route('login','?mode='+mode);form=portal_form('login')
        fill(form,'email',username);fill(form,'password',password);portal_submit('login')
        wait("async()=>Boolean((await import('/js/shared.js')).state.session.user)")
    fixture={}
    supplier_password='VideoSupplier-'+secrets.token_hex(12)+'!'
    customer_password='VideoCustomer-'+secrets.token_hex(12)+'!'
    def prepare():
        branch=row('branches','unit_code','DEMOB');hall=row('items','item_code','DEMOHALL')
        fixture.update(branch=branch['id'],hall=hall['id'])
        route('branch-edit','/'+branch['id']);click('branch-save');form=fm()
        form.locator('input[name=public_listing]').check();submit(form)
        route('resource-edit','/'+hall['id']);click('catalog-save');form=fm()
        form.locator('input[name=is_public]').check();submit(form)
        route('suppliers');click('supplier-save');form=fm()
        fill(form,'supplier_name','مورد عرض الفيديو');fill(form,'supplier_code','VIDEOSUP')
        choose(form,'managing_unit_id',branch['id']);submit(form)
        fixture['supplier']=row('suppliers','supplier_code','VIDEOSUP')['id']
        route('roles');click('role-save');form=fm()
        fill(form,'label','دور المورد في التسجيل');fill(form,'role_code','VIDEOSUPROLE')
        choose(form,'audience','SUPPLIER');choose(form,'scope_allowed','UNIT_ONLY');choose(form,'unit_kind_allowed','BRANCH')
        form.locator('input[name=permissions][value=portal]').check();submit(form)
        fixture['role']=row('roles','role_code','VIDEOSUPROLE')['id']
        route('accounts-users');click('invite');form=fm()
        fill(form,'display_name','مستخدم المورد التجريبي');fill(form,'email','videosupplier')
        choose(form,'unit_id',branch['id']);choose(form,'role_id',fixture['role']);choose(form,'supplier_id',fixture['supplier'])
        choose(form,'scope_mode','UNIT');submit(form)
        fixture['invite']=page.locator('.erp-copy-value').input_value()
        assert 'token=' in fixture['invite']
        route('work','?kind=SUPPLIER_ORDER&booking_id='+booking_id);click('work-new');form=fm()
        choose(form,'booking_id',booking_id);choose(form,'work_kind','SUPPLIER_ORDER');choose(form,'supplier_id',fixture['supplier'])
        fill(form,'title','توريد الزهور في عرض الفيديو')
        fill(form,'due_at',(datetime.now()+timedelta(days=10)).strftime('%Y-%m-%dT15:00'))
        fill(form,'response_due_at',(datetime.now()+timedelta(days=2)).strftime('%Y-%m-%dT15:00'))
        fill(form,'line_description','تجهيز وتركيب زهور القاعة');fill(form,'line_quantity','1');fill(form,'line_price','5000')
        submit(form);fixture['order']=row('workOrders','title','توريد الزهور في عرض الفيديو')['id']
    chapter('الإدارة: نشر القاعة وإنشاء حساب مورد وتكليف فعلي مرتبط بالحجز',prepare)
    def customer():
        logout();route('signup');form=portal_form('signup')
        fill(form,'display_name','عميل الفيديو');fill(form,'email','videocustomer');fill(form,'phone','+967777000123');fill(form,'password',customer_password)
        portal_submit('signup')
        wait("async()=>Boolean((await import('/js/shared.js')).state.session.user)")
        def request(day,mode,guests=30):
            route('client-request');form=portal_form('booking-request')
            choose(form,'resource_id',fixture['hall']);choose(form,'event_type','WEDDING')
            fill(form,'start',(datetime.now()+timedelta(days=day)).strftime('%Y-%m-%dT16:00'))
            fill(form,'end',(datetime.now()+timedelta(days=day)).strftime('%Y-%m-%dT20:00'))
            fill(form,'expected_guests',str(guests));fill(form,'note','طلب من حساب العميل في التسجيل الفعلي')
            form.locator(f'[data-mode={mode}]').click()
            if mode!='local':
                page.wait_for_url('**/#/client-booking/*',timeout=20000)
                return page.url.split('#/client-booking/',1)[1].split('?',1)[0]
        draft=request(25,'draft')
        route('client-request','/'+draft+'?edit=1');form=portal_form('booking-request')
        fill(form,'expected_guests','35');form.locator('[data-mode=draft]').click()
        page.wait_for_url('**/#/client-booking/'+draft,timeout=20000)
        assert int(row('bookings','id',draft)['expected_guests'])==35
        page.locator('[data-p-action=booking-cancel]').click();form=portal_form('booking-cancel')
        fill(form,'reason','إلغاء المسودة التجريبية من حساب العميل');portal_submit('booking-cancel')
        wait("async id=>(await import('/js/shared.js')).state.data.bookings.some(b=>b.id===id&&b.state==='CANCELLED')",draft)
        request(26,'local')
        page.locator('[data-p-action=delete-local]').first.wait_for(state='visible')
        page.locator('[data-p-action=delete-local]').first.click();portal_submit('delete-local')
        page.locator('[data-p-action=delete-local]').wait_for(state='hidden')
        fixture['customerBooking']=request(27,'send')
        assert row('bookings','id',fixture['customerBooking'])['state']=='UNDER_REVIEW'
    if fixture.get('hall'):chapter('العميل: إنشاء حساب وإضافة وتعديل وإلغاء حجز وحذف مسودة محلية وإرسال طلب',customer)
    else:mark('العميل','blocked','Hall unavailable');results['customer']=False
    def owner_review():
        logout();login('qaowner',os.environ['QA_OWNER_PASSWORD']);route('booking','/'+fixture['customerBooking'])
        for command,state in [('hold','ON_HOLD'),('confirm','CONFIRMED')]:
            click('booking-state',f'[data-command="{command}"]');submit()
            assert row('bookings','id',fixture['customerBooking'])['state']==state
        route('quote','?booking_id='+fixture['customerBooking']);click('doc-new');form=fm()
        choose(form,'booking_id',fixture['customerBooking']);choose(form,'doc_kind','QUOTE')
        fill(form,'due_at',(datetime.now()+timedelta(days=3)).strftime('%Y-%m-%dT16:00'))
        form.locator('[data-erp-form=add-line]').first.click()
        fill(form,'line_description','حجز القاعة للعميل');fill(form,'line_quantity','1');fill(form,'line_price','85000');submit(form)
        fixture['quote']=next(d['id'] for d in rs('documents') if d.get('booking_id')==fixture['customerBooking'] and d.get('doc_kind')=='QUOTE')
        route('document','/'+fixture['quote']);click('doc-issue');submit()
        logout();login('videocustomer',customer_password,'customer');route('client-docs')
        page.locator(f'[data-p-action=doc-accept][data-id="{fixture["quote"]}"]').first.click()
        form=portal_form('document-accept');form.locator('input[name=consent]').check();portal_submit('document-accept')
        wait("async id=>(await import('/js/shared.js')).state.data.documents.some(d=>d.id===id&&Boolean(d.accepted_at))",fixture['quote'])
    if fixture.get('customerBooking'):chapter('الإدارة والعميل: مراجعة الطلب وتأكيده وإصدار عرض السعر وموافقة العميل',owner_review)
    else:mark('مراجعة العميل','blocked','Customer booking unavailable');results['customerReview']=False
    def supplier():
        logout();page.goto(fixture['invite']);form=portal_form('invite')
        fill(form,'display_name','مستخدم المورد التجريبي');fill(form,'password',supplier_password);portal_submit('invite')
        wait("async()=>Boolean((await import('/js/shared.js')).state.session.user)")
        route('supplier-orders');route('supplier-order','/'+fixture['order'])
        page.locator('[data-p-action=order-respond][data-response=accept]').click();portal_submit('order-respond')
        wait("async id=>(await import('/js/shared.js')).state.data.workOrders.some(o=>o.id===id&&o.state==='ACCEPTED')",fixture['order'])
        route('supplier-progress','/'+fixture['order']);form=portal_form('work-progress')
        fill(form,'progress','100');fill(form,'note','اكتمل التجهيز وفق المواصفات');portal_submit('work-progress')
        wait("async id=>(await import('/js/shared.js')).state.data.workOrders.some(o=>o.id===id&&o.state==='IN_PROGRESS')",fixture['order'])
        form=portal_form('work-submit')
        proof=Path(os.environ['ProgramFiles'])/'MRASIM/public/assets/mrasim-startup.png'
        form.locator('input[name=proof]').set_input_files(str(proof));fill(form,'note','إثبات التسليم التجريبي')
        portal_submit('work-submit')
        page.wait_for_url('**/#/supplier-order/'+fixture['order'],timeout=25000)
        assert row('workOrders','id',fixture['order'])['state']=='SUBMITTED'
    if fixture.get('invite') and fixture.get('order'):chapter('المورد: قبول الدعوة وقبول التكليف وتحديث التقدم وإرسال التسليم بصورة إثبات',supplier)
    else:mark('المورد','blocked','Supplier invite/order unavailable');results['supplier']=False
    def inspect():
        logout();login('qaowner',os.environ['QA_OWNER_PASSWORD']);route('work','/'+fixture['order'])
        click('line-inspect');form=fm();choose(form,'decision','approve');submit(form)
        order=row('workOrders','id',fixture['order'])
        assert order['state']=='DELIVERED',order['state']
        click('work-complete');submit();assert row('workOrders','id',fixture['order'])['state']=='CLOSED'
        route('overview')
    if fixture.get('order'):chapter('الإدارة: فحص تسليم المورد واعتماده وإقفال التكليف والعودة للوحة',inspect)
    else:mark('فحص التسليم','blocked','Supplier order unavailable');results['inspect']=False
    return results

