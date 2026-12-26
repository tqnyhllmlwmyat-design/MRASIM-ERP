"""Actual source UI on two verified independently writable MySQL stores with signed HTTPS transport.
The engineering fixture creates only runtime and catalog. Business mode/intent/decision operations are visible UI.
CLI pump only schedules exact authenticated transport; no direct business action, no private manifest in artifacts."""
import os,json,tempfile,subprocess,time,datetime,hashlib
from PIL import Image
from pathlib import Path
APP=Path(os.environ['QA_INSTALLED_ROOT'])/'public'
PHP=os.environ['QA_REMOTE_PHP'];INI=os.environ['QA_REMOTE_PHP_INI']
HERE=Path(__file__).resolve().parent
def qaPage(browser,**kwargs):
 page=browser.new_page(**kwargs)
 page.add_init_script("""document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='input[type=password],.erp-copy-value{color:transparent!important;text-shadow:none!important;-webkit-text-security:disc!important}';document.head.appendChild(s);const b=document.createElement('div');b.textContent='EXACT INSTALLED PRODUCT UI — SAME HOST EXTERNAL ENGINEERING FIXTURES; NOT PHYSICAL LAN';Object.assign(b.style,{position:'fixed',bottom:'0',left:'0',right:'0',background:'#1d2939',color:'white',padding:'4px',font:'bold 12px sans-serif',textAlign:'center',pointerEvents:'none',zIndex:'2147483647'});document.body.appendChild(b)})""")
 page.bring_to_front();return page
from playwright.sync_api import sync_playwright,expect
manifest=Path(os.environ['SYNC_QA_BROWSER_MANIFEST'])
m=json.loads(manifest.read_text());out=Path(os.environ['QA_REMOTE_REVIEW'])/'screenshots';out.mkdir(parents=True,exist_ok=True)
base='http://127.0.0.1:43200';local='http://127.0.0.1:43201'
def env(c):return {**os.environ,'MRASIM_DB_DSN':c['db_dsn'],'MRASIM_DB_USER':c['db_user'],'MRASIM_DB_PASSWORD':c['db_password'],'MRASIM_APP_KEY':c['secret'],'MRASIM_STORAGE':c['storage'],'MRASIM_PUBLIC_SLUG':m['org_slug'],'MRASIM_DEMO':'0','MRASIM_MAIL_ENABLED':'0'}
def pump():
 time.sleep(1.1)
 result=subprocess.run([PHP,'-c',INI,str(HERE/'pump.php'),str(manifest)],check=True,timeout=120,capture_output=True,text=True,cwd=str(Path(PHP).parent))
 # Worker output is already safe result counts, not signed wire or contacts.
 print('ENGINEERING transport pump '+result.stdout.strip()[:500],flush=True)
def snap(page,name):page.bring_to_front();page.wait_for_timeout(250);page.screenshot(path=str(out/(name+'.png')),full_page=True,mask=[page.locator('input[type=password],.erp-copy-value')])
def click(page,selector):page.bring_to_front();loc=page.locator(selector).first;loc.wait_for(state='visible',timeout=30000);loc.click()
def login(page,url,account,mode):
 page.bring_to_front();page.goto(url)
 if mode!='staff':page.get_by_role('link',name='دخول العملاء' if mode=='customer' else 'دخول الموردين',exact=True).first.click()
 form=page.locator('form[data-p-form=login]');form.locator('[name=email]').fill(account['login']);form.locator('[name=password]').fill(account['password']);form.locator('button[type=submit]').click()
 if mode=='staff':page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
 else:expect(page.locator('.p-private-brand')).to_contain_text('حساب العميل',timeout=30000)
def visible_sync(page,name,expected_delivered=None,expected_policy=None):
 page.bring_to_front();click(page,'a[href="#/sync"]:visible')
 button=page.get_by_role('button',name='مزامنة خوادم الفروع الآن',exact=True)
 button.wait_for(state='visible',timeout=30000);snap(page,name+'-before')
 time.sleep(1.1)
 with page.expect_response(lambda r:'r=branch-sync-now' in r.url and r.request.method=='POST',timeout=60000) as event:button.click()
 response=event.value;assert response.status==200
 evidence=response.json()['data']
 assert evidence['retry']==0 and evidence['pending']==0
 if expected_delivered is not None:assert evidence['delivered']==expected_delivered
 if expected_policy is not None:assert evidence['policy']['status']==expected_policy
 expect(page.get_by_text('تم التحقق من سياسة المركز',exact=False).first).to_be_visible(timeout=30000)
 snap(page,name+'-after')
 print('SAFE visible signed sync result delivered='+str(evidence['delivered'])+' retry='+str(evidence['retry'])+' pending='+str(evidence['pending'])+' policy='+str(evidence['policy']['status']),flush=True)
 return evidence
def visible_flags(page,enabled):
 page.bring_to_front();click(page,'a[href="#/policies"]:visible')
 page.locator('[data-erp-do="org-policy"]').click()
 dialog=page.locator('#dialog[open]')
 dialog.locator('input[name=customers]').set_checked(enabled);dialog.locator('input[name=suppliers]').set_checked(enabled)
 legal=dialog.locator('input[name=legal_name]')
 if not legal.input_value():legal.fill('QA Distributed Organization')
 with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST',timeout=30000) as result:
  dialog.locator('button[type=submit]').click()
 assert result.value.status==200;expect(dialog).to_have_count(0,timeout=30000)
def branch_guest_flags(page,enabled,label):
 page.bring_to_front();page.goto(local+'/#/login?mode=staff');page.reload()
 page.locator('form[data-p-form=login]').wait_for(state='visible',timeout=30000)
 for name in ('دخول العملاء','دخول الموردين'):
  links=page.get_by_role('link',name=name,exact=True)
  if enabled:expect(links.first).to_be_visible(timeout=15000)
  else:expect(links).to_have_count(0,timeout=15000)
 snap(page,label)
def owner_branch(page):
 page.bring_to_front()
 if '/branch-edit/' not in page.url:
  click(page,'a[href="#/branches-tree"]:visible');click(page,'a[href="#/branch-edit/'+m['branch_id']+'"]:visible')
def set_mode(page,mode):
 owner_branch(page);page.get_by_role('button',name='تغيير وضع استقبال طلبات الفرع').click()
 dialog=page.locator('#dialog[open]');dialog.locator('[name=mode]').select_option(mode);dialog.get_by_role('button',name='حفظ وضع استقبال طلبات الفرع').click()
 expect(dialog).to_have_count(0,timeout=30000)
 expected='طلب مبدئي' if mode=='PENDING_REQUEST' else 'طلب مباشر'
 expect(page.locator('.remote-intent-owner')).to_contain_text(expected)
def catalog(page):
 page.bring_to_front()
 # Existing private customer site link returns to visible public homepage; use catalog nav.
 private_link=page.locator('.p-private-site:visible').first
 public_link=page.get_by_role('link',name='دليل المنشأة',exact=True).first
 # Reload is asynchronous: wait for actual rendered private/public navigation, not a transient zero count.
 private_link.or_(public_link).first.wait_for(state='visible',timeout=30000)
 if private_link.is_visible():private_link.click()
 public_link.wait_for(state='visible',timeout=30000);public_link.click()
 page.locator('[data-p-catalog]').wait_for(state='visible')
def request(page,offset,note):
 catalog(page)
 card=page.locator('[data-p-catalog-item="'+m['offer_id']+'"]')
 expect(card).to_contain_text('إتاحة غير مؤكدة')
 card.get_by_role('link',name='التفاصيل').click()
 offer_name=page.locator('h1').inner_text()
 page.get_by_role('link',name='أضف إلى طلب حجز').click()
 f=page.locator('form[data-p-form=booking-request]');f.wait_for(state='visible')
 f.locator('[name=resource_id]').select_option(m['hall_id'])
 expect(f.locator('[name=package_id]')).to_have_value(m['offer_id'])
 extra=f.locator('[name=extra_'+m['extra_id']+']');extra.fill('2');extra_name=extra.get_attribute('aria-label').removeprefix('كمية ')
 day=(datetime.date.today()+datetime.timedelta(days=offset)).isoformat()
 f.locator('[name=start]').fill(day+'T17:00');f.locator('[name=end]').fill(day+'T22:00')
 f.locator('[name=expected_guests]').fill('20');f.locator('[name=requirements]').fill('متطلب مرئي للاختبار');f.locator('[name=note]').fill(note)
 expect(f.locator('button[data-mode=send]')).to_have_count(0)
 expect(f.locator('button[data-mode=local]')).to_have_count(0)
 return f,offer_name,extra_name
known=set()
def first_intent(page,label):
 page.locator('[data-remote-intent-region]').wait_for(state='visible')
 for _ in range(60):
  found=set(page.locator('[data-remote-intent-row]').evaluate_all('(rows)=>rows.map(r=>r.dataset.remoteIntentRow)'))-known
  if found:
   assert len(found)==1,'exactly one newly visible intent expected'
   id=found.pop();known.add(id)
   expect(page.locator('[data-remote-intent-row="'+id+'"]')).to_contain_text(label,timeout=30000)
   return id
  time.sleep(.5)
 raise AssertionError('new visible intent ID not found')
def refresh_customer(page):
 page.get_by_role('button',name='تحديث الحالات').click()
def branch_row(page,intent,label):
 if 'branch-intents' not in page.url:click(page,'a[href="#/branch-intents"]:visible')
 else:page.get_by_role('button',name='تحديث الحالات').click()
 row=page.locator('[data-remote-intent-row="'+intent+'"]');expect(row).to_contain_text(label,timeout=30000);return row
def decide(page,row,decision):
 page.bring_to_front()
 row.locator('button[data-remote-intent-decision="'+decision+'"]').click()
 dialog=page.locator('#dialog[open]');dialog.get_by_role('button',name='قبول الطلب للمراجعة لدى الفرع' if decision=='ACCEPT' else 'رفض الطلب',exact=True).click()
 expect(dialog).to_have_count(0,timeout=30000)
with tempfile.TemporaryDirectory(prefix='mrasim-intent-ui-private-',dir=os.environ['QA_REMOTE_PRIVATE_ROOT']) as td:
 private=Path(td)
 with (private/'center.log').open('wb') as c,(private/'branch.log').open('wb') as b:
  servers=[subprocess.Popen([PHP,'-c',INI,'-S','127.0.0.1:43200','-t',str(APP)],env=env(m['center']),stdout=c,stderr=c,cwd=str(Path(PHP).parent)),subprocess.Popen([PHP,'-c',INI,'-S','127.0.0.1:43201','-t',str(APP)],env=env(m['branch']),stdout=b,stderr=b,cwd=str(Path(PHP).parent))]
  try:
   time.sleep(1)
   with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=False,args=['--window-position=0,0','--window-size=1280,900'])
    owner=qaPage(browser,viewport={'width':1200,'height':800});customer=qaPage(browser,viewport={'width':1200,'height':800});staff=qaPage(browser,viewport={'width':1200,'height':800})
    login(owner,base,m['owner'],'staff')
    expect(owner.locator('a[href="#/branch-intents"]:visible')).to_have_count(0)
    set_mode(owner,'PENDING_REQUEST');snap(owner,'01-owner-pending-mode')
    login(customer,base,m['customer'],'customer')
    f,offer_name,extra_name=request(customer,7,'طلب مبدئي مرئي للاختبار')
    expect(f.locator('button[data-mode=intent]')).to_be_enabled()
    snap(customer,'02-full-pending-request');f.locator('button[data-mode=intent]').click()
    first=first_intent(customer,'طلب مبدئي غير مؤكد')
    snap(customer,'03-center-pending');print('PASS visible center PENDING not confirmed',flush=True)
    pump();login(staff,local,m['staff'],'staff')
    row=branch_row(staff,first,'استلمه الفرع')
    expect(row.locator('button[data-remote-intent-decision=ACCEPT]')).to_have_count(0)
    snap(staff,'04a-branch-received-before-signed-ack-no-accept')
    # Visible actual branch manual sync returns the receipt. First pump above is background transport plumbing only.
    click(staff,'a[href="#/sync"]:visible')
    manual=staff.get_by_role('button',name='مزامنة خوادم الفروع الآن',exact=True)
    manual.wait_for(state='visible',timeout=30000);snap(staff,'04b-manual-sync-before')
    time.sleep(1.1);manual.click()
    expect(staff.get_by_text('تم التحقق من سياسة المركز',exact=False).first).to_be_visible(timeout=30000)
    snap(staff,'04c-manual-sync-accepted-transport')
    refresh_customer(customer)
    expect(customer.locator('[data-remote-intent-row="'+first+'"]')).to_contain_text('استلمه الفرع',timeout=30000)
    row=branch_row(staff,first,'استلمه الفرع');expect(row.locator('button[data-remote-intent-decision=ACCEPT]')).to_be_visible()
    details=row.locator('.remote-intent-request-details');expect(details).to_contain_text('القاعات والموارد المختارة');expect(details).to_contain_text(offer_name);expect(details).to_contain_text(extra_name);expect(details).to_contain_text('متطلب مرئي للاختبار');expect(details).to_contain_text('طلب مبدئي مرئي للاختبار');expect(details).to_contain_text('20')
    expect(customer.locator('.remote-intent-request-details')).to_have_count(0)
    expect(customer.locator('[data-remote-intent-row="'+first+'"]').locator('strong')).to_contain_text('غير مؤكد')
    snap(staff,'04-branch-received-unconfirmed');decide(staff,row,'ACCEPT')
    row=staff.locator('[data-remote-intent-row="'+first+'"]');expect(row).to_contain_text('تحت المراجعة',timeout=30000)
    booking_id=row.locator('[data-remote-intent-booking]').inner_text()
    snap(staff,'05-branch-under-review')
    click(staff,'a[href="#/bookings"]:visible');click(staff,'a[href="#/booking/'+booking_id+'"]:visible')
    expect(staff.locator('body')).to_contain_text(offer_name)
    expect(staff.locator('body')).to_contain_text(extra_name)
    expect(staff.locator('body')).to_contain_text('متطلب مرئي للاختبار')
    snap(staff,'06-actual-branch-booking-selection')
    pump();refresh_customer(customer)
    expect(customer.locator('[data-remote-intent-row="'+first+'"]')).to_contain_text('تحت المراجعة',timeout=30000)
    snap(customer,'07-center-under-review');print('PASS signed accepted intent actual branch booking with full selected offer/extra/requirements, not confirmed',flush=True)
    # Existing authorized bookings role: actual visible attachment upload on the accepted booking.
    staff.bring_to_front();click(staff,'a[href="#/bookings"]:visible');click(staff,'a[href="#/booking/'+booking_id+'"]:visible')
    proof_file=private/'synthetic-attachment-46.png'
    Image.new('RGB',(16,16),(12,105,164)).save(proof_file,format='PNG')
    proof_bytes=proof_file.read_bytes();proof_sha=hashlib.sha256(proof_bytes).hexdigest()
    staff.get_by_role('button',name='رفع مرفق',exact=True).click()
    dialog=staff.locator('#dialog[open]');dialog.locator('[name=file_purpose]').select_option('CUSTOMER_DOCUMENT')
    with staff.expect_file_chooser() as fc:dialog.locator('[name=attachment]').click()
    fc.value.set_files(str(proof_file));snap(staff,'attachment-visible-selected')
    with staff.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST',timeout=30000) as uploaded:
     dialog.locator('button[type=submit]').click()
    assert uploaded.value.status==200;expect(dialog).to_have_count(0,timeout=30000)
    expect(staff.get_by_role('link',name=proof_file.name,exact=True)).to_be_visible(timeout=30000)
    snap(staff,'attachment-visible-branch-stored')
    # Actual visible signed delivery, no hidden pump for this attachment.
    visible_sync(staff,'attachment-manual-signed',expected_delivered=1)
    owner.bring_to_front();click(owner,'a[href="#/bookings"]:visible')
    owner.reload();owner.locator('.erp-shell').wait_for()
    click(owner,'a[href="#/booking/'+booking_id+'"]:visible')
    link=owner.get_by_role('link',name=proof_file.name,exact=True)
    expect(link).to_have_count(1,timeout=30000);snap(owner,'attachment-visible-center-link')
    with owner.expect_download(timeout=30000) as got:link.click()
    received=private/'downloaded-center-attachment.png';got.value.save_as(str(received))
    assert received.read_bytes()==proof_bytes and hashlib.sha256(received.read_bytes()).hexdigest()==proof_sha
    visible_sync(staff,'attachment-replay-no-duplicate',expected_delivered=0)
    owner.reload();owner.locator('.erp-shell').wait_for()
    expect(owner.get_by_role('link',name=proof_file.name,exact=True)).to_have_count(1,timeout=30000)
    snap(owner,'attachment-center-one-after-retry')
    print('PASS actual branch attachment visible upload signed sync center download exact bytes and no duplicate',flush=True)

    set_mode(owner,'STOP_WHEN_UNVERIFIED');customer.bring_to_front();customer.reload()
    f,_,_=request(customer,8,'طلب مباشر مرئي للاختبار')
    expect(f.locator('button[data-mode=intent]')).to_be_disabled()
    snap(customer,'08-stop-unverified-disabled')
    pump();customer.bring_to_front();customer.reload()
    f=customer.locator('form[data-p-form=booking-request]')
    # Reload preserves selected offer/hall route but unsaved form inputs must be re-entered using visible UI.
    f.locator('[name=resource_id]').select_option(m['hall_id'])
    day=(datetime.date.today()+datetime.timedelta(days=8)).isoformat()
    f.locator('[name=start]').fill(day+'T17:00');f.locator('[name=end]').fill(day+'T22:00')
    f.locator('[name=note]').fill('طلب مباشر مرئي للاختبار')
    expect(f.locator('button[data-mode=intent]')).to_be_enabled();f.locator('button[data-mode=intent]').click()
    second=first_intent(customer,'جارٍ التواصل')
    snap(customer,'09-stop-contacting');pump();pump()
    row=branch_row(staff,second,'استلمه الفرع');decide(staff,row,'REJECT');pump();refresh_customer(customer)
    expect(customer.locator('[data-remote-intent-row="'+second+'"]')).to_contain_text('رُفض الطلب',timeout=30000)
    snap(customer,'10-stop-rejected')
    f,_,_=request(customer,9,'طلب انتهاء المهلة')
    if not f.locator('button[data-mode=intent]').is_enabled():pump();customer.bring_to_front();customer.reload();f=customer.locator('form[data-p-form=booking-request]');f.locator('[name=resource_id]').select_option(m['hall_id'])
    day=(datetime.date.today()+datetime.timedelta(days=9)).isoformat()
    f.locator('[name=start]').fill(day+'T17:00');f.locator('[name=end]').fill(day+'T22:00');f.locator('[name=note]').fill('طلب انتهاء المهلة')
    expect(f.locator('button[data-mode=intent]')).to_be_enabled();f.locator('button[data-mode=intent]').click()
    third=first_intent(customer,'جارٍ التواصل')
    time.sleep(32);refresh_customer(customer)
    expect(customer.locator('[data-remote-intent-row="'+third+'"]')).to_contain_text('انتهت مدة الطلب',timeout=30000)
    snap(customer,'11-real-expired-contacting');print('PASS visible genuine STOP live/REJECTED/EXPIRED states; no false confirmation',flush=True)
    # Real owner global portal policy and branch manual synchronization, same-host only.
    guest=qaPage(browser,viewport={'width':1200,'height':800})
    branch_guest_flags(guest,True,'global-policy-originally-enabled')
    visible_flags(owner,False);snap(owner,'global-policy-center-disabled')
    visible_sync(staff,'global-policy-disabled-sync',expected_policy='APPLIED')
    branch_guest_flags(guest,False,'global-policy-branch-denied')
    visible_flags(owner,True);snap(owner,'global-policy-center-reenabled')
    visible_sync(staff,'global-policy-reenabled-sync',expected_policy='APPLIED')
    branch_guest_flags(guest,True,'global-policy-branch-reenabled')
    print('PASS actual center visible global policy disable and reenable via branch manual sync and guest links',flush=True)

    browser.close()
  except Exception:
   for label,page in [('owner',locals().get('owner')),('customer',locals().get('customer')),('staff',locals().get('staff'))]:
    if page is not None:
     try:snap(page,'failure-'+label)
     except Exception:pass
   raise
  finally:
   for proc in servers:
    proc.terminate()
    try:proc.wait(timeout=10)
    except subprocess.TimeoutExpired:proc.kill()
