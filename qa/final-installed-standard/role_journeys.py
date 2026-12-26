"""Visible customer/supplier journeys using the same installed WebView2 page."""
from datetime import datetime,timedelta
import os
from pathlib import Path
import secrets
import time
import json
import re
from urllib.parse import urlsplit
from evidence import visible_start,visible_end
from followup_contract import open_invite_form, open_supplier_order_form

def wait_role_link(page,href):
    """Wait for a real visible post-authentication link, not just session state."""
    page.locator('a[href='+json.dumps(href)+']:visible').first.wait_for(state='visible',timeout=20000)

def run_roles(page,h,booking_id,out):
    route,click,fm,choose,fill,submit,row,rs,mark=[h[n] for n in ['route','click','wait_dialog','choose','fill','submit','row','rs','mark']]
    results={}
    current=['initial']
    def note(phase):
        current[0]=phase
        print('ROLE CHECKPOINT '+phase,flush=True)
        with (out/'role-checkpoints.jsonl').open('a',encoding='utf-8') as f:f.write(json.dumps({'phase':phase,'utc':datetime.now().isoformat()},ensure_ascii=False)+'\n')
    def session():
        return page.evaluate("async()=> (await import('/js/shared.js')).state.session")
    def error_detail(exc):
        value=str(exc).splitlines()[0][:220]
        value=re.sub(r'(token=)[^&\s]+',r'\1[REDACTED]',value,flags=re.I)
        return type(exc).__name__+': '+value
    def capture_failure():
        try:page.screenshot(path=str(out/('role-failure-'+str(time.time_ns())+'.png')),full_page=True,mask=[page.locator('input[type=password], .erp-copy-value, input[name=token]')])
        except Exception:pass

    def wait(expression,arg=None,timeout=25):
        end=time.monotonic()+timeout
        while not page.evaluate(expression,arg):
            if time.monotonic()>end:
                err=page.locator('[data-p-message]:not([hidden]), #toast:not([hidden])').first
                raise AssertionError('Visible role action did not complete: '+(err.inner_text()[:180] if err.count() else current[0]))
            page.wait_for_timeout(100)
    def chapter(title,fn):
        ev=visible_start(page,out,title,'role');before=set(h['report'].get('verifiedJourneyActions',[]));h['current_actions'].clear();mark(title,'started')
        try:
            fn();page.wait_for_timeout(2200);mark(title,'verified');results[title]=True;visible_end(page,out,ev,True,sorted((set(h['report'].get('verifiedJourneyActions',[]))-before)|h['current_actions']),h['report'].get('directActionProofs',{}))
        except Exception as e:
            capture_failure();mark(title,'not_verified',current[0]+' | '+error_detail(e))
            results[title]=False
            try:
                h['login_owner']()
            except Exception: pass
    def portal_form(name):return page.locator(f'form[data-p-form="{name}"]').first
    def portal_submit(name):
        form=portal_form(name);form.wait_for(state='visible',timeout=20000)
        invalid=form.locator(':invalid').evaluate_all('(els)=>els.map(el=>el.name)')
        assert not invalid,invalid
        form.locator('[type=submit]').first.click(timeout=7000)
        page.wait_for_timeout(400)
    def logout():
        if not session().get('user'):return
        if page.locator('.erp-shell').is_visible():
            page.locator('.erp-profile summary:visible').first.click(timeout=6000)
            page.locator('[data-erp-do=log-out]:visible').first.click(timeout=6000)
        else:
            route('profile')
            page.locator('[data-p-action=logout]:visible').first.click(timeout=8000)
        wait("async()=>!(await import('/js/shared.js')).state.session.user")
        portal_form('login').wait_for(state='visible',timeout=20000)
    def login(username,password,mode='staff'):
        if session().get('user'):logout()
        if 'mode='+mode not in page.url and mode!='staff':wait_role_link(page,'#/login?mode='+mode)
        route('login','?mode='+mode);form=portal_form('login');form.wait_for(state='visible',timeout=20000)
        fill(form,'email',username);fill(form,'password',password);portal_submit('login')
        wait("async()=>Boolean((await import('/js/shared.js')).state.session.user)")
        if mode=='staff':page.locator('.erp-shell').wait_for(state='visible',timeout=20000)
        elif mode=='customer':wait_role_link(page,'#/client-bookings')
        elif mode=='supplier':wait_role_link(page,'#/supplier-orders')
    fixture={}
    supplier_password='VideoSupplier-'+secrets.token_hex(12)+'!'
    customer_password='VideoCustomer-'+secrets.token_hex(12)+'!'
    def publish():
        note('publish-branch-and-hall')
        branch=row('branches','unit_code','DEMOB');hall=row('items','item_code','DEMOHALL')
        fixture.update(branch=branch['id'],hall=hall['id'])
        route('branch-edit','/'+branch['id']);click('branch-save');form=fm()
        form.locator('input[name=public_listing]').check();submit(form)
        route('resource-edit','/'+hall['id']);click('catalog-save');form=fm()
        form.locator('input[name=is_public]').check();submit(form)
        assert int(row('branches','id',branch['id']).get('public_listing') or 0)==1
        assert int(row('items','id',hall['id']).get('is_public') or 0)==1
    chapter('نشر الفرع والقاعة في بوابة العملاء',publish)
    def prepare():
        note('supplier-record')
        branch=row('branches','unit_code','DEMOB')
        route('suppliers');click('supplier-save');form=fm()
        fill(form,'supplier_name','مورد عرض الفيديو');fill(form,'supplier_code','VIDEOSUP')
        choose(form,'managing_unit_id',branch['id']);submit(form)
        fixture['supplier']=row('suppliers','supplier_code','VIDEOSUP')['id']
        note('supplier-role');route('roles');click('role-save');form=fm()
        fill(form,'label','دور المورد في التسجيل');fill(form,'role_code','VIDEOSUPROLE')
        choose(form,'audience','SUPPLIER');choose(form,'scope_allowed','UNIT_ONLY');choose(form,'unit_kind_allowed','BRANCH')
        form.locator('input[name=permissions][value=portal]').check();submit(form)
        fixture['role']=row('roles','role_code','VIDEOSUPROLE')['id']
        note('supplier-invitation')
        request={'display_name':'مستخدم المورد التجريبي','email':'videosupplier','unit_id':branch['id'],'role_id':fixture['role'],'supplier_id':fixture['supplier'],'scope_mode':'UNIT'}
        try:
            form=open_invite_form(page,route,click,fm)
            for field in ('display_name','email'):fill(form,field,request[field])
            for field in ('unit_id','role_id','supplier_id','scope_mode'):choose(form,field,request[field])
            submit(form)
            page.locator('.erp-copy-value').wait_for(state='visible',timeout=10000)
            fixture['invite']=page.locator('.erp-copy-value').input_value()
            assert 'token=' in fixture['invite']
            invited=[u for u in rs('users') if str(u.get('email_normalized','')).startswith('videosupplier@')]
            assert len(invited)==1 and invited[0]['state']=='INVITED', 'Invitation has no uniquely saved account'
            user=invited[0]
            assert any(g.get('user_id')==user['id'] and g.get('role_id')==fixture['role'] and g.get('supplier_id')==fixture['supplier'] for g in rs('grants')), 'Supplier grant not saved'
            h['verify_action']('invite','Visible invitation form, unique invited account and matching supplier grant saved')
            mark('دعوة المورد من الواجهة','verified','Saved invitation and role assignment; token not logged')
            # Copy is a separate UI action; a clipboard failure cannot invalidate
            # or cause replay of an already saved supplier invitation.
            try:
                page.context.grant_permissions(['clipboard-read','clipboard-write'])
                click('copy-invite')
                copied=page.evaluate("async()=>await navigator.clipboard.readText()")
                assert copied==fixture['invite'],'Copied value did not match visible invitation'
                h['verify_action']('copy-invite','Clipboard value matched visible invitation in process; token not logged')
            except Exception as copy_err:
                mark('نسخ رابط الدعوة','not_verified',type(copy_err).__name__)

        except Exception as e:
            capture_failure();mark('دعوة المورد من الواجهة','not_verified',error_detail(e))
            h['recover_surface']()
            raise RuntimeError('Invitation not verified via visible UI; dependent supplier flow cannot be substituted')
        note('supplier-order-create')
        form=open_supplier_order_form(route,click,fm)
        choose(form,'booking_id',booking_id);choose(form,'work_kind','SUPPLIER_ORDER');choose(form,'supplier_id',fixture['supplier'])
        fill(form,'title','توريد الزهور في عرض الفيديو')
        fill(form,'due_at',(datetime.now()+timedelta(days=10)).strftime('%Y-%m-%dT15:00'))
        fill(form,'response_due_at',(datetime.now()+timedelta(days=2)).strftime('%Y-%m-%dT15:00'))
        fill(form,'line_description','تجهيز وتركيب زهور القاعة');fill(form,'line_quantity','1');fill(form,'line_price','5000')
        submit(form);order=row('workOrders','title','توريد الزهور في عرض الفيديو');fixture['order']=order['id']
        assert order.get('supplier_id')==fixture['supplier'] and order.get('booking_id')==booking_id
        h['verify_action']('work-new','Visible supplier order form persisted the linked supplier and booking')
        if order['state']=='DRAFT':
            route('work','/'+order['id']);click('work-issue');submit()
            assert row('workOrders','id',fixture['order'])['state']=='ISSUED'
            h['verify_action']('work-issue','Actual admin work issue button; persisted ISSUED state')
        assert row('workOrders','id',fixture['order'])['state']=='ISSUED'
    chapter('الإدارة: نشر القاعة وإنشاء حساب مورد وتكليف فعلي مرتبط بالحجز',prepare)
    def customer():
        note('customer-signup');logout();wait_role_link(page,'#/login?mode=customer');route('login','?mode=customer');page.locator('a[href^="#/signup"]:visible').first.wait_for(state='visible',timeout=20000);route('signup');form=portal_form('signup');form.wait_for(state='visible',timeout=20000)
        fill(form,'display_name','عميل الفيديو');fill(form,'email','videocustomer');fill(form,'phone','+967777000123');fill(form,'password',customer_password)
        portal_submit('signup')
        wait("async()=>Boolean((await import('/js/shared.js')).state.session.user)")
        wait_role_link(page,'#/client-bookings')
        def request(day,mode,guests=30):
            note('customer-booking-'+mode);route('client-request');form=portal_form('booking-request')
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
        note('owner-review-customer');logout();login('qaowner',os.environ['QA_OWNER_PASSWORD']);route('booking','/'+fixture['customerBooking'])
        for command,state in [('hold','ON_HOLD'),('confirm','CONFIRMED')]:
            note('owner-review-'+command)
            click('booking-state',f'[data-command="{command}"]');submit()
            assert row('bookings','id',fixture['customerBooking'])['state']==state
        note('owner-quote-create');route('quote');click('doc-new');form=fm()
        choose(form,'booking_id',fixture['customerBooking']);choose(form,'doc_kind','QUOTE')
        fill(form,'due_at',(datetime.now()+timedelta(days=3)).strftime('%Y-%m-%dT16:00'))
        form.locator('[data-erp-form=add-line]').first.click()
        fill(form,'line_description','حجز القاعة للعميل');fill(form,'line_quantity','1');fill(form,'line_price','85000');submit(form)
        fixture['quote']=next(d['id'] for d in rs('documents') if d.get('booking_id')==fixture['customerBooking'] and d.get('doc_kind')=='QUOTE')
        note('owner-quote-issue');route('document','/'+fixture['quote']);click('doc-issue');submit(timeout=45)
        # Exactly one actual submit. Only accept once the dialog closes, the issue action
        # is no longer visible, and the read-only UI projection confirms ISSUED.
        page.locator('[data-erp-do=doc-issue]:visible').wait_for(state='hidden',timeout=12000)
        assert row('documents','id',fixture['quote'])['state']=='ISSUED'
        note('customer-quote-accept');logout();login('videocustomer',customer_password,'customer');route('client-docs')
        page.locator(f'[data-p-action=doc-accept][data-id="{fixture["quote"]}"]').first.click()
        form=portal_form('document-accept');form.locator('input[name=consent]').check();portal_submit('document-accept')
        wait("async id=>(await import('/js/shared.js')).state.data.documents.some(d=>d.id===id&&Boolean(d.accepted_at))",fixture['quote'])
    if fixture.get('customerBooking'):chapter('الإدارة والعميل: مراجعة الطلب وتأكيده وإصدار عرض السعر وموافقة العميل',owner_review)
    else:mark('مراجعة العميل','blocked','Customer booking unavailable');results['customerReview']=False
    def supplier():
        note('supplier-accept-invite');logout();page.goto(fixture['invite']);form=portal_form('invite');form.wait_for(state='visible',timeout=20000)
        fill(form,'display_name','مستخدم المورد التجريبي');fill(form,'password',supplier_password);portal_submit('invite')
        wait("async()=>Boolean((await import('/js/shared.js')).state.session.user)")
        note('supplier-accept-order');wait_role_link(page,'#/supplier-orders');route('supplier-orders');route('supplier-order','/'+fixture['order'])
        page.locator('[data-p-action=order-respond][data-response=accept]').click();portal_submit('order-respond')
        wait("async id=>(await import('/js/shared.js')).state.data.workOrders.some(o=>o.id===id&&o.state==='ACCEPTED')",fixture['order'])
        note('supplier-progress');route('supplier-progress','/'+fixture['order']);form=portal_form('work-progress')
        fill(form,'progress','100');fill(form,'note','اكتمل التجهيز وفق المواصفات');portal_submit('work-progress')
        wait("async id=>(await import('/js/shared.js')).state.data.workOrders.some(o=>o.id===id&&o.state==='IN_PROGRESS')",fixture['order'])
        note('supplier-delivery');form=portal_form('work-submit')
        proof=Path(os.environ['ProgramFiles'])/'MRASIM/public/assets/mrasim-startup.png'
        form.locator('input[name=proof]').set_input_files(str(proof));fill(form,'note','إثبات التسليم التجريبي')
        portal_submit('work-submit')
        page.wait_for_url('**/#/supplier-order/'+fixture['order'],timeout=25000)
        assert row('workOrders','id',fixture['order'])['state']=='SUBMITTED'
        # Retain synthetic credentials in process memory for the additional supplier journey only.
        h['qa_supplier_login']=('videosupplier',supplier_password)
    if fixture.get('invite') and fixture.get('order'):chapter('المورد: قبول الدعوة وقبول التكليف وتحديث التقدم وإرسال التسليم بصورة إثبات',supplier)
    else:mark('المورد','blocked','Supplier invite/order unavailable');results['supplier']=False
    def inspect():
        note('owner-inspect');logout();login('qaowner',os.environ['QA_OWNER_PASSWORD']);route('work','/'+fixture['order'])
        click('line-inspect');form=fm();choose(form,'decision','approve');submit(form)
        order=row('workOrders','id',fixture['order'])
        assert order['state']=='DELIVERED',order['state']
        h['verify_action']('line-inspect','Actual admin inspection approved supplier proof and persisted DELIVERED')
        click('work-complete');submit();assert row('workOrders','id',fixture['order'])['state']=='CLOSED'
        h['verify_action']('work-complete','Actual admin completion persisted CLOSED')
        route('overview')
    if fixture.get('order'):chapter('الإدارة: فحص تسليم المورد واعتماده وإقفال التكليف والعودة للوحة',inspect)
    else:mark('فحص التسليم','blocked','Supplier order unavailable');results['inspect']=False
    if os.environ.get('MRASIM_FINAL_PORTAL_SESSION')=='1':
        from portal_session_lifecycle import run_lifecycle
        try:
            assert all(results.values()) and fixture.get('customerBooking') and fixture.get('order')
            h['report']['portalSessionLifecycle']=run_lifecycle(h,fixture,customer_password,supplier_password)
        except Exception as e:
            h['report'].setdefault('portalSessionLifecycle',{})['accepted']=False
            h['report']['portalSessionLifecycle']['reason']=type(e).__name__+': '+str(e)[:180]
            capture_failure()
        h['write']()
    return results

