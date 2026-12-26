"""Actual installed-source browser role-enrollment proof over two real disposable MySQL stores.
Backend fixture provisions authority/identity only. All issue/re-export/redeem/login/revoke are visible UI actions.
Private manifest, downloads and signed proofs remain temporary and are never included in screenshots/artifacts."""
import os,json,tempfile,subprocess,time,hashlib,base64
from pathlib import Path
APP=Path(os.environ['QA_INSTALLED_ROOT'])/'public'
PHP=os.environ['QA_REMOTE_PHP'];INI=os.environ['QA_REMOTE_PHP_INI']
HERE=Path(__file__).resolve().parent
def qaPage(browser,**kwargs):
 page=browser.new_page(**kwargs)
 page.add_init_script("""document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='input[type=password],.erp-copy-value{color:transparent!important;text-shadow:none!important;-webkit-text-security:disc!important}';document.head.appendChild(s);const b=document.createElement('div');b.textContent='EXACT INSTALLED PRODUCT UI — SAME HOST EXTERNAL ENGINEERING FIXTURES; NOT PHYSICAL LAN';Object.assign(b.style,{position:'fixed',bottom:'0',left:'0',right:'0',background:'#1d2939',color:'white',padding:'4px',font:'bold 12px sans-serif',textAlign:'center',pointerEvents:'none',zIndex:'2147483647'});document.body.appendChild(b)})""")
 page.bring_to_front();return page
from playwright.sync_api import sync_playwright,expect
m=json.loads(Path(os.environ['QA_EXTERNAL_UI_MANIFEST']).read_text())
out=Path(os.environ['QA_REMOTE_REVIEW'])/'screenshots';out.mkdir(parents=True,exist_ok=True)
def launch(port,env,log):
 return subprocess.Popen([PHP,'-c',INI,'-S',f'127.0.0.1:{port}','-t',str(APP)],env={**os.environ,**env},stdout=log,stderr=log,cwd=str(Path(PHP).parent))
def snap(page,label):page.bring_to_front();page.wait_for_timeout(250);page.screenshot(path=str(out/(label+'.png')),full_page=True,mask=[page.locator('input[type=password], input[type=file], .erp-copy-value')])
def click(page,selector):page.bring_to_front();target=page.locator(selector).first;target.wait_for(state='visible',timeout=30000);target.click()
def login(page,base,username,password,mode='staff'):
 page.bring_to_front();page.goto(base)
 if mode!='staff':
  page.get_by_role('link',name={'customer':'دخول العملاء','supplier':'دخول الموردين'}[mode],exact=True).first.click()
 f=page.locator('form[data-p-form=login]');f.locator('[name=email]').fill(username);f.locator('[name=password]').fill(password);f.locator('button[type=submit]').click()
 if mode=='staff':page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
 else:expect(page.locator('.p-private-brand')).to_contain_text('حساب العميل' if mode=='customer' else 'بوابة المورد',timeout=30000)
def download(page,path):
 page.bring_to_front()
 with page.expect_download(timeout=30000) as event:page.get_by_role('button',name='حفظ ملف الإذن الموقّع',exact=True).click()
 download=event.value;assert download.suggested_filename.endswith('.mrasimaccess')
 download.save_as(str(path));return hashlib.sha256(path.read_bytes()).hexdigest()
def issue(page,account,alias,path):
 page.bring_to_front()
 page.get_by_role('button',name='إصدار إذن جديد').click()
 dialog=page.locator('#dialog[open]');dialog.locator('[name=account]').select_option(account)
 dialog.locator('[name=username]').fill(alias);dialog.locator('[name=confirm]').check()
 dialog.get_by_role('button',name='إصدار إذن جديد',exact=True).click()
 page.get_by_role('button',name='حفظ ملف الإذن الموقّع',exact=True).wait_for(state='visible',timeout=30000)
 return download(page,path)
def redeem(page,base,path,password=''):
 page.goto(base);page.get_by_role('link',name='تفعيل وصول بإذن المنشأة',exact=True).first.click()
 form=page.locator('form[data-p-form=branch-external-redeem]')
 with page.expect_file_chooser() as fc:form.locator('[name=access_file]').click()
 fc.value.set_files(str(path))
 if password:
  form.locator('[name=password]').fill(password);form.locator('[name=confirm_password]').fill(password)
 form.get_by_role('button',name='استيراد الإذن').click()
 page.locator('form[data-p-form=login]').wait_for(state='visible',timeout=30000)
def redeem_login(page,base,path,alias,password,audience):
 page.bring_to_front()
 redeem(page,base,path,password)
 form=page.locator('form[data-p-form=login]');form.locator('[name=email]').fill(alias);form.locator('[name=password]').fill(password);form.locator('button[type=submit]').click()
 expect(page.locator('.p-private-brand')).to_contain_text('حساب العميل' if audience=='CUSTOMER' else 'بوابة المورد',timeout=30000)
 page.get_by_role('link',name='مساحة العمل',exact=True).first.click()
 expect(page.locator('body')).not_to_contain_text('لوحة الإدارة')
 if audience=='CUSTOMER':expect(page.locator('body')).not_to_contain_text('بوابة المورد')
 else:expect(page.locator('body')).not_to_contain_text('حساب العميل')
 snap(page,'local-'+audience.lower()+'-scope')
 print('PASS actual visible local '+audience+' sign-in and scoped workspace',flush=True)
with tempfile.TemporaryDirectory(prefix='mrasim-external-private-',dir=os.environ['QA_REMOTE_PRIVATE_ROOT']) as td:
 private=Path(td)
 with (private/'center.log').open('wb') as c,(private/'branch.log').open('wb') as b:
  center_proc=launch(43198,m['center_env'],c);branch_proc=launch(43199,m['branch_env'],b)
  try:
   time.sleep(1)
   with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=False,args=['--window-position=0,0','--window-size=1280,900'])
    center=qaPage(browser,viewport={'width':1200,'height':800})
    login(center,'http://127.0.0.1:43198',m['owner_alias'],m['owner_password'])
    click(center,'a[href="#/branches-tree"]:visible')
    click(center,'a[href="#/branch-edit/'+m['branch']+'"]:visible')
    center.get_by_role('link',name='إدارة إذن الوصول المحلي',exact=True).click()
    center.get_by_role('button',name='إصدار إذن جديد').wait_for(state='visible',timeout=30000)
    snap(center,'01-owner-eligible-accounts')
    customer_file=private/'customer.mrasimaccess';supplier_file=private/'supplier.mrasimaccess'
    customer_alias='qa-local-customer';supplier_alias='qa-local-supplier'
    customer_password='QA-local-customer-password-2026!';supplier_password='QA-local-supplier-password-2026!'
    first_sha=issue(center,m['customer']+':CUSTOMER',customer_alias,customer_file)
    snap(center,'02-customer-issued-no-acceptance-claim')
    # Exact same-wire re-export is an explicit owner action, no new authorization.
    row=center.locator('.remote-intent-row').filter(has_text=customer_alias)
    row.get_by_role('button',name='إعادة حفظ نفس الإذن').click()
    dialog=center.locator('#dialog[open]');dialog.locator('[name=confirm]').check();dialog.get_by_role('button',name='إعادة الحفظ',exact=True).click()
    second_sha=download(center,private/'customer-copy.mrasimaccess');assert first_sha==second_sha
    print('PASS actual owner visible same-wire re-export',flush=True)
    issue(center,m['supplier_user']+':SUPPLIER',supplier_alias,supplier_file)
    snap(center,'03-supplier-issued-no-acceptance-claim')
    customer=qaPage(browser,viewport={'width':1200,'height':800})
    supplier=qaPage(browser,viewport={'width':1200,'height':800})
    redeem_login(customer,'http://127.0.0.1:43199',customer_file,customer_alias,customer_password,'CUSTOMER')
    redeem_login(supplier,'http://127.0.0.1:43199',supplier_file,supplier_alias,supplier_password,'SUPPLIER')
    # Actual owner/branch staff recovery exchange for exact already accepted issue; no new authority.
    row=center.locator('.remote-intent-row').filter(has_text=customer_alias)
    with center.expect_download(timeout=30000) as request_event:row.get_by_role('button',name='حفظ طلب إثبات الاسترداد').click()
    request_download=request_event.value;assert request_download.suggested_filename.endswith('.mrasimrecoveryrequest')
    request_file=private/'customer-recovery.mrasimrecoveryrequest';request_download.save_as(str(request_file))
    safe_request=json.loads(request_file.read_text());assert set(safe_request)=={'user','prior_issue_sha256'} and safe_request['user']==m['customer'] and safe_request['prior_issue_sha256']==first_sha
    local_staff=qaPage(browser,viewport={'width':1200,'height':800})
    login(local_staff,'http://127.0.0.1:43199',m['local_staff_alias'],m['local_staff_password'])
    click(local_staff,'a[href="#/branch-external-recovery"]:visible')
    local_staff.get_by_role('button',name='إنشاء إثبات الاسترداد الموقّع').click()
    dialog=local_staff.locator('#dialog[open]')
    with local_staff.expect_file_chooser() as fc:dialog.locator('[name=proof_file]').click()
    fc.value.set_files(str(request_file));dialog.locator('[name=confirm]').check();dialog.get_by_role('button',name='إنشاء الإثبات',exact=True).click()
    with local_staff.expect_download(timeout=30000) as proof_event:local_staff.get_by_role('button',name='حفظ إثبات الاسترداد الموقّع').click()
    proof=proof_event.value;assert proof.suggested_filename.endswith('.mrasimrecovery')
    proof_file=private/'customer-recovery.mrasimrecovery';proof.save_as(str(proof_file))
    snap(local_staff,'recovery-staff-signed-proof')
    row=center.locator('.remote-intent-row').filter(has_text=customer_alias);row.get_by_role('button',name='استيراد إثبات الاسترداد').click()
    dialog=center.locator('#dialog[open]')
    with center.expect_file_chooser() as fc:dialog.locator('[name=proof_file]').click()
    fc.value.set_files(str(proof_file));dialog.locator('[name=confirm]').check();dialog.get_by_role('button',name='التحقق والاسترداد',exact=True).click()
    expect(center.get_by_text('الإذن السابق قُبل بالفعل؛ لم يُصدر إذن مكرر.',exact=True)).to_be_visible(timeout=15000)
    snap(center,'recovery-already-accepted-no-new-authorization')
    expect(center.get_by_role('button',name='حفظ ملف الإذن الموقّع',exact=True)).to_have_count(0)
    expect(center.locator('[data-external-access-proof]')).to_be_hidden()
    print('PASS no-wire reconciliation immediately removes old bearer download panel',flush=True)
    print('PASS actual visible safe recovery request, authorized node proof and ALREADY_ACCEPTED/no new permission',flush=True)
    # Explicit refresh is a visible action, not just route auto-load.
    rows=center.locator('.remote-intent-row')
    exact_count=rows.count();assert exact_count==2
    with center.expect_response(lambda r:'branch-external-options' in r.url and r.request.method=='POST',timeout=30000) as refresh_response:
     center.get_by_role('button',name='تحديث الأذونات المتاحة',exact=True).click()
    assert refresh_response.value.status==200
    expect(rows).to_have_count(exact_count,timeout=30000)
    expect(rows.filter(has_text=customer_alias)).to_have_count(1)
    expect(rows.filter(has_text=supplier_alias)).to_have_count(1)
    snap(center,'explicit-access-refresh-no-duplicate')
    print('PASS actual explicit external access options refresh preserves exact actors',flush=True)
    # Visible owner issues the successor using the same local account and current lease.
    row=rows.filter(has_text=customer_alias)
    row.get_by_role('button',name='تجديد الإذن',exact=True).click()
    dialog=center.locator('#dialog[open]');dialog.locator('[name=confirm]').check()
    dialog.get_by_role('button',name='تجديد الإذن',exact=True).click()
    center.get_by_role('button',name='حفظ ملف الإذن الموقّع',exact=True).wait_for(state='visible',timeout=30000)
    renew=private/'customer-renew.mrasimaccess';renew_sha=download(center,renew)
    def body(path):
     frame=json.loads(path.read_text());assert set(frame)=={'body','sig'}
     return json.loads(base64.b64decode(frame['body'],validate=True))
    prior=body(customer_file);successor=body(renew)
    assert successor['action']=='RENEW' and successor['sequence']==prior['sequence']+1 and successor['previous_sha256']==first_sha and renew_sha!=first_sha
    for key in ('org','partition','node','user','username','audience','lease_sha256','lease_expires_at'):
     assert successor[key]==prior[key]
    assert successor['expires_at']<=prior['lease_expires_at'] and successor['redeem_by']<=successor['expires_at']
    snap(center,'renew-issued-same-lease-no-acceptance-claim')
    renewed=qaPage(browser,viewport={'width':1200,'height':800})
    redeem(renewed,'http://127.0.0.1:43199',renew)
    expect(renewed.get_by_text('جُدد الإذن المحلي؛ سجّل الدخول بحسابك المحلي.',exact=True)).to_be_visible(timeout=15000)
    snap(renewed,'renewed-local-import-visible')
    f=renewed.locator('form[data-p-form=login]');f.locator('[name=email]').fill(customer_alias);f.locator('[name=password]').fill(customer_password);f.locator('button[type=submit]').click()
    expect(renewed.locator('.p-private-brand')).to_contain_text('حساب العميل',timeout=30000)
    renewed.get_by_role('link',name='مساحة العمل',exact=True).first.click()
    expect(renewed.locator('body')).not_to_contain_text('لوحة الإدارة')
    expect(renewed.locator('body')).not_to_contain_text('بوابة المورد')
    snap(renewed,'renewed-account-same-password-scoped-login')
    print('PASS actual signed external access renewal redeemed and existing local login preserved within lease',flush=True)
    # Owner explicitly revokes the customer; no assertion of instant propagation before signed file import.
    row=center.locator('.remote-intent-row').filter(has_text=customer_alias)
    row.get_by_role('button',name='إلغاء الإذن').click()
    dialog=center.locator('#dialog[open]');dialog.locator('[name=confirm]').check();dialog.get_by_role('button',name='إلغاء الإذن',exact=True).click()
    revoke=private/'customer-revoke.mrasimaccess';download(center,revoke)
    revoker=qaPage(browser,viewport={'width':1200,'height':800})
    redeem(revoker,'http://127.0.0.1:43199',revoke)
    form=revoker.locator('form[data-p-form=login]');form.locator('[name=email]').fill(customer_alias);form.locator('[name=password]').fill(customer_password);form.locator('button[type=submit]').click()
    expect(form.locator('[data-p-message]')).to_be_visible(timeout=15000)
    assert revoker.locator('.p-private-brand').count()==0
    snap(revoker,'04-revoked-login-denied')
    customer.bring_to_front();customer.reload()
    expect(customer.locator('.p-workspace-card').filter(has_text='حساب العميل')).to_have_count(0,timeout=15000)
    expect(customer.locator('.p-private-brand')).to_have_count(0)
    snap(customer,'revoked-existing-customer-scope-denied')
    renewed.bring_to_front();renewed.reload()
    expect(renewed.locator('.p-workspace-card').filter(has_text='حساب العميل')).to_have_count(0,timeout=15000)
    expect(renewed.locator('.p-private-brand')).to_have_count(0)
    snap(renewed,'revoked-renewed-customer-scope-denied')
    supplier.bring_to_front();supplier.reload();supplier.locator('.p-workspace-card').filter(has_text='بوابة المورد').wait_for(state='visible',timeout=30000)
    expect(supplier.locator('.p-workspace-card').filter(has_text='حساب العميل')).to_have_count(0)
    supplier.locator('.p-workspace-card').filter(has_text='بوابة المورد').click()
    expect(supplier.locator('.p-private-brand')).to_contain_text('بوابة المورد',timeout=30000)
    snap(supplier,'05-unaffected-supplier')
    print('PASS actual signed revoke denies customer local login and other supplier remains authorized',flush=True)
    browser.close()
  finally:
   for proc in (center_proc,branch_proc):
    proc.terminate()
    try:proc.wait(timeout=10)
    except subprocess.TimeoutExpired:proc.kill()
