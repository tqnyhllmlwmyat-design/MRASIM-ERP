"""Engineering source-only recording, no hidden central UI mutations or installer credit."""
import datetime as dt, hashlib, json, os, subprocess, time, uuid
from pathlib import Path
from playwright.sync_api import sync_playwright
S=Path(os.environ['MRASIM_SOURCE_ROOT']); F=Path(os.environ['QA_CENTER_RECORD_PRIVATE']); R=Path(os.environ['QA_CENTER_RECORD_REPORT']); R.mkdir(parents=True,exist_ok=True); (R/'screenshots').mkdir(exist_ok=True)
base='http://127.0.0.1:43185'; sha=lambda b:hashlib.sha256(b).hexdigest(); utc=lambda:dt.datetime.now(dt.timezone.utc).isoformat(); load=lambda p:json.loads(p.read_text()); write=lambda p,v:p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':')))
source=os.environ['QA_SOURCE_COMMIT']; tree=os.environ['QA_SOURCE_TREE']; git=lambda arg:subprocess.check_output(['git','-C',str(S),'rev-parse',arg],text=True).strip()
assert git('HEAD')==source and git('HEAD^{tree}')==tree
manifest={'v':1,'source_scope':'ENGINEERING_SOURCE','source_commit':source,'source_tree':tree,'pin_id':sha(f'{source}:{tree}'.encode()),'run_id':os.environ.get('GITHUB_RUN_ID','local'),'recorder_commit':os.environ.get('GITHUB_SHA','local'),'lane_id':'central-owner-source-ui','session_id':str(uuid.uuid4()),'environment':'Source PHP/Chromium, 3 independent disposable MySQL hosts; initial synthetic owner and remote branch fixtures, not installed Windows or physical LAN','started_utc':utc(),'cases':[]}
secret='input[type=password],input[name=password],input[name=current_password],input[name=confirm_password],input[name=token],.erp-copy-value,.p-demo-token'; note='ENGINEERING SOURCE ONLY — disposable synthetic test, no native/installed/physical LAN credit'
with sync_playwright() as pw:
 browser=pw.chromium.launch(); ctx=browser.new_context(viewport={'width':1440,'height':1000},record_video_dir=str(F/'raw'),record_video_size={'width':1440,'height':1000},accept_downloads=True); page=ctx.new_page(); video=page.video; t=time.monotonic(); failed=False
 page.add_init_script("""document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent="""+json.dumps(secret+'{color:transparent!important;text-shadow:none!important;-webkit-text-security:disc!important}')+""";document.head.appendChild(s);});""")
 def mark(label):
  page.evaluate("""label=>{let e=document.getElementById('qa-source-watermark');if(!e){e=document.createElement('div');e.id='qa-source-watermark';Object.assign(e.style,{position:'fixed',bottom:'0',left:'0',right:'0',background:'#1d2939',color:'#fff',font:'bold 13px sans-serif',padding:'5px',textAlign:'center',zIndex:'2147483647',pointerEvents:'none'});document.body.appendChild(e)}e.textContent=label}""",label)
 def shot(case,phase):
  fn=f'screenshots/{case}-{phase}.png'; page.screenshot(path=str(R/fn),mask=[page.locator(secret)],mask_color='#334155',animations='disabled');return {'path':fn,'sha256':sha((R/fn).read_bytes())}
 def run_case(id,title,action,method='VISIBLE_UI'):
  mark(note if method=='VISIBLE_UI' else 'ENGINEERING FIXTURE — '+title+' — not a native or visible UI test'); page.wait_for_timeout(350)
  c={'id':id,'screen_label':title,'method':method,'status':'FAIL','video_start_s':round(time.monotonic()-t,3),'before':shot(id,'before')};manifest['cases'].append(c)
  try:
   result=action(); mark(note if method=='VISIBLE_UI' else 'ENGINEERING FIXTURE — '+title+' — not native or visible UI proof');page.wait_for_timeout(400);c['status']='PASS';print('PASS',id,title,flush=True);return result
  finally:
   c['after']=shot(id,'after');c['video_end_s']=round(time.monotonic()-t,3)
 def fixture(command,i=0):
  p=subprocess.run(['php',str(Path(__file__).with_name('record-center-branch-fixture.php')),command,str(i)],cwd=S,capture_output=True,text=True,timeout=90)
  if p.returncode: raise RuntimeError('Remote engineering fixture failed: '+command)
 def go(route,selector):page.goto(base+'/#/'+route);page.locator(selector).first.wait_for(state='visible',timeout=30000)
 def button(action):return page.locator('[data-erp-do="'+action+'"]').first
 def open_action(action):button(action).click();d=page.locator('#dialog');d.wait_for(state='visible');return d
 def fill(d,name,v):d.locator(f'[name="{name}"]').fill(v)
 def select(d,name,v):d.locator(f'select[name="{name}"]').select_option(v)
 def check(d,name):d.locator(f'input[name="{name}"]').check()
 def submit(d):d.locator('button[type=submit]').click();d.wait_for(state='hidden',timeout=30000)
 def close(d):d.locator('.cancel-dialog').click();d.wait_for(state='hidden')
 def response(d,route):
  with page.expect_response(lambda r:'r='+route in r.url and r.request.method=='POST') as r:d.locator('button[type=submit]').click()
  assert r.value.status==200,route+' rejected';return r.value.json()['data']
 def download(d,selector,path,res,ext):
  with page.expect_download() as v:d.locator(selector).click()
  v.value.save_as(str(path));raw=path.read_bytes();assert v.value.suggested_filename.endswith(ext) and sha(raw)==res['sha256'] and raw==res['wire'].encode()
 def login(user,password):
  go('login?mode=staff','form[data-p-form="login"]');d=page.locator('form[data-p-form="login"]');fill(d,'email',user);fill(d,'password',password);d.locator('button[type=submit]').click();page.locator('.erp-shell').wait_for(state='visible',timeout=30000)
 def logout():page.locator('.erp-profile summary').click();button('log-out').click();page.locator('form[data-p-form="login"]').wait_for(state='visible')
 def uid():return page.url.split('#/')[1].split('?')[0].split('/')[-1]
 def sync():go('sync','[data-governance-drafts]')
 owner=os.environ['QA_RECORD_OWNER_PASSWORD']; org=load(F/'baseline.json')['org']; descriptors=[]; regs=[]; initial=[]
 try:
  page.goto(base+'/#/login?mode=staff');page.locator('form[data-p-form="login"]').wait_for()
  run_case('C01','Owner login (synthetic initial owner only)',lambda:login('recordowner',owner))
  def setup():
   go('setup','[data-erp-do="org-setup"]');d=open_action('org-setup');fill(d,'display_name','مؤسسة تسجيل الفروع');fill(d,'legal_name','مؤسسة تجريبية مستقلة');fill(d,'phone','770000000');fill(d,'email','qa@example.test');fill(d,'address','اختبار هندسي');fill(d,'hold_minutes','30');fill(d,'deposit_percent','20');submit(d)
  run_case('C02','Visible organization settings',setup)
  for i in range(2):
   tag=str(i+1); branch_name='فرع تجريبي '+tag; role_label='حجوزات فرع '+tag; report_label='تقارير فرع '+tag
   def branch():
    go('branch-edit','[data-erp-do="branch-save"]');d=open_action('branch-save');fill(d,'display_name',branch_name);fill(d,'unit_code','QA'+tag);select(d,'parent_id',org);select(d,'state','ACTIVE');submit(d);return uid()
   b=run_case('C03-'+tag,'Create independent branch via UI',branch)
   def role(label,code,permission):
    go('roles','[data-erp-do="role-save"]');d=open_action('role-save');fill(d,'label',label);fill(d,'role_code',code);select(d,'audience','STAFF');select(d,'scope_allowed','UNIT_ONLY');select(d,'unit_kind_allowed','BRANCH');select(d,'state','ACTIVE');d.locator(f'input[name=permissions][value={permission}]').check();submit(d);return uid()
   r=run_case('C04-'+tag,'Create branch booking role',lambda:role(role_label,'BOOKQA'+tag,'bookings'))
   extra=run_case('C05-'+tag,'Create separate reporting role',lambda:role(report_label,'REPORTQA'+tag,'reports'))
   def invite():
    go('account-user','[data-erp-do="invite"]');d=open_action('invite');fill(d,'display_name','موظف فرع '+tag);fill(d,'email','recordstaff'+tag);select(d,'unit_id',b);select(d,'role_id',r);select(d,'scope_mode','UNIT');submit(d);field=page.locator('.erp-copy-value').first;field.wait_for(timeout=20000);return uid(),field.input_value()
   staff,invite_url=run_case('C06-'+tag,'Invite branch staff with scoped role',invite)
   def accept():
    logout();page.goto(invite_url);d=page.locator('form[data-p-form="invite"]');d.wait_for();fill(d,'display_name','موظف فرع '+tag);fill(d,'password','Tmp!'+uuid.uuid4().hex);d.locator('button[type=submit]').click();page.locator('.erp-shell').wait_for(state='visible',timeout=30000);logout();login('recordowner',owner)
   run_case('C07-'+tag,'Accept invitation and return to owner',accept)
   def grant():
    go('grants','[data-erp-do="grant-save"]');d=open_action('grant-save');select(d,'user_id',staff);select(d,'role_id',extra);select(d,'unit_id',b);select(d,'scope_mode','UNIT');submit(d);go('account-user/'+staff,'[data-erp-do="grant-revoke"]');row=page.locator('tr').filter(has_text=role_label);return row.locator('[data-erp-do="grant-revoke"]').get_attribute('data-id')
   g=run_case('C08-'+tag,'Create standalone scoped staff grant',grant)
   assert all(len(x)==32 for x in [b,r,staff,g]);write(F/f'descriptor-{i}.json',{'org':org,'branch':b,'staff':staff,'roles':[r],'grants':[g]});descriptors.append((b,r,staff,g))
   run_case('F01-'+tag,'Generate disposable remote node identity',lambda:fixture('identity',i),'ENGINEERING_FIXTURE');reg=load(F/f'node-{i}.registration.json');regs.append(reg)
   def pair():
    sync();d=open_action('gov-branch-node');select(d,'unit_id',b) if d.locator('select[name=unit_id]').count() else d.locator('#branch-pair-unit').select_option(b);fill(d,'node_json',json.dumps(reg,separators=(',',':')));submit(d);page.locator('[data-branch-sync-status]').get_by_text(reg['node'],exact=True).wait_for()
   run_case('C09-'+tag,'Pair signed branch public node',pair)
   def seed():
    d=open_action('gov-branch-seed');select(d,'seed_node',reg['node']);check(d,'confirm_fresh_only');a=response(d,'branch-seed-export');d.locator('#branch-seed-digest').wait_for();download(d,'[data-seed-download]',F/f'seed-{i}.mrasimseed',a,'.mrasimseed');write(F/f'seed-{i}.public.json',{'root_public_key':a['root_public_key'],'sha256':a['sha256']})
   run_case('C10-'+tag,'Download signed fresh seed',seed);close(page.locator('#dialog'))
   run_case('F02-'+tag,'Import seed in independent disposable MySQL',lambda:fixture('seed-import',i),'ENGINEERING_FIXTURE')
   run_case('F03-'+tag,'Generate local credential challenge',lambda:fixture('credential-request',i),'ENGINEERING_FIXTURE')
  def topology():
   d=open_action('gov-central-topology');fill(d,'endpoint','https://center.example.test:43790/branch-sync.php');check(d,'confirm_pending_only');a=response(d,'branch-topology-prepare');d.locator('#topology-candidate-digest').wait_for()
   for i,r in enumerate(regs):
    with page.expect_download() as dl:d.locator('[data-topology-download="'+r['node']+'"]').click()
    path=F/f'topology-{i}.mrasimtopology';dl.value.save_as(str(path));assert sha(path.read_bytes())==d.locator('#topology-file-'+r['node']).input_value()
   return a['candidate_sha256']
  candidate=run_case('C11','Prepare pending topology and download two public files',topology);close(page.locator('#dialog'))
  for i,reg in enumerate(regs):
   tag=str(i+1)
   def credential():
    d=open_action('gov-branch-credential');select(d,'credential_node',reg['node']);d.locator('input[name=credential_file]').set_input_files(str(F/f'credential-{i}.mrasimchallenge'));d.locator('[data-credential-preview]').get_by_text(reg['node'],exact=True).wait_for();check(d,'confirm_local_credential');a=response(d,'branch-credential-authorize');d.locator('#branch-credential-digest').wait_for();download(d,'[data-credential-download]',F/f'credential-{i}.mrasimcred',a,'.mrasimcred')
   run_case('C12-'+tag,'Authorize local credential; download signed proof',credential);close(page.locator('#dialog'))
   run_case('F04-'+tag,'Stage local credential without activation',lambda:fixture('credential-stage',i),'ENGINEERING_FIXTURE');run_case('F05-'+tag,'Generate signed physical binding request',lambda:fixture('binding-request',i),'ENGINEERING_FIXTURE')
   def binding():
    d=open_action('gov-branch-binding');d.locator('input[name=binding_request]').set_input_files(str(F/f'binding-request-{i}.mrasimbindrequest'));d.locator('[data-binding-preview]').get_by_text(reg['node'],exact=True).wait_for();check(d,'confirm_binding');a=response(d,'branch-binding-issue');d.locator('#binding-output-digest').wait_for();download(d,'[data-binding-download]',F/f'binding-{i}.mrasimbinding',a,'.mrasimbinding')
   run_case('C13-'+tag,'Issue physical binding file',binding);close(page.locator('#dialog'));run_case('F06-'+tag,'Stage real independent physical store binding',lambda:fixture('binding-proof',i),'ENGINEERING_FIXTURE')
  def fence():
   d=open_action('gov-center-fence');fill(d,'candidate_sha256',candidate);d.locator('input[name=binding_proofs]').set_input_files(str(F/'binding-proof-0.mrasimbindproof'));d.locator('[data-fence-preview]').get_by_text(regs[0]['node'],exact=True).wait_for();assert d.locator('button[type=submit]').is_disabled();d.locator('input[name=binding_proofs]').set_input_files([str(F/f'binding-proof-{i}.mrasimbindproof') for i in range(2)]);d.locator('[data-fence-preview]').get_by_text(regs[1]['node'],exact=True).wait_for();assert not d.locator('input[name=confirm_center_fence]').is_checked();check(d,'confirm_center_fence');a=response(d,'branch-center-activate');d.locator('[data-center-fence-result]').wait_for();assert a['state']=='CENTRAL_FENCED' and not a['remote_branches_activated'] and a['branch_count']==2
  run_case('C14','Reject incomplete proof set; explicitly fence center',fence);page.locator('[data-center-grant-next]').click()
  for i,reg in enumerate(regs):
   tag=str(i+1)
   def grantfile():
    d=page.locator('#dialog');d.locator('select[name=grant_node]').wait_for();select(d,'grant_node',reg['node']);check(d,'confirm_grant');a=response(d,'branch-grant-issue');d.locator('#grant-output-digest').wait_for();download(d,'[data-grant-download]',F/f'grant-{i}.mrasimgrant',a,'.mrasimgrant');write(F/f'grant-{i}.public.json',{'centralPublicKey':a['centralPublicKey'],'centralFingerprint':a['centralFingerprint']})
   run_case('C15-'+tag,'Download explicit branch grant',grantfile)
   if i==0:page.locator('[data-grant-next]').click()
   else:close(page.locator('#dialog'))
   run_case('F07-'+tag,'Stage grant and sign acceptance, no local activation',lambda:fixture('accept',i),'ENGINEERING_FIXTURE')
  for i,reg in enumerate(regs):
   tag=str(i+1)
   def lease():
    d=open_action('gov-branch-lease');d.locator('input[name=acceptance_receipt]').set_input_files(str(F/f'accept-{i}.mrasimaccept'));d.locator('[data-lease-preview]').get_by_text(reg['node'],exact=True).wait_for();check(d,'confirm_lease');a=response(d,'branch-lease-issue');d.locator('#lease-output-digest').wait_for();download(d,'[data-lease-download]',F/f'lease-{i}.mrasimlease',a,'.mrasimlease');assert a['state']=='LEASE_ISSUED' and not a['remote_activated'];return a
   a=run_case('C16-'+tag,'Issue signed offline lease (no remote activation)',lease);close(page.locator('#dialog'));page.wait_for_timeout(1200)
   def renew():
    d=open_action('gov-branch-lease-renew');d.locator('input[name=renewal_receipt]').set_input_files(str(F/f'accept-{i}.mrasimaccept'));d.locator('input[name=previous_lease_file]').set_input_files(str(F/f'lease-{i}.mrasimlease'));d.locator('[data-renewal-preview]').get_by_text(reg['node'],exact=True).wait_for();assert d.locator('input[name=previous_lease_sha256]').input_value()==a['sha256'];check(d,'confirm_renewal');r=response(d,'branch-lease-renew');d.locator('#renew-output-digest').wait_for();assert r['sequence']==2 and r['previous_lease_sha256']==a['sha256'] and not r['remote_activated'];download(d,'[data-renew-download]',F/f'renew-{i}.mrasimlease',r,'.mrasimlease')
   run_case('C17-'+tag,'Renew only the exact preceding lease',renew);close(page.locator('#dialog'));run_case('F08-'+tag,'Verify both signatures and branch remains restricted',lambda:fixture('verify-lease',i),'ENGINEERING_FIXTURE')
  def deny():
   go('resource-edit?kind=HALL','[data-erp-do="catalog-save"]');d=open_action('catalog-save');fill(d,'name','QA center denied hall');select(d,'item_kind','HALL');select(d,'unit_id',descriptors[0][0]);fill(d,'item_code','QA-DENIED-CENTER');fill(d,'capacity','50') if d.locator('[name=capacity]').count() else None;
   with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as denied:d.locator('button[type=submit]').click()
   assert denied.value.status==403,'Expected authority refusal HTTP status'
   err=d.locator('.form-error');err.wait_for(state='visible');assert 'مرجعية كتابة' in err.inner_text();err.scroll_into_view_if_needed();page.wait_for_timeout(1000)
  run_case('C18','Central UI refuses branch-owned catalog write',deny);close(page.locator('#dialog'));run_case('F09','Read-only independent corroboration of center guard and no denied row',lambda:fixture('verify-center'),'ENGINEERING_FIXTURE')
 except Exception as e:
  failed=True;manifest['failure_type']=type(e).__name__;print('FAIL',manifest['cases'][-1]['id'] if manifest['cases'] else 'startup',type(e).__name__,flush=True)
 finally:
  ctx.close();video.save_as(str(R/'video.webm'));browser.close();raw=R/'video.webm';duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nk=1:nw=1',str(raw)],text=True).strip());assert duration>0;manifest['video']={'path':'video.webm','bytes':raw.stat().st_size,'sha256':sha(raw.read_bytes()),'duration_seconds':duration,'continuous':True};manifest['ended_utc']=utc();manifest['status']='FAIL' if failed else 'PASS';manifest['case_counts']={method:sum(c['method']==method and c['status']=='PASS' for c in manifest['cases']) for method in ['VISIBLE_UI','ENGINEERING_FIXTURE']};write(R/'manifest.json',manifest)
 if failed:raise SystemExit(1)
