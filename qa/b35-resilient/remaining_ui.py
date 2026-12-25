"""Extended Build 38 acceptance: independent UI journeys for the 30 outstanding actions.

Every transaction is submitted through an actual visible form or button. Readbacks
come from the already-rendered application's state. Never manufacture a fixture by
API, database edits, hidden navigation, or direct calls to business logic.
"""
from datetime import datetime, timedelta
from pathlib import Path
import secrets
import os,json,tempfile,subprocess,socket,hashlib
import re
import time
from urllib.parse import urlsplit

REMAINING = set("""approval-decide beneficiary-change booking-answer booking-time event-end
expense-new finance-advance finance-cancel finance-credit finance-execute finance-match
finance-reverse finance-source finance-transfer gov-backup gov-branch-node gov-channels
gov-delete gov-deployment gov-enrollment gov-notice gov-resolve gov-sync grant-revoke
grant-save line-check line-exception link-client user-state work-submit""".split())
# These two actions require separate real deployment fixtures. Never fabricate
# signed branch identity or claim a MySQL-only UI can create a SQLite ZIP.
SEPARATE_LANES = {
    'gov-backup': 'Isolated SQLite fixture installed with documented demo installer; backup action and download from visible UI',
    'gov-branch-node': 'Official independent-key preparation in isolated private directory; actual staging through visible form; no write authority or replication',
}
def wait_rendered(page,expression,arg=None,timeout=25):
    """Await the resolved value on every poll; never mistake a Promise for true."""
    deadline=time.monotonic()+timeout
    while True:
        if page.evaluate(expression,arg): return
        if time.monotonic()>=deadline:
            raise AssertionError('Visible operation did not reach expected persisted state')
        page.wait_for_timeout(100)

def run_remaining(h):
    route,click,form,choose,fill,submit,row,rs,step,proof = [h[k] for k in (
        'route','click','wait_dialog','choose','fill','submit','row','rs','step','verify_action')]
    report=h['report']
    owner=h['page']
    browser=owner.context.browser
    fixtures={}
    users={}
    contexts=[]
    def p():return h['page']
    def uid():return p().evaluate("async()=> (await import('/js/shared.js')).state.session.user.id")
    def org():return p().evaluate("async()=> (await import('/js/shared.js')).state.data.org")
    def state(k):return p().evaluate("async k=> (await import('/js/shared.js')).state.data[k]",k)
    def known(collection):return {r['id'] for r in rs(collection)}
    def new_record(collection,before,criteria):
        rows=[r for r in rs(collection) if r['id'] not in before and all(str(r.get(k))==str(v) for k,v in criteria.items())]
        assert len(rows)==1, f'Exactly one persisted {collection} record expected for {criteria}; got {len(rows)}'
        return rows[0]
    def refresh():
        p().reload(wait_until='domcontentloaded')
        p().locator('.erp-shell').wait_for(state='visible',timeout=20000)
    def d(day, hour='T16:00'):
        return (datetime.now()+timedelta(days=day)).strftime('%Y-%m-%d')+hour
    def action_id(key,id,extra=''):
        click(key,f'[data-id="{id}"]'+extra)
    def open_user(role, permissions):
        # Each independent approval/pay identity has a distinct invited account,
        # scope, and browser context. Invitation links are read from the actual UI.
        code='UI30'+role.upper()
        route('roles');click('role-save');f=form()
        fill(f,'label','UI acceptance '+role);fill(f,'role_code',code)
        for perm in permissions:f.locator(f'input[name=permissions][value="{perm}"]').check()
        submit(f)
        rid=row('roles','role_code',code)['id']
        from followup_contract import open_invite_form
        f=open_invite_form(p(),route,click,form)
        name='ui30'+role
        fill(f,'display_name','UI synthetic '+role);fill(f,'email',name)
        choose(f,'unit_id',row('branches','unit_code','DEMOB')['id']);choose(f,'role_id',rid)
        choose(f,'scope_mode','UNIT');submit(f)
        link=p().locator('.erp-copy-value').input_value()
        assert 'token=' in link
        invite_url=urlsplit(link)
        assert invite_url.hostname in ('127.0.0.1','localhost') and invite_url.port==urlsplit(h['base']).port,'Refusing unexpected invitation origin'
        user=next(x for x in rs('users') if str(x.get('email_normalized','')).startswith(name+'@'))
        assert user['state']=='INVITED'
        ctx=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
        contexts.append(ctx);tab=ctx.new_page();tab.bring_to_front();h['page']=tab
        try:
            tab.goto(link,wait_until='domcontentloaded')
            f=tab.locator('form[data-p-form=invite]');f.wait_for(state='visible',timeout=20000)
            fill(f,'display_name','UI synthetic '+role);fill(f,'password','UiSynthetic-'+secrets.token_hex(14)+'!')
            h['write_attempted']=True
            f.locator('button[type=submit]').click()
            wait_rendered(tab,"async id=> (await import('/js/shared.js')).state.session.user?.id===id",user['id'])
            tab.locator('.erp-shell').wait_for(state='visible',timeout=25000)
            assert uid()==user['id']
            route('overview');assert tab.locator('.erp-shell').is_visible()
        except Exception:
            tab.screenshot(path=str(h['out']/f'role-{role}-failed.png'),full_page=True,mask=[tab.locator('input[type=password],input[name=token],.erp-copy-value')])
            raise
        finally:
            h['page']=owner;owner.bring_to_front()
        users[role]={'id':user['id'],'role':rid,'page':tab}
        refresh();assert row('users','id',user['id'])['state']=='ACTIVE'
    def reviewer_fixture():
        open_user('reviewer',['approve','inspect','reports'])
    def executor_fixture():
        open_user('executor',['pay','reports'])
    def as_user(role, fn):
        assert role in users,'Independent '+role+' not prepared'
        tab=users[role]['page'];h['page']=tab;tab.bring_to_front()
        try:
            refresh();assert uid()==users[role]['id']
            return fn()
        finally:
            h['page']=owner;owner.bring_to_front();refresh()
    def decide(aid,decision='approve'):
        def review():
            route('approval','/'+aid)
            action_id('approval-decide',aid);f=form();choose(f,'decision',decision)
            if f.locator('[name=reason]').count():fill(f,'reason','UI independent decision testing')
            submit(f)
        as_user('reviewer',review)
        a=row('approvals','id',aid)
        assert a['state']==('APPROVED' if decision=='approve' else 'REJECTED') and a['decided_by_user_id']==users['reviewer']['id']
        assert a['requested_by_user_id']!=a['decided_by_user_id']
        proof('approval-decide','Independent visible reviewer decision persisted with different actor')
    def granted():
        assert 'reviewer' in users,'Reviewer fixture missing'
        uid_=users['reviewer']['id']
        route('roles');click('role-save');f=form();fill(f,'label','UI extra report grant');fill(f,'role_code','UI30EXTRA')
        f.locator('input[name=permissions][value=reports]').check();submit(f)
        rid=row('roles','role_code','UI30EXTRA')['id']
        branch=row('branches','unit_code','DEMOB')['id'];before=known('grants')
        route('grants');click('grant-save');f=form();choose(f,'user_id',uid_);choose(f,'role_id',rid);choose(f,'unit_id',branch);choose(f,'scope_mode','UNIT');submit(f)
        grant=new_record('grants',before,{'user_id':uid_,'role_id':rid,'state':'ACTIVE'})
        fixtures['grant']=grant['id'];proof('grant-save','Distinct non-owner grant persisted for selected staff and branch')
    def revoke():
        gid=fixtures['grant'];route('grants');action_id('grant-revoke',gid);submit()
        assert row('grants','id',gid)['state']=='REVOKED';proof('grant-revoke','Same synthetic grant persisted REVOKED')
    def user_state():
        target=users['executor']['id'];route('account-user','/'+target)
        for value in ('SUSPENDED','ACTIVE'):
            action_id('user-state',target);f=form();choose(f,'state',value);submit(f)
            assert row('users','id',target)['state']==value
        proof('user-state','Synthetic non-owner suspended and reactivated via visible UI')
    def create_booking(label,day,confirm=False,offline=False):
        route('booking-new');f=p().locator('form[data-erp-submit=booking-save]')
        choose(f,'resource_id',row('items','item_code','DEMOHALL')['id']);choose(f,'event_type','WEDDING')
        fill(f,'start',d(day));fill(f,'end',d(day,'T20:00'))
        fill(f,'customer_name',label);fill(f,'phone','777000030');fill(f,'expected_guests','20')
        if offline:
            p().context.set_offline(True)
            p().locator('[data-server-offline]:visible').first.wait_for(timeout=6000)
        h['write_attempted']=True
        f.locator('button[name=mode][value=draft]').click(timeout=6000)
        if offline:
            p().wait_for_url('**/#/sync',timeout=10000)
            return
        p().wait_for_url('**/#/booking/*',timeout=15000)
        bid=p().url.split('#/booking/',1)[1].split('?',1)[0];assert row('bookings','id',bid)['state']=='DRAFT'
        action_id('booking-state',bid,'[data-command=submit]');submit();assert row('bookings','id',bid)['state']=='UNDER_REVIEW'
        if confirm:
            for cmd,status in [('hold','ON_HOLD'),('confirm','CONFIRMED')]:
                action_id('booking-state',bid,f'[data-command={cmd}]');submit();assert row('bookings','id',bid)['state']==status
        return bid
    def alternative():
        bid=create_booking('UI30 alternative',40);fixtures['alternative']=bid
        route('booking','/'+bid);action_id('booking-time',bid,'[data-command=alternative]');f=form()
        fill(f,'start',d(41));fill(f,'end',d(41,'T20:00'));fill(f,'reason','UI30 alternative time');submit(f)
        bk=row('bookings','id',bid)
        assert bk['state']=='AWAITING_ALTERNATIVE' and bk['policy_snapshot']['alternative']['status']=='PENDING'
        proof('booking-time','Actual alternative date request persisted with active pending offer')
    def answer():
        bid=fixtures['alternative'];route('booking','/'+bid);action_id('booking-answer',bid);f=form();choose(f,'response','accept')
        if f.locator('[name=note]').count():fill(f,'note','UI30 acceptance')
        submit(f);assert row('bookings','id',bid)['policy_snapshot']['alternative']['status']=='ACCEPTED'
        proof('booking-answer','Same offer accepted through visible customer-response dialog')
    def link_customer():
        bid=fixtures['alternative'];target=next(u for u in rs('users') if str(u.get('email_normalized','')).startswith('videocustomer@'))
        route('booking','/'+bid);route('booking-client','/'+bid)
        action_id('link-client',bid,f'[data-user="{target["id"]}"]');submit()
        assert row('bookings','id',bid)['customer_user_id']==target['id']
        proof('link-client','Previously internal booking now links to selected actual demo customer')
    def create_check(bid,kind,title):
        screen='readiness' if kind=='READINESS_CHECK' else 'handover'
        route('event','/'+bid);route(screen,'/'+bid);click('work-new');f=form()
        choose(f,'booking_id',bid);choose(f,'work_kind',kind);fill(f,'title',title)
        fill(f,'due_at',d(39));fill(f,'line_description','UI test checklist line');fill(f,'line_quantity','1')
        submit(f);w=row('workOrders','title',title)
        if w['state']=='DRAFT':
            route('work','/'+w['id']);action_id('work-issue',w['id']);submit()
        return w['id'],next(x['id'] for x in rs('workLines') if x['work_order_id']==w['id'])
    def check_result(wid,lid,result):
        route('work','/'+wid);action_id('line-check',wid,f'[data-line="{lid}"]');f=form()
        choose(f,'result',result);fill(f,'note','UI30 physical inspection '+result);submit(f)
        saved=row('workLines','id',lid)
        assert saved['check_result']==result and saved['state']==('RETURNED' if result=='FAIL' else 'ACCEPTED')
    def readiness_fail():
        bid=create_booking('UI30 event closure',45,True);fixtures['event']=bid
        wid,lid=create_check(bid,'READINESS_CHECK','UI30 readiness failed check');fixtures['ready']=(wid,lid)
        check_result(wid,lid,'FAIL');proof('line-check','Actual failed inspection recorded on checklist line')
    def exception():
        wid,lid=fixtures['ready'];route('work','/'+wid);action_id('line-exception',wid,f'[data-line="{lid}"]');f=form()
        before=known('approvals');fill(f,'reason','UI30 independent exception request');submit(f)
        a=new_record('approvals',before,{'target_line_id':lid,'decision_kind':'CHECK_EXCEPTION','state':'PENDING'})
        fixtures['exception']=a['id'];proof('line-exception','Failed line created its own independent pending exception')
    def close_event():
        bid=fixtures['event'];decide(fixtures['exception']);wid,lid=fixtures['ready']
        assert row('workLines','id',lid)['state']=='ACCEPTED'
        route('booking','/'+bid);action_id('booking-state',bid,'[data-command=start]');submit()
        assert row('bookings','id',bid)['state']=='IN_PROGRESS'
        wid,lid=create_check(bid,'HANDOVER_CHECK','UI30 handover check')
        check_result(wid,lid,'PASS')
        route('booking','/'+bid);route('event-close','/'+bid);action_id('event-end',bid);submit()
        assert row('bookings','id',bid)['state']=='CLOSED';proof('event-end','Dedicated synthetic event started, checked and closed')
    def beneficiary():
        supplier=row('suppliers','supplier_code','VIDEOSUP');sid=supplier['id']
        route('supplier','/'+sid);action_id('beneficiary-change',sid);f=form()
        fill(f,'beneficiary_mask','Synthetic bank ending 0030');fill(f,'beneficiary_ref','UI30-SYNTHETIC-REF')
        if f.locator('[name=reason]').count():fill(f,'reason','Synthetic beneficiary test')
        before=known('approvals');submit(f)
        a=new_record('approvals',before,{'target_supplier_id':sid,'decision_kind':'BENEFICIARY_CHANGE','state':'PENDING'})
        fixtures['beneficiary']=a['id'];proof('beneficiary-change','Pending approval created for actual synthetic supplier')
        decide(a['id']);assert row('suppliers','id',sid)['beneficiary_mask']=='Synthetic bank ending 0030'
    def match_receipt():
        op=row('operations','external_reference','DEMO-CASH-01');oid=op['id']
        assert op['state']=='PENDING_VERIFICATION'
        def match():
            route('reconciliation');action_id('finance-match',oid);f=form()
            choose(f,'decision','verify');fill(f,'amount',op['source_amount']);fill(f,'reference',op['external_reference'])
            submit(f)
        as_user('reviewer',match)
        assert row('operations','id',oid)['state']=='POSTED'
        assert any(l.get('operation_id')==oid for l in rs('ledger'))
        fixtures['posted_receipt']=oid;proof('finance-match','Independent reviewer matched receipt and actual journal rows appeared')
    def expense():
        branch=row('branches','unit_code','DEMOB')['id'];before=known('operations')
        route('expenses');click('expense-new');f=form();choose(f,'unit_id',branch)
        fill(f,'amount','100');choose(f,'channel','CASH');fill(f,'reason','UI30 expense request');submit(f)
        op=new_record('operations',before,{'op_kind':'DIRECT_EXPENSE','unit_id':branch,'state':'AWAITING_APPROVAL'})
        fixtures['expense']=op['id'];proof('expense-new','Synthetic expense pending independent approval')
    def execute():
        oid=fixtures['expense'];a=next(a for a in rs('approvals') if a.get('target_operation_id')==oid and a['state']=='PENDING')
        decide(a['id']);op=row('operations','id',oid);assert op['state'] in ('APPROVED','EXECUTION_PENDING')
        def pay():
            route('payout-execution');action_id('finance-execute',oid);f=form()
            if f.locator('[name=reference]').count():fill(f,'reference','UI30-EXEC-001')
            if f.locator('[name=note]').count():fill(f,'note','Synthetic cash execution')
            submit(f)
        as_user('executor',pay);assert row('operations','id',oid)['state']=='POSTED'
        assert any(l.get('operation_id')==oid for l in rs('ledger'));proof('finance-execute','Separate executor posted approved expense and its ledger rows')
    def credit():
        iid=report['invoiceId'];route('balances');action_id('finance-credit',iid);f=form()
        before=known('operations');fill(f,'amount','10');fill(f,'reason','UI30 credit request');submit(f)
        x=new_record('operations',before,{'invoice_id':iid,'op_kind':'CREDIT_ADJUST','state':'AWAITING_APPROVAL'})
        fixtures['credit']=x['id'];proof('finance-credit','A new credit adjustment was persisted against the actual invoice')
    def cancel():
        oid=fixtures['credit'];route('ledger','/'+oid);action_id('finance-cancel',oid);f=form();fill(f,'reason','UI30 cancel adjustment');submit(f)
        assert row('operations','id',oid)['state']=='CANCELLED'
        assert any(a.get('target_operation_id')==oid and a['state']=='INVALIDATED' for a in rs('approvals'))
        proof('finance-cancel','Synthetic credit cancelled and its pending approval invalidated')
    def reversal():
        oid=fixtures['expense'];assert row('operations','id',oid)['state']=='POSTED'
        route('expenses');route('ledger','/'+oid);action_id('finance-reverse',oid);f=form()
        before=known('operations');fill(f,'reason','UI30 reversal request');submit(f)
        new_record('operations',before,{'source_op_id':oid,'op_kind':'REVERSAL','state':'AWAITING_APPROVAL'})
        proof('finance-reverse','Pending reversal explicitly linked to posted expense; original ledger preserved')
    def transfer():
        oid=fixtures['posted_receipt'];source=row('operations','id',oid)['fund_account_id']
        account=row('accounts','id',source)
        target=next((x for x in rs('accounts') if x['unit_id']==account['unit_id'] and x['id']!=source and x['account_kind']=='CASH' and x['state']=='ACTIVE' and x['currency_code']==account['currency_code']),None)
        if not target:
            route('accounts');click('finance-account');f=form();fill(f,'account_name','UI30 second cash destination');fill(f,'account_code','UI30BOX2')
            choose(f,'unit_id',account['unit_id']);choose(f,'account_kind','CASH');fill(f,'currency',account['currency_code']);submit(f)
            target=row('accounts','account_code','UI30BOX2')
        route('accounts');action_id('finance-transfer',source);f=form();choose(f,'destination_account_id',target['id'])
        before=known('operations');fill(f,'amount','10');fill(f,'reason','UI30 transfer');submit(f)
        new_record('operations',before,{'op_kind':'INTERNAL_TRANSFER','fund_account_id':source,'counter_fund_account_id':target['id'],'state':'AWAITING_APPROVAL'})
        proof('finance-transfer','Transfer request persisted with two distinct same-currency accounts')
    def source_payment():
        accrual=next(x for x in rs('operations') if x['op_kind']=='SUPPLIER_ACCRUAL' and x['state']=='POSTED')
        route('supplier-accruals');action_id('finance-source',accrual['id'],'[data-command=payout]');f=form()
        before=known('operations');fill(f,'amount','10');choose(f,'channel','CASH');fill(f,'reason','UI30 supplier payout');submit(f)
        new_record('operations',before,{'source_op_id':accrual['id'],'op_kind':'SUPPLIER_PAYOUT','state':'AWAITING_APPROVAL'})
        proof('finance-source','Payout request linked to real posted supplier accrual')
    def supplier_order():
        sid=row('suppliers','supplier_code','VIDEOSUP')['id']
        from followup_contract import open_supplier_order_form
        f=open_supplier_order_form(route,click,form)
        choose(f,'booking_id',h['bids']());choose(f,'work_kind','SUPPLIER_ORDER');choose(f,'supplier_id',sid)
        fill(f,'title','UI30 advance and admin delivery');fill(f,'due_at',d(10));fill(f,'response_due_at',d(2))
        fill(f,'advance_limit','100');fill(f,'advance_condition','After supplier acceptance')
        fill(f,'line_description','UI30 synthetic service');fill(f,'line_quantity','1');fill(f,'line_price','200')
        submit(f);w=row('workOrders','title','UI30 advance and admin delivery');wid=w['id']
        if w['state']=='DRAFT':
            route('work','/'+wid);action_id('work-issue',wid);submit()
        username,password=h['qa_supplier_login'];ctx=browser.new_context(viewport={'width':1440,'height':1000});contexts.append(ctx)
        tab=ctx.new_page();tab.bring_to_front();h['page']=tab
        try:
            tab.goto(h['base']+'/#/login?mode=supplier',wait_until='domcontentloaded')
            f=tab.locator('form[data-p-form=login]');f.wait_for(timeout=20000);fill(f,'email',username);fill(f,'password',password);f.locator('button[type=submit]').click()
            wait_rendered(tab,"async()=>!!(await import('/js/shared.js')).state.session.supplier")
            from role_journeys import wait_role_link
            wait_role_link(tab,'#/supplier-orders')
            route('supplier-orders');route('supplier-order','/'+wid)
            tab.locator('[data-p-action=order-respond][data-response=accept]').click()
            tab.locator('form[data-p-form=order-respond] button[type=submit]').click()
            wait_rendered(tab,"async id=>(await import('/js/shared.js')).state.data.workOrders.some(o=>o.id===id&&o.state==='ACCEPTED')",wid,timeout=20)
        finally:
            h['page']=owner;owner.bring_to_front();refresh()
        assert row('workOrders','id',wid)['state']=='ACCEPTED';fixtures['order']=wid
    def advance():
        wid=fixtures['order'];route('work','/'+wid);action_id('finance-advance',wid);f=form()
        before=known('operations');fill(f,'amount','20');choose(f,'channel','CASH');fill(f,'reason','UI30 contractual advance');submit(f)
        new_record('operations',before,{'advance_order_id':wid,'op_kind':'SUPPLIER_ADVANCE','state':'AWAITING_APPROVAL'})
        proof('finance-advance','Accepted supplier order has new advance request inside contractual limit')
    def work_submit():
        wid=fixtures['order'];route('work','/'+wid)
        action_id('attach',wid,'[data-target=work]');f=form();choose(f,'file_purpose','DELIVERY_PROOF')
        stock=Path(h['os'].environ['ProgramFiles'])/'MRASIM/public/assets/mrasim-startup.png'
        f.locator('input[name=attachment]').set_input_files(str(stock));submit(f)
        lid=next(x['id'] for x in rs('workLines') if x['work_order_id']==wid)
        route('work','/'+wid);action_id('work-submit',wid);f=form();fill(f,'q_'+lid,'1');fill(f,'note','UI30 delivery evidence')
        submit(f)
        assert row('workOrders','id',wid)['state']=='SUBMITTED'
        assert row('workLines','id',lid)['state']=='SUBMITTED'
        assert any(a.get('target_line_id')==lid and a['decision_kind']=='DELIVERY_ACCEPT' and a['state']=='PENDING' for a in rs('approvals'))
        proof('work-submit','Admin visible submission created pending independent inspection with attached delivery evidence')
    def notices():
        route('notifications');pending=[r['id'] for r in rs('notifications') if not r.get('read_at')]
        assert pending,'No unread notification fixture'
        idx=next(i for i in pending if h['action']('gov-notice',f'[data-id="{i}"]').count())
        h['write_attempted']=True;action_id('gov-notice',idx)
        wait_rendered(p(),"async id=>(await import('/js/shared.js')).state.data.notifications.some(n=>n.id===id&&!!n.read_at)",idx,timeout=15)
        proof('gov-notice','Selected previously unread notification persisted as read')
    def channels():
        route('notification-channels');click('gov-channels');f=form()
        f.locator('input[name=email]').uncheck();fill(f,'email_sender','qa@example.invalid');submit(f)
        prefs=org()['approval_policy']['notification_preferences']
        assert prefs['email_sender']=='qa@example.invalid' and prefs['in_app'] is True and not prefs['email']
        proof('gov-channels','Notification configuration saved without external delivery')
    def deployment():
        route('sync');old=state('deployment');click('gov-deployment');f=form();choose(f,'mode','LOCAL')
        sec=75 if int(old['sync_seconds'])!=75 else 90;fill(f,'sync_seconds',str(sec));submit(f)
        new=state('deployment');assert int(new['revision'])==int(old['revision'])+1 and int(new['sync_seconds'])==sec and new['requested_mode']=='LOCAL'
        proof('gov-deployment','Local deployment plan revision and interval persisted')
    def enrollment():
        route('sync');click('gov-enrollment');f=form();choose(f,'unit_id',row('branches','unit_code','DEMOB')['id'])
        before=known('audit');observed=[]
        def on_prompt(dialog):
            observed.append(dialog.type=='prompt' and bool(re.fullmatch('[a-f0-9]{64}',dialog.default_value)))
            dialog.dismiss()
        p().once('dialog',on_prompt);submit(f)
        assert observed==[True],'One-time token did not appear'
        refresh()
        new_record('audit',before,{'result_code':'ENROLLMENT_ISSUED'})
        proof('gov-enrollment','One-time linking key issued visibly for the test branch; no key retained in report')
    def local_create(label='UI30 local draft',day=55):
        # Identify this new draft by a before/after comparison of visible queue controls.
        route('sync')
        p().wait_for_function("()=>{const el=document.querySelector('[data-governance-drafts]');return el&&!el.textContent.includes('جارٍ قراءة المسودات')}",timeout=10000)
        selectors='[data-erp-do=gov-resolve]:visible'
        before=set(p().locator(selectors).evaluate_all("(els)=>els.map(e=>e.dataset.id)"))
        create_booking(label,day,offline=True)
        p().wait_for_function("old=>[...document.querySelectorAll('[data-erp-do=gov-resolve]')].some(b=>!old.includes(b.dataset.id))",arg=list(before),timeout=15000)
        after=set(p().locator(selectors).evaluate_all("(els)=>els.map(e=>e.dataset.id)"))
        new=after-before;assert len(new)==1,'New local draft not unique'
        return new.pop()
    def local_edit_delete():
        try:
            lid=local_create()
            action_id('gov-resolve',lid);f=form();fill(f,'requirements','UI30 local draft updated');submit(f)
            action_id('gov-resolve',lid);f=form();assert f.locator('[name=requirements]').input_value()=='UI30 local draft updated'
            p().locator('#dialog[open] .dialog-close').click();proof('gov-resolve','Local draft edited; reopened form verified same stored text')
            h['write_attempted']=True;action_id('gov-delete',lid)
            p().locator(f'[data-erp-do=gov-delete][data-id="{lid}"]').wait_for(state='hidden',timeout=10000)
            proof('gov-delete','Edited draft disappeared from actual local queue')
        finally:p().context.set_offline(False);fixtures.pop('offline',None)
    def local_sync():
        # Reproduce a transient session-read outage on reconnect. This is
        # network fault simulation only; no request is generated or modified.
        hit=[]
        def transient(route_obj):
            hit.append(True)
            h.setdefault('planned_network_requests',set()).add(route_obj.request)
            route_obj.abort('failed')
        pattern='**/api.php?r=session*'
        try:
            lid=local_create('UI30 sync draft',56)
            p().route(pattern,transient,times=1)
            p().context.set_offline(False)
            # The auto-reconnect read must fail before the visible manual
            # button takes over; otherwise the automatic path may win again.
            until=time.monotonic()+8
            while not hit and time.monotonic()<until:p().wait_for_timeout(100)
            assert hit,'Transient reconnect fault not reproduced; no manual attribution'
            p().locator('[data-server-offline]:visible').first.wait_for(timeout=5000)
            h['write_attempted']=True;click('gov-sync')
            p().locator(f'[data-erp-do=gov-delete][data-id="{lid}"]').wait_for(state='hidden',timeout=15000)
            toast=p().locator('#toast:not([hidden])').filter(has_text=re.compile(r'تمت مزامنة [1-9١-٩]'))
            toast.wait_for(state='visible',timeout=10000)
            assert 'تمت مزامنة' in toast.inner_text() and re.search('[1-9١-٩]',toast.inner_text()),'Manual synchronization not demonstrated'
            refresh();assert any(b.get('customer_name')=='UI30 sync draft' for b in rs('bookings'))
            proof('gov-sync','Visible manual synchronization confirmed nonzero queue and persisted record after transient session-read outage')
        finally:
            p().unroute(pattern,transient);p().context.set_offline(False)

    def fixture_php():
        root=Path(os.environ['ProgramFiles'])/'MRASIM'
        php=root/'runtime/php/php.exe'
        assert php.is_file(),'Installed PHP runtime was missing'
        return root,php

    def branch_identity():
        # Staging requires a real signed challenge prepared by the official
        # independent-node setup utility. The utility does not register a node
        # or grant authority; only the following visible UI form does that.
        root,php=fixture_php()
        branch=row('branches','unit_code','DEMOB')['id'];orgid=org()['id']
        with tempfile.TemporaryDirectory(prefix='mrasim-branch-identity-') as private:
            preparation=subprocess.run([str(php),str(root/'bin/prepare-branch-node.php'),orgid,branch,private],capture_output=True,timeout=40,check=True,env={**os.environ,'PHPRC':str(php.parent)})
            public=json.loads(preparation.stdout.decode('utf-8'))
            assert set(public)=={'branch','node','public_key','proof'} and public['branch']==branch
            assert (Path(private)/'branch-node.json').is_file(),'Independent private identity was not persisted'
            report.setdefault('separateFixtureEvidence',{})['branchIdentity']={'preparation':'official independent-node key utility; not a GUI provisioning claim','privateKeyExported':False,'expectedAuthority':False}
            before=known('audit')
            route('sync');click('gov-branch-node');f=form();fill(f,'node_json',json.dumps(public));submit(f)
            refresh()
            saved=new_record('audit',before,{'result_code':'BRANCH_NODE_STAGED','entity_id':public['node']})
            details=saved.get('event_details',{})
            assert details.get('state')=='STAGED' and details.get('branch')==branch and details.get('node')==public['node']
            assert details.get('write_authority') is False and details.get('replication_enabled') is False
            proof('gov-branch-node','Genuine signed independent identity staged by visible form; persisted audit confirms no authority or replication')
    def sqlite_backup():
        # Separate demo startup is infrastructure preparation only. No backup
        # utility is used: the click and download below are actual app UI.
        root,php=fixture_php()
        with tempfile.TemporaryDirectory(prefix='mrasim-sqlite-fixture-') as private:
            storage=Path(private)/'storage'
            env={**os.environ,'PHPRC':str(php.parent),'MRASIM_STORAGE':str(storage),'MRASIM_DB_DSN':'sqlite:'+str(storage/'mrasim.sqlite'),'MRASIM_DEMO':'1','MRASIM_PUBLIC_SLUG':'alluluah','MRASIM_MAIL_ENABLED':'0'}
            for key in ('MRASIM_APP_KEY','MRASIM_DB_USER','MRASIM_DB_PASSWORD','MRASIM_BASE_URL','MRASIM_TRUST_PROXY'):env.pop(key,None)
            cli=[str(php),'-d','extension=pdo_sqlite','-d','extension=sqlite3']
            prep=subprocess.run(cli+[str(root/'bin/install.php'),'--demo'],env=env,capture_output=True,timeout=100)
            assert prep.returncode==0 and (storage/'mrasim.sqlite').is_file(),'Official isolated SQLite demo initialization failed'
            with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
            proc=subprocess.Popen(cli+['-S','127.0.0.1:'+str(port),'-t',str(root/'public')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            ctx=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
            try:
                deadline=time.monotonic()+20
                while True:
                    assert proc.poll() is None,'SQLite test server exited'
                    try:
                        with socket.create_connection(('127.0.0.1',port),timeout=1):break
                    except OSError:
                        assert time.monotonic()<deadline,'SQLite server not listening'
                        time.sleep(.2)
                tab=ctx.new_page();tab.bring_to_front();h['page']=tab
                tab.goto(f'http://127.0.0.1:{port}/#/login?mode=staff',wait_until='domcontentloaded')
                f=tab.locator('form[data-p-form=login]');f.wait_for(timeout=20000)
                fill(f,'email','admin@mrasim.test');fill(f,'password','Mrasim-demo-2026!');f.locator('button[type=submit]').click()
                tab.locator('.erp-shell').wait_for(timeout=25000)
                assert state('platform')['database']=='SQLite'
                route('backups');before={x['name'] for x in rs('backups')}
                h['write_attempted']=True;click('gov-backup')
                wait_rendered(tab,"async before=>(await import('/js/shared.js')).state.data.backups.some(x=>!before.includes(x.name))",list(before))
                files=[x for x in rs('backups') if x['name'] not in before]
                assert len(files)==1 and files[0]['size']>0
                created=files[0];archive=storage/'backups'/created['name']
                assert archive.is_file() and archive.stat().st_size==created['size']
                anchor=tab.locator('a[href*="r=backup"][href*="'+created['name']+'"]:visible').first
                anchor.wait_for(timeout=15000)
                with tab.expect_download(timeout=20000) as download:anchor.click()
                downloaded=Path(download.value.path())
                def digest(p):
                    with p.open('rb') as fh:return hashlib.file_digest(fh,'sha256').hexdigest()
                assert digest(downloaded)==digest(archive)
                report.setdefault('separateFixtureEvidence',{})['sqliteBackup']={'preparation':'official SQLite demo installer; not Windows MySQL setup','database':'SQLite','backupBytes':archive.stat().st_size,'sha256':digest(archive),'downloadMatches':True,'sensitiveArchiveRetained':False}
                tab.screenshot(path=str(h['out']/'sqlite-backup-visible.png'),full_page=True)
                proof('gov-backup','Actual SQLite backup created and downloaded through visible UI; bytes and digest match, secret archive not retained')
            finally:
                h['page']=owner;owner.bring_to_front();ctx.close()
                proc.terminate()
                try:proc.wait(timeout=10)
                except subprocess.TimeoutExpired:proc.kill();proc.wait(timeout=10)
    cases=[
      ('مراجع اعتماد مستقل',reviewer_fixture),('منفذ صرف مستقل',executor_fixture),
      ('إسناد دور إضافي لمستخدم تجريبي',granted),('سحب الإسناد نفسه',revoke),
      ('اقتراح موعد حجز بديل',alternative),('تسجيل قبول الموعد المقترح',answer),('ربط حساب عميل بالحجز',link_customer),
      ('تسجيل فشل فحص الجاهزية',readiness_fail),('طلب استثناء فحص',exception),('اعتماد استثناء وإقفال مناسبة مستقلة',close_event),
      ('طلب تغيير المستفيد واعتماده',beneficiary),('مطابقة قبض بواسطة مراجع مستقل',match_receipt),
      ('طلب مصروف فعلي',expense),('اعتماد وتنفيذ مصروف بهويات منفصلة',execute),
      ('طلب تسوية دائنة',credit),('إلغاء الطلب المالي',cancel),('طلب عكس حركة مثبتة',reversal),
      ('طلب تحويل بين حسابين',transfer),('طلب صرف من مستحق مورد',source_payment),
      ('أمر توريد مستقل بمقدم تعاقدي وقبول المورد',supplier_order),('طلب مقدم توريد',advance),('تقديم التسليم من الإدارة',work_submit),
      ('تعليق وإعادة تفعيل حساب تجريبي',user_state),('تحديد إشعار كمقروء',notices),('حفظ قنوات الإشعار',channels),
      ('حفظ خطة التشغيل المحلي',deployment),('إصدار مفتاح ربط جهاز',enrollment),
      ('تعديل وحذف مسودة محلية',local_edit_delete),('مزامنة مسودة عبر الزر المرئي',local_sync),
      ('اعتماد هوية عامة موقعة لخادم فرع (مرحلة التسجيل فقط)',branch_identity),('إنشاء نسخة SQLite وتنزيلها من الواجهة',sqlite_backup),
    ]
    try:
        for title,fn in cases:
            step(title,fn)
    finally:
        h['page']=owner;owner.bring_to_front()
        for ctx in contexts:ctx.close()
        report['remainingCoveragePlan']={'requested':sorted(REMAINING),'separateLanes':SEPARATE_LANES}
        h['write']()
