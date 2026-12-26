"""Actual installed-source browser role-enrollment proof over two real disposable MySQL stores.
Backend fixture provisions authority/identity only. All issue/re-export/redeem/login/revoke are visible UI actions.
Private manifest, downloads and signed proofs remain temporary and are never included in screenshots/artifacts."""
import os,json,tempfile,subprocess,time,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
m=json.loads(Path(os.environ['QA_EXTERNAL_UI_MANIFEST']).read_text())
out=Path('reports/external-visible');out.mkdir(parents=True,exist_ok=True)
APP=Path('src/public').resolve()
def launch(port,env,log):
 return subprocess.Popen(['php','-S',f'127.0.0.1:{port}','-t',str(APP)],env={**os.environ,**env},stdout=log,stderr=log)
def snap(page,label):page.screenshot(path=str(out/(label+'.png')),full_page=True,mask=[page.locator('input[type=password], input[type=file], .erp-copy-value')])
def click(page,selector):target=page.locator(selector).first;target.wait_for(state='visible',timeout=30000);target.click()
def login(page,base,username,password,mode='staff'):
 page.goto(base)
 if mode!='staff':
  page.get_by_role('link',name={'customer':'دخول العملاء','supplier':'دخول الموردين'}[mode],exact=True).first.click()
 f=page.locator('form[data-p-form=login]');f.locator('[name=email]').fill(username);f.locator('[name=password]').fill(password);f.locator('button[type=submit]').click()
 if mode=='staff':page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
 else:expect(page.locator('.p-private-brand')).to_contain_text('حساب العميل' if mode=='customer' else 'بوابة المورد',timeout=30000)
def download(page,path):
 with page.expect_download(timeout=30000) as event:page.get_by_role('button',name='حفظ ملف الإذن الموقّع',exact=True).click()
 download=event.value;assert download.suggested_filename.endswith('.mrasimaccess')
 download.save_as(str(path));return hashlib.sha256(path.read_bytes()).hexdigest()
def issue(page,account,alias,path):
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
 redeem(page,base,path,password)
 form=page.locator('form[data-p-form=login]');form.locator('[name=email]').fill(alias);form.locator('[name=password]').fill(password);form.locator('button[type=submit]').click()
 expect(page.locator('.p-private-brand')).to_contain_text('حساب العميل' if audience=='CUSTOMER' else 'بوابة المورد',timeout=30000)
 page.get_by_role('link',name='مساحة العمل',exact=True).first.click()
 expect(page.locator('body')).not_to_contain_text('لوحة الإدارة')
 if audience=='CUSTOMER':expect(page.locator('body')).not_to_contain_text('بوابة المورد')
 else:expect(page.locator('body')).not_to_contain_text('حساب العميل')
 snap(page,'local-'+audience.lower()+'-scope')
 print('PASS actual visible local '+audience+' sign-in and scoped workspace',flush=True)
with tempfile.TemporaryDirectory(prefix='mrasim-external-private-') as td:
 private=Path(td)
 with (private/'center.log').open('wb') as c,(private/'branch.log').open('wb') as b:
  center_proc=launch(43198,m['center_env'],c);branch_proc=launch(43199,m['branch_env'],b)
  try:
   time.sleep(1)
   with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    center=browser.new_page(viewport={'width':1440,'height':1000})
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
    customer=browser.new_page(viewport={'width':1280,'height':900})
    supplier=browser.new_page(viewport={'width':1280,'height':900})
    redeem_login(customer,'http://127.0.0.1:43199',customer_file,customer_alias,customer_password,'CUSTOMER')
    redeem_login(supplier,'http://127.0.0.1:43199',supplier_file,supplier_alias,supplier_password,'SUPPLIER')
    # Owner explicitly revokes the customer; no assertion of instant propagation before signed file import.
    row=center.locator('.remote-intent-row').filter(has_text=customer_alias)
    row.get_by_role('button',name='إلغاء الإذن').click()
    dialog=center.locator('#dialog[open]');dialog.locator('[name=confirm]').check();dialog.get_by_role('button',name='إلغاء الإذن',exact=True).click()
    revoke=private/'customer-revoke.mrasimaccess';download(center,revoke)
    revoker=browser.new_page(viewport={'width':1280,'height':900})
    redeem(revoker,'http://127.0.0.1:43199',revoke)
    form=revoker.locator('form[data-p-form=login]');form.locator('[name=email]').fill(customer_alias);form.locator('[name=password]').fill(customer_password);form.locator('button[type=submit]').click()
    expect(form.locator('[data-p-message]')).to_be_visible(timeout=15000)
    assert revoker.locator('.p-private-brand').count()==0
    snap(revoker,'04-revoked-login-denied')
    supplier.reload();expect(supplier.locator('.p-private-brand')).to_contain_text('بوابة المورد',timeout=30000)
    snap(supplier,'05-unaffected-supplier')
    print('PASS actual signed revoke denies customer local login and other supplier remains authorized',flush=True)
    browser.close()
  finally:
   for proc in (center_proc,branch_proc):
    proc.terminate()
    try:proc.wait(timeout=10)
    except subprocess.TimeoutExpired:proc.kill()
