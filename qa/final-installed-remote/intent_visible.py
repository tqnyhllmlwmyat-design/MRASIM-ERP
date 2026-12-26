"""Exact installed Build46 owner global portal policy and visible staff synchronization only.
Synthetic same-host fixture establishes signed runtime; all test mutations and transfers via UI.
No attachment or remote booking replay, no hidden pump, no physical-host claim."""
import os,json,tempfile,subprocess,time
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
 policy=evidence['policy']['status']
 assert policy in ('APPLIED','UNCHANGED')
 success_text={'APPLIED':'تم التحقق وتطبيق سياسة المركز','UNCHANGED':'تم التحقق من سياسة المركز؛ لا تغييرات'}[policy]
 # Toast is ephemeral; record if visible, but durable post-state is the gate.
 toast=page.locator('#toast')
 if toast.is_visible() and success_text in toast.inner_text():snap(page,name+'-toast')
 print('POLICY_STAGE '+name+'-response-verified',flush=True)
 panel=page.locator('[data-branch-sync-status]');panel.wait_for(state='visible',timeout=30000)
 digits=str.maketrans('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')
 root_version=evidence['policy']['root_version'];branch_version=evidence['policy']['branch_version']
 assert isinstance(root_version,int) and isinstance(branch_version,int)
 for _ in range(50):
  rendered=panel.inner_text().translate(digits)
  if 'إصدار الجذر '+str(root_version) in rendered and 'إصدار الفرع '+str(branch_version) in rendered:break
  time.sleep(.1)
 assert 'إصدار الجذر '+str(root_version) in rendered and 'إصدار الفرع '+str(branch_version) in rendered
 snap(page,name+'-after')
 print('POLICY_STAGE '+name+'-visible-state-verified',flush=True)
 print('SAFE visible signed sync result delivered='+str(evidence['delivered'])+' retry='+str(evidence['retry'])+' pending='+str(evidence['pending'])+' policy='+str(evidence['policy']['status']),flush=True)
 return evidence
def visible_flags(page,enabled):
 page.bring_to_front();label='reenable' if enabled else 'disable'
 page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
 if '/policies' not in page.url:
  if not enabled:page.wait_for_url('**/#/overview',timeout=30000)
  snap(page,'policy-owner-overview-'+label)
  click(page,'a[href="#/branches-tree"]:visible');page.wait_for_url('**/#/branches-tree',timeout=30000)
  snap(page,'policy-owner-parent-'+label);print('POLICY_STAGE '+label+'-parent-navigation',flush=True)
  click(page,'a[href="#/policies"]:visible');page.wait_for_url('**/#/policies',timeout=30000)
 snap(page,'policy-owner-tab-'+label);print('POLICY_STAGE '+label+'-policy-tab',flush=True)
 page.locator('[data-erp-do="org-policy"]').wait_for(state='visible',timeout=30000)
 page.locator('[data-erp-do="org-policy"]').click()
 dialog=page.locator('#dialog[open]')
 dialog.locator('input[name=customers]').set_checked(enabled);dialog.locator('input[name=suppliers]').set_checked(enabled)
 legal=dialog.locator('input[name=legal_name]')
 if not legal.input_value():legal.fill('QA Distributed Organization')
 snap(page,'policy-owner-confirm-'+label)
 with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST',timeout=30000) as result:
  dialog.locator('button[type=submit]').click()
 assert result.value.status==200;expect(dialog).to_have_count(0,timeout=30000)
 print('POLICY_STAGE '+label+'-owner-saved',flush=True)
def branch_guest_flags(page,enabled,label):
 page.bring_to_front();page.goto(local+'/#/login?mode=staff');page.reload()
 page.locator('form[data-p-form=login]').wait_for(state='visible',timeout=30000)
 for name in ('دخول العملاء','دخول الموردين'):
  links=page.get_by_role('link',name=name,exact=True)
  if enabled:expect(links.first).to_be_visible(timeout=15000)
  else:expect(links).to_have_count(0,timeout=15000)
 snap(page,label)
 print('POLICY_STAGE '+label,flush=True)
with tempfile.TemporaryDirectory(prefix='mrasim-intent-ui-private-',dir=os.environ['QA_REMOTE_PRIVATE_ROOT']) as td:
 private=Path(td)
 with (private/'center.log').open('wb') as c,(private/'branch.log').open('wb') as b:
  servers=[subprocess.Popen([PHP,'-c',INI,'-S','127.0.0.1:43200','-t',str(APP)],env=env(m['center']),stdout=c,stderr=c,cwd=str(Path(PHP).parent)),subprocess.Popen([PHP,'-c',INI,'-S','127.0.0.1:43201','-t',str(APP)],env=env(m['branch']),stdout=b,stderr=b,cwd=str(Path(PHP).parent))]
  try:
   time.sleep(1)
   with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=False,args=['--window-position=0,0','--window-size=1280,900'])
    owner=qaPage(browser,viewport={'width':1200,'height':800})
    staff=qaPage(browser,viewport={'width':1200,'height':800})
    guest=qaPage(browser,viewport={'width':1200,'height':800})
    login(owner,base,m['owner'],'staff')
    login(staff,local,m['staff'],'staff')
    branch_guest_flags(guest,True,'global-policy-originally-enabled')
    visible_flags(owner,False);snap(owner,'global-policy-center-disabled')
    disabled=visible_sync(staff,'global-policy-disabled-sync',expected_delivered=0,expected_policy='APPLIED')
    branch_guest_flags(guest,False,'global-policy-branch-denied')
    visible_flags(owner,True);snap(owner,'global-policy-center-reenabled')
    reenabled=visible_sync(staff,'global-policy-reenabled-sync',expected_delivered=0,expected_policy='APPLIED')
    assert reenabled['policy']['root_version']>disabled['policy']['root_version']
    branch_guest_flags(guest,True,'global-policy-branch-reenabled')
    print('PASS actual center visible global policy disable and reenable via branch manual sync and guest links',flush=True)
    browser.close()
  except Exception:
   for label,page in [('owner',locals().get('owner')),('guest',locals().get('guest')),('staff',locals().get('staff'))]:
    if page is not None:
     try:snap(page,'failure-'+label)
     except Exception:pass
   raise
  finally:
   for proc in servers:
    proc.terminate()
    try:proc.wait(timeout=10)
    except subprocess.TimeoutExpired:proc.kill()
