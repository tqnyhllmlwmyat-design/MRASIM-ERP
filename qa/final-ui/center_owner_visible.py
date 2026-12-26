"""Final installed center-only browser adapter.

The caller owns verified installer launch, native wizard, one continuous desktop
capture and physical/virtual lab provenance. This module neither installs from
source nor generates branch keys, seeds, receipts or business data outside UI.
It accepts signed public/recipient-sealed handoff files from two branch actors.
External disposable fixtures can exercise the installed center, but are never
a valid FINAL_INSTALLER_UI branch-activation evidence session.
"""
from __future__ import annotations
import hashlib
import datetime as dt
import ipaddress
import json
import re
import secrets
import time
from pathlib import Path
from urllib.parse import urlsplit
from final_ui_contract import SCOPE, validate_pin, pin_id

CENTER_CASES = (
    'branch:center-two-branches','branch:center-staff',
    'branch:gov-branch-node-a','branch:gov-branch-node-b','branch:gov-branch-seed',
    'branch:gov-central-topology','branch:gov-branch-credential',
    'branch:gov-branch-binding','branch:gov-center-fence','branch:gov-branch-grant',
    'branch:gov-branch-lease','branch:center-branch-write-denied',
)
# Issuance only; sync:renewal-ui requires actual native import + persisted delivery
# in the branch lane and cannot be claimed merely by a downloaded successor.
PARTIAL_RENEWAL_LABEL='center:successor-lease-issued-only'
FIXTURE_SCOPE='INSTALLED_CENTER_PARTIAL_EXTERNAL_FIXTURES'
NATIVE_INPUT_SCOPE='INSTALLED_CENTER_NATIVE_HANDOFF_PARTIAL'
MASK='input[type=password],input[name=password],input[name=confirm],input[name=token],.erp-copy-value,.p-demo-token'
HEX32=re.compile(r'^[0-9a-f]{32}$')
SHA256=re.compile(r'^[0-9a-f]{64}$')
def digest(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()
def load(path): return json.loads(Path(path).read_text(encoding='utf-8-sig'))
def verified_identity(pin_path,plan_path,source_identity_path,verified_exe):
    """Read-only recheck of the official contract output; no reconstructed pin."""
    pin=load(pin_path);candidate=validate_pin(pin,plan_path)
    expected={'v':1,'pin_id':pin_id(pin),'candidate':candidate,'recorder_commit':pin['recorder_commit'],'verified':True,'scope':SCOPE}
    if load(source_identity_path)!=expected:raise ValueError('Exact official verified installer identity required')
    exe=Path(verified_exe)
    if exe.is_symlink() or exe.stat().st_size!=candidate['exe_bytes'] or digest(exe)!=candidate['exe_sha256']:
        raise ValueError('Verified installer bytes changed')
    return expected

class Handoff:
    """Private file exchange only; never include any handoff files in review ZIP."""
    def __init__(self, path, evidence_root, input_scope, timeout_s=1200):
        self.root=Path(path).resolve();evidence=Path(evidence_root).resolve()
        if self.root==evidence or self.root.is_relative_to(evidence) or evidence.is_relative_to(self.root):
            raise ValueError('Branch file exchange must be outside the review evidence root')
        if input_scope not in {FIXTURE_SCOPE,NATIVE_INPUT_SCOPE}:raise ValueError('Explicit input provenance required')
        self.scope=input_scope;self.timeout=timeout_s;self.cancelled=lambda:False;self.root.mkdir(parents=True,exist_ok=True)
    def path(self,name):
        if Path(name).name!=name or not re.fullmatch(r'[A-Za-z0-9_.-]+',name):raise ValueError('Invalid file handoff name')
        p=self.root/name
        if p.is_symlink() or (hasattr(p,'is_junction') and p.is_junction()):raise ValueError('Redirected handoff')
        return p
    def wait(self,name,limit=8*1024*1024):
        p=self.path(name);stop=time.monotonic()+self.timeout
        # Branch actor uses atomic rename only after transfer is complete.
        while time.monotonic()<stop:
            if self.cancelled():raise TimeoutError('External signed fixture actor failed')
            if p.is_symlink() or (hasattr(p,'is_junction') and p.is_junction()):raise ValueError('Redirected handoff')
            if p.is_file():
                if not 0<p.stat().st_size<=limit:raise ValueError('Unexpected handoff size')
                return p
            time.sleep(.3)
        raise TimeoutError('Required external signed handoff file not supplied: '+name)
    def write_public(self,name,value):
        p=self.path(name)
        if p.exists():raise ValueError('Refuse to overwrite prior handoff')
        tmp=self.path(name+'.partial')
        tmp.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
        tmp.rename(p)

class CenterOwner:
    """Actual installed center UI actions. No API/SQL/bridge or source fallback."""
    def __init__(self,page,handoff,owner_user,owner_password,pin_path,plan_path,source_identity_path,verified_exe,endpoint):
        self.identity=verified_identity(pin_path,plan_path,source_identity_path,verified_exe)
        self.p=page;self.x=handoff;self.owner=owner_user;self.password=owner_password
        url=urlsplit(page.url)
        allowed=url.hostname in ('127.0.0.1','localhost','mrasim.local')
        if not allowed and url.hostname:
            try:allowed=any(ipaddress.ip_address(url.hostname) in ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'))
            except ValueError:allowed=False
        if not ((url.scheme=='https' and allowed) or (url.scheme=='http' and url.hostname=='127.0.0.1' and url.port==43789)):
            raise ValueError('Actual installed local HTTPS or exact private loopback UI required')
        if not re.fullmatch(r'https://[^/?#@]+/branch-sync\.php',endpoint):raise ValueError('Exact supported central HTTPS endpoint required')
        self.base=page.url.split('#')[0];self.endpoint=endpoint;self.branches=[];self.regs=[];self.staff=[];self.initial=[];self.candidate=None;self.org=None;self.actions=[]
        # Only visual redaction. All inputs remain interactive, no hidden writes.
        if self.x.scope==FIXTURE_SCOPE:
            # QA overlay only: label the externally generated fixture inputs;
            # no product state or business action is altered.
            self.p.evaluate("()=>{let x=document.createElement('div');x.textContent='INSTALLED CENTER UI — EXTERNAL ENGINEERING FIXTURES, NOT NATIVE OR LAN PROOF';Object.assign(x.style,{position:'fixed',bottom:'0',left:'0',right:'0',background:'#1d2939',color:'white',padding:'4px',font:'bold 12px sans-serif',textAlign:'center',pointerEvents:'none',zIndex:'2147483647'});document.body.appendChild(x)}")
        self.p.add_style_tag(content=MASK+'{color:transparent!important;text-shadow:none!important;-webkit-text-security:disc!important}')
        self.p.add_init_script("document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent="+json.dumps(MASK+'{color:transparent!important;text-shadow:none!important;-webkit-text-security:disc!important}')+";document.head.appendChild(s);});")
    def note(self,method,control):self.actions.append({'method':method,'visible_control':control})
    def go(self,route,selector):
        self.note('visible_navigation',route)
        self.p.goto(self.base+'#/'+route);self.p.locator(selector).first.wait_for(state='visible',timeout=30000)
    def action(self,key):return self.p.locator('[data-erp-do="'+key+'"]').first
    def dialog(self,key):
        self.note('playwright_click',key);self.action(key).click();d=self.p.locator('#dialog');d.wait_for(state='visible');return d
    def fill(self,d,name,v):self.note('playwright_fill',name);d.locator(f'[name="{name}"]').fill(v)
    def select(self,d,name,v):self.note('playwright_select',name);d.locator(f'select[name="{name}"]').select_option(v)
    def check(self,d,name):self.note('playwright_click',name);d.locator(f'input[name="{name}"]').check()
    def submit(self,d):self.note('playwright_click','visible dialog submit');d.locator('button[type=submit]').click();d.wait_for(state='hidden',timeout=30000)
    def close(self,d):self.note('playwright_click','visible dialog close');d.locator('.cancel-dialog').click();d.wait_for(state='hidden')
    def route_id(self):
        result=self.p.url.split('#/')[1].split('?')[0].split('/')[-1]
        if not HEX32.fullmatch(result):raise ValueError('Visible route does not identify expected record')
        return result
    def response(self,d,route):
        # Observe response produced by visible submit; never initiate HTTP request.
        self.note('playwright_click',route+' visible submit')
        with self.p.expect_response(lambda r:'r='+route in r.url and r.request.method=='POST') as pending:d.locator('button[type=submit]').click()
        if pending.value.status!=200:raise RuntimeError('Visible operation rejected: '+route)
        return pending.value.json()['data']
    def download(self,d,selector,name,ext,expected=None):
        target=self.x.path(name)
        if target.exists():raise ValueError('Refuse stale download')
        self.note('playwright_click',selector+' visible download')
        with self.p.expect_download(timeout=30000) as pending:d.locator(selector).click()
        item=pending.value
        if not item.suggested_filename.endswith(ext):raise ValueError('Wrong visible file download type')
        # Private staging not a review artifact. Atomic publication after digest.
        tmp=self.x.path(name+'.partial');item.save_as(str(tmp));sha=digest(tmp)
        if expected is not None and not secrets.compare_digest(sha,expected):tmp.unlink();raise ValueError('Downloaded file differs from visible SHA')
        tmp.rename(target);return sha
    def pick(self,d,selector,paths):self.note('playwright_file_input',selector);d.locator(selector).set_input_files(paths)
    def sync(self):self.go('sync','[data-governance-drafts]')
    def login(self,user,password):
        self.go('login?mode=staff','form[data-p-form="login"]')
        d=self.p.locator('form[data-p-form="login"]');self.fill(d,'email',user);self.fill(d,'password',password);d.locator('button[type=submit]').click();self.p.locator('.erp-shell').wait_for(state='visible',timeout=30000)
    def logout(self):
        self.note('playwright_click','profile menu and logout');self.p.locator('.erp-profile summary').click();self.action('log-out').click();self.p.locator('form[data-p-form="login"]').wait_for(state='visible')
    def two_branches(self):
        # Native fresh first-run wizard creates the first direct branch. Reuse it
        # rather than create a third branch or alter the actual installed store.
        self.go('branches-tree','.erp-tree-row')
        rows=self.p.locator('.erp-tree-row')
        if rows.count()!=1:raise ValueError('Expected exactly one fresh wizard branch')
        link=rows.first.locator('a[href*="branch-edit/"]').get_attribute('href')
        first=link.split('/')[-1]
        if not HEX32.fullmatch(first):raise ValueError('First branch route identity unavailable')
        self.go('branch-edit','[data-erp-do="branch-save"]')
        d=self.dialog('branch-save');self.org=d.locator('select[name=parent_id]').input_value()
        if not HEX32.fullmatch(self.org) or self.org==first:raise ValueError('Actual root parent selection unavailable')
        self.fill(d,'display_name','فرع الاختبار المستقل B');self.fill(d,'unit_code','QAB');self.select(d,'parent_id',self.org);self.select(d,'state','ACTIVE');self.submit(d)
        second=self.route_id()
        self.go('branches-tree','.erp-tree-row');assert self.p.locator('.erp-tree-row').count()==2
        self.branches=[first,second]
        self.x.write_public('center-branches.json',{'org':self.org,'branches':self.branches,'pin_id':self.identity['pin_id']})
        return 'Actual first wizard branch reused and second direct branch created visibly; exactly two branch rows.'
    def role(self,label,code,permission):
        self.go('roles','[data-erp-do="role-save"]');d=self.dialog('role-save');self.fill(d,'label',label);self.fill(d,'role_code',code);self.select(d,'audience','STAFF');self.select(d,'scope_allowed','UNIT_ONLY');self.select(d,'unit_kind_allowed','BRANCH');self.select(d,'state','ACTIVE');d.locator(f'input[name=permissions][value={permission}]').check();self.submit(d);return self.route_id()
    def staff_grants(self):
        for i,b in enumerate(self.branches):
            tag='AB'[i];label='حجوزات فرع '+tag
            role=self.role(label,'QABOOK'+tag,'bookings');extra=self.role('تقارير فرع '+tag,'QAREPORT'+tag,'reports')
            self.go('account-user','[data-erp-do="invite"]');d=self.dialog('invite');self.fill(d,'display_name','موظف فرع '+tag);self.fill(d,'email','qa-staff-'+tag.lower());self.select(d,'unit_id',b);self.select(d,'role_id',role);self.select(d,'scope_mode','UNIT');self.submit(d)
            staff=self.route_id();target=self.p.locator('.erp-copy-value').first;target.wait_for(state='visible');invite=target.input_value()
            # Password and token remain locally masked. No raw token/secret log.
            if urlsplit(invite).netloc!=urlsplit(self.base).netloc:raise ValueError('Invitation is not same installed center')
            self.logout();self.note('visible_navigation','same-center invitation URL (redacted)');self.p.goto(invite);d=self.p.locator('form[data-p-form="invite"]');d.wait_for();self.fill(d,'display_name','موظف فرع '+tag);self.fill(d,'password','QA-local!'+secrets.token_hex(14));d.locator('button[type=submit]').click();self.p.locator('.erp-shell').wait_for(state='visible',timeout=30000);self.logout();self.login(self.owner,self.password)
            self.go('grants','[data-erp-do="grant-save"]');d=self.dialog('grant-save');self.select(d,'user_id',staff);self.select(d,'role_id',extra);self.select(d,'unit_id',b);self.select(d,'scope_mode','UNIT');self.submit(d)
            self.go('account-user/'+staff,'[data-erp-do="grant-revoke"]')
            grant=self.p.locator('tr').filter(has_text=label).locator('[data-erp-do="grant-revoke"]').get_attribute('data-id')
            assert HEX32.fullmatch(grant)
            self.staff.append({'org':self.org,'branch':b,'staff':staff,'roles':[role],'grants':[grant]})
            self.x.write_public('descriptor-'+str(i)+'.json',self.staff[-1])
        return 'Two branch-only STAFF role and permission sets, accepted invitation and standalone scoped grant in each branch.'
    def pair(self,i):
        reg=load(self.x.wait(f'node-{i}.registration.json',49152))
        if set(reg)!={'org','branch','node','public_key','proof'} or reg['org']!=self.org or reg['branch']!=self.branches[i] or not HEX32.fullmatch(reg['node']):raise ValueError('Public signed registration scope mismatch')
        self.sync();d=self.dialog('gov-branch-node');d.locator('#branch-pair-unit').select_option(reg['branch']);self.fill(d,'node_json',json.dumps(reg,separators=(',',':')));self.submit(d);self.p.locator('[data-branch-sync-status]').get_by_text(reg['node'],exact=True).wait_for()
        self.regs.append(reg);return 'Actual installed center confirms signed public node registration for branch '+'AB'[i]+'.'
    def seed(self):
        for i,reg in enumerate(self.regs):
            d=self.dialog('gov-branch-seed');self.select(d,'seed_node',reg['node']);self.check(d,'confirm_fresh_only');r=self.response(d,'branch-seed-export')
            field=d.locator('#branch-seed-digest');field.wait_for();sha=field.input_value();assert sha==r['sha256'] and SHA256.fullmatch(sha)
            self.download(d,'[data-seed-download]',f'seed-{i}.mrasimseed','.mrasimseed',sha)
            assert d.locator('#branch-seed-root-key').input_value()==r['root_public_key'] and d.locator('#branch-seed-fingerprint').input_value()==r['root_key_sha256']
            self.x.write_public(f'seed-{i}.public.json',{'root_public_key':r['root_public_key'],'root_key_sha256':r['root_key_sha256'],'sha256':sha});
            if i==0:self.close(d)
        return 'Two exact recipient-sealed signed seed downloads verified against visible digest; fresh-only confirmations.'
    def topology(self):
        self.close(self.p.locator('#dialog'))
        d=self.dialog('gov-central-topology');self.fill(d,'endpoint',self.endpoint);self.check(d,'confirm_pending_only');r=self.response(d,'branch-topology-prepare')
        field=d.locator('#topology-candidate-digest');field.wait_for();self.candidate=field.input_value();assert self.candidate==r['candidate_sha256'] and SHA256.fullmatch(self.candidate)
        for i,reg in enumerate(self.regs):
            sha=d.locator('#topology-file-'+reg['node']).input_value();assert SHA256.fullmatch(sha)
            self.download(d,'[data-topology-download="'+reg['node']+'"]',f'topology-{i}.mrasimtopology','.mrasimtopology',sha)
        return 'Pending topology only; two exact public topology files downloaded, no authority activation.'
    def credentials(self):
        self.close(self.p.locator('#dialog'))
        for i,reg in enumerate(self.regs):
            d=self.dialog('gov-branch-credential');self.select(d,'credential_node',reg['node']);self.pick(d,'input[name=credential_file]',str(self.x.wait(f'credential-{i}.mrasimchallenge')))
            d.locator('[data-credential-preview]').get_by_text(reg['node'],exact=True).wait_for();self.check(d,'confirm_local_credential');r=self.response(d,'branch-credential-authorize')
            field=d.locator('#branch-credential-digest');field.wait_for();assert field.input_value()==r['sha256'];self.download(d,'[data-credential-download]',f'credential-{i}.mrasimcred','.mrasimcred',r['sha256']);
            if i==0:self.close(d)
        return 'Center authorized both externally signed local credential requests, exact signed files downloaded, no local password transferred.'
    def bindings(self):
        self.close(self.p.locator('#dialog'))
        for i,reg in enumerate(self.regs):
            d=self.dialog('gov-branch-binding');self.pick(d,'input[name=binding_request]',str(self.x.wait(f'binding-request-{i}.mrasimbindrequest')))
            d.locator('[data-binding-preview]').get_by_text(reg['node'],exact=True).wait_for();self.check(d,'confirm_binding');r=self.response(d,'branch-binding-issue')
            field=d.locator('#binding-output-digest');field.wait_for();assert field.input_value()==r['sha256'];self.download(d,'[data-binding-download]',f'binding-{i}.mrasimbinding','.mrasimbinding',r['sha256']);
            if i==0:self.close(d)
        return 'Two signed physical binding packages issued through visible center UI; local proof comes from external branch actors.'
    def fence(self):
        self.close(self.p.locator('#dialog'))
        d=self.dialog('gov-center-fence');self.fill(d,'candidate_sha256',self.candidate);paths=[str(self.x.wait(f'binding-proof-{i}.mrasimbindproof')) for i in range(2)]
        self.pick(d,'input[name=binding_proofs]',paths[0]);d.locator('[data-fence-preview]').get_by_text(self.regs[0]['node'],exact=True).wait_for();assert d.locator('button[type=submit]').is_disabled()
        self.pick(d,'input[name=binding_proofs]',paths);d.locator('[data-fence-preview]').get_by_text(self.regs[1]['node'],exact=True).wait_for();assert not d.locator('input[name=confirm_center_fence]').is_checked()
        self.check(d,'confirm_center_fence');r=self.response(d,'branch-center-activate');d.locator('[data-center-fence-result]').wait_for();assert r['state']=='CENTRAL_FENCED' and r['branch_count']==2 and not r['remote_branches_activated']
        return 'Incomplete proof refused; exact all-branch evidence explicitly confirmed; center fenced, remote branches still inactive.'
    def grants(self):
        self.p.locator('[data-center-grant-next]').click()
        for i,reg in enumerate(self.regs):
            d=self.p.locator('#dialog');d.locator('select[name=grant_node]').wait_for();self.select(d,'grant_node',reg['node']);self.check(d,'confirm_grant');r=self.response(d,'branch-grant-issue')
            field=d.locator('#grant-output-digest');field.wait_for();assert field.input_value()==r['sha256'];self.download(d,'[data-grant-download]',f'grant-{i}.mrasimgrant','.mrasimgrant',r['sha256'])
            assert d.locator('#grant-center-key').input_value()==r['centralPublicKey'] and d.locator('#grant-center-fingerprint').input_value()==r['centralFingerprint']
            self.x.write_public(f'grant-{i}.public.json',{'centralPublicKey':r['centralPublicKey'],'centralFingerprint':r['centralFingerprint'],'sha256':r['sha256']})
            if i==0:d.locator('[data-grant-next]').click()
        return 'Both explicitly authorized staged grants downloaded with visible public fingerprints; remote activation not claimed.'
    def leases(self):
        self.close(self.p.locator('#dialog'))
        for i,reg in enumerate(self.regs):
            d=self.dialog('gov-branch-lease');self.pick(d,'input[name=acceptance_receipt]',str(self.x.wait(f'accept-{i}.mrasimaccept')))
            d.locator('[data-lease-preview]').get_by_text(reg['node'],exact=True).wait_for();self.check(d,'confirm_lease');r=self.response(d,'branch-lease-issue')
            field=d.locator('#lease-output-digest');field.wait_for();assert field.input_value()==r['sha256'] and r['state']=='LEASE_ISSUED' and not r['remote_activated'];self.download(d,'[data-lease-download]',f'lease-{i}.mrasimlease','.mrasimlease',r['sha256'])
            self.initial.append({'sha256':r['sha256'],'expires_at':r['expires_at']});self.x.write_public(f'lease-{i}.public.json',self.initial[-1]);
            if i==0:self.close(d)
        return 'Two bounded signed offline leases issued from external signed acceptance; local activation and login separate.'
    def deny_branch_write(self):
        self.close(self.p.locator('#dialog'))
        self.go('resource-edit?kind=HALL','[data-erp-do="catalog-save"]');d=self.dialog('catalog-save');self.fill(d,'name','QA center denied hall');self.select(d,'item_kind','HALL');self.select(d,'unit_id',self.branches[0]);self.fill(d,'item_code','QA-DENIED-CENTER');self.fill(d,'capacity','50')
        with self.p.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST') as denied:d.locator('button[type=submit]').click()
        assert denied.value.status==403
        err=d.locator('.form-error');err.wait_for(state='visible');assert 'مرجعية كتابة' in err.inner_text();assert err.bounding_box()['y']+err.bounding_box()['height']<=d.locator('.dialog-footer').bounding_box()['y']+1
        return 'Visible authority refusal 403 with full Arabic error above sticky footer; entered data preserved.'
    def renew(self):
        self.close(self.p.locator('#dialog'));self.sync()
        for i,reg in enumerate(self.regs):
            d=self.dialog('gov-branch-lease-renew');self.pick(d,'input[name=renewal_receipt]',str(self.x.wait(f'accept-{i}.mrasimaccept')));self.pick(d,'input[name=previous_lease_file]',str(self.x.wait(f'lease-{i}.mrasimlease')))
            d.locator('[data-renewal-preview]').get_by_text(reg['node'],exact=True).wait_for();assert d.locator('input[name=previous_lease_sha256]').input_value()==self.initial[i]['sha256']
            self.check(d,'confirm_renewal');r=self.response(d,'branch-lease-renew');d.locator('#renew-output-digest').wait_for();assert r['sequence']==2 and r['previous_lease_sha256']==self.initial[i]['sha256'] and not r['remote_activated'];self.download(d,'[data-renew-download]',f'renew-{i}.mrasimlease','.mrasimlease',r['sha256'])
            self.x.write_public(f'renew-{i}.public.json',{'sha256':r['sha256'],'expires_at':r['expires_at'],'sequence':2});
            if i==0:self.close(d)
        return 'Successor issuance only; no branch import, expiry, delivery or renewal acceptance claimed.'
    def run(self,record_case):
        """Recorder callback owns real continuous desktop timestamps/screens.
        The caller must capture the native install/first-run independently in the
        SAME desktop session; this list never supplies branch:center-fresh or
        any remote branch case IDs. Fixture-mode output must remain a partial
        review, not a candidate gate manifest.
        """
        steps=(self.two_branches,self.staff_grants,lambda:self.pair(0),lambda:self.pair(1),self.seed,self.topology,self.credentials,self.bindings,self.fence,self.grants,self.leases,self.deny_branch_write)
        for case,fn in zip(CENTER_CASES,steps,strict=True):
            self.actions.clear();record_case(case,fn,self.x.scope,self.actions)

class CenterPartialRecorder:
    """Screenshots and intervals for the existing uninterrupted desktop capture.

    This is deliberately a partial manifest, *not* an accepted gate session.
    The actual three-host coordinator combines verified per-host identities,
    native stages and full desktop recording before creating a gate session.
    A fixture-provenance section cannot be promoted to native case credit.
    """
    def __init__(self,page,evidence_root,elapsed_seconds,identity,scope):
        if scope not in {FIXTURE_SCOPE,NATIVE_INPUT_SCOPE}:raise ValueError('Explicit input provenance required')
        self.page=page;self.root=Path(evidence_root);self.clock=elapsed_seconds;self.identity=identity;self.scope=scope
        self.root.mkdir(parents=True,exist_ok=True);(self.root/'screenshots').mkdir(exist_ok=True)
        self.records=[]
    def screenshot(self,case,phase):
        name=case.replace(':','-')+'-'+phase+'.png';p=self.root/'screenshots'/name
        if p.exists():raise ValueError('Evidence screenshot already exists')
        self.page.screenshot(path=str(p),mask=[self.page.locator(MASK)],mask_color='#334155')
        return {'path':'screenshots/'+name,'sha256':digest(p),'bytes':p.stat().st_size}
    def record(self,case,fn,scope,actions):
        if case not in CENTER_CASES+(PARTIAL_RENEWAL_LABEL,) or scope!=self.scope or any(r['case_id']==case for r in self.records):raise ValueError('Unexpected center case')
        self.page.wait_for_timeout(250)
        item={'case_id':case,'status':'FAIL','mutation_origin':'visible_ui','video_start_seconds':float(self.clock()),'before':self.screenshot(case,'before')}
        self.records.append(item)
        try:
            result=fn();self.page.wait_for_timeout(600);item['visible_result']=result;item['status']='PASS'
        except TimeoutError:
            item['status']='BLOCKED';item['reason']='Required external signed input or visible UI timed out.';raise
        except Exception:
            item['reason']='Actual center visible flow did not reach expected result.';raise
        finally:
            item['actions']=list(actions);item['after']=self.screenshot(case,'after');item['video_end_seconds']=float(self.clock())
            if item['status']=='PASS' and (item['before']['sha256']==item['after']['sha256'] or item['video_start_seconds']>=item['video_end_seconds']):
                item['status']='FAIL';item['reason']='Distinct visible screenshot/positive video interval missing.'
            self.persist()
    def persist(self):
        # No credentials, raw signed handoff files, private keys, source DB or
        # invented three-host association in partial review artifact.
        value={'v':1,'source_scope':self.scope,'verified_installer_identity':self.identity,
            'lane_id':'center-owner-partial','native_or_physical_lan_credit':False,'cases':self.records,
            'updated_utc':dt.datetime.now(dt.timezone.utc).isoformat()}
        p=self.root/'center-owner-partial.json';tmp=self.root/'center-owner-partial.json.tmp'
        tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(p)

