"""Exact installed MRASIM local branch UI supplement, not three-host acceptance.
Visible DOM/picker interactions only. Synthetic external owner creates signed
input files in a separate protected runner-temp directory; local transitions
occur exclusively through the installed native wizard. No local private key,
DB, API mutation, bridge call or hidden app state is used for local transitions.
"""
from pathlib import Path
from urllib.parse import urlsplit
from contextlib import contextmanager
from datetime import datetime, timezone
import argparse, ctypes, hashlib, importlib.util, json, os, secrets, subprocess, sys, time, urllib.request, uuid
from PIL import ImageGrab
from playwright.sync_api import sync_playwright, Error as PlaywrightError

ROOT=Path(__file__).resolve().parents[2]
SCOPE='FINAL_INSTALLER_LOCAL_BRANCH_UI_SUPPLEMENT'

def utc(): return datetime.now(timezone.utc)
def dump(path,value): path.write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf-8')
def sha(path):
    with path.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def proof(path,evidence): return {'path':path.relative_to(evidence).as_posix(),'sha256':sha(path),'bytes':path.stat().st_size}
def write_bytes(path,value):
    with path.open('xb') as f:f.write(value.encode('utf-8') if isinstance(value,str) else value)
def read_json(path):return json.loads(path.read_text(encoding='utf-8-sig'))
def screenshot_name(name):
    # A colon denotes an alternate data stream on NTFS, not a normal file.
    # Case IDs intentionally retain colons; artifact paths must not.
    safe=name.replace(':','-')
    if not safe or not __import__('re').fullmatch(r'[A-Za-z0-9_-]+',safe):
        raise ValueError('Unsafe screenshot filename')
    return safe+'.png'
def foreground_maximize(r,mode):
    # Identify actual installed process and visible native top-level window,
    # not a same-title management window or background WebView target.
    query="[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); @(Get-CimInstance Win32_Process -Filter \"Name='MRASIM.Desktop.exe'\" | Select-Object ProcessId,ExecutablePath,CommandLine)|ConvertTo-Json -Compress"
    raw=subprocess.run([str(r.ps),'-NoProfile','-Command',query],capture_output=True,timeout=15,check=True).stdout.decode('utf-8-sig')
    rows=json.loads(raw);rows=rows if isinstance(rows,list) else [rows]
    def has_flag(row,flag):
        return __import__('re').search(r'(?:^|\s)'+__import__('re').escape(flag)+r'(?:\s|$)',row.get('CommandLine') or '') is not None
    ids={int(x['ProcessId']) for x in rows if x.get('ExecutablePath') and Path(x['ExecutablePath']).resolve()==r.host.resolve() and ((mode=='app' and has_flag(x,'--app') and not has_flag(x,'--manage')) or (mode=='setup' and not has_flag(x,'--app') and not has_flag(x,'--manage')))}
    u=ctypes.windll.user32;u.GetForegroundWindow.restype=ctypes.c_void_p
    u.GetWindowThreadProcessId.argtypes=(ctypes.c_void_p,ctypes.POINTER(ctypes.c_ulong));u.ShowWindowAsync.argtypes=(ctypes.c_void_p,ctypes.c_int);u.SetForegroundWindow.argtypes=(ctypes.c_void_p,);u.IsWindowVisible.argtypes=(ctypes.c_void_p,);u.GetWindowTextW.argtypes=(ctypes.c_void_p,ctypes.c_wchar_p,ctypes.c_int)
    windows=[];CALL=ctypes.WINFUNCTYPE(ctypes.c_bool,ctypes.c_void_p,ctypes.c_void_p)
    @CALL
    def visit(hwnd,_):
        pid=ctypes.c_ulong();u.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
        if pid.value in ids and u.IsWindowVisible(hwnd):
            title=ctypes.create_unicode_buffer(256);u.GetWindowTextW(hwnd,title,256)
            if title.value=='مراسيم':windows.append(hwnd)
        return True
    u.EnumWindows.argtypes=(CALL,ctypes.c_void_p);u.EnumWindows(visit,None)
    if len(windows)!=1:raise RuntimeError('Actual installed setup/app foreground window not uniquely identified')
    hwnd=windows[0];u.ShowWindowAsync(hwnd,3);u.SetForegroundWindow(hwnd);time.sleep(.5)
    if u.GetForegroundWindow()==hwnd:return 'verified_existing_window'
    # Windows foreground policy may prevent SetForegroundWindow while the
    # actual management window is frontmost. Only after the exact installed
    # --app HWND has been verified, use a bounded real Alt+Tab and require
    # that exact HWND; never launch a new app or operate a wrong window.
    if mode=='app':
        u.keybd_event.argtypes=(ctypes.c_ubyte,ctypes.c_ubyte,ctypes.c_uint,ctypes.c_void_p)
        u.keybd_event(0x12,0,0,None);u.keybd_event(0x09,0,0,None)
        u.keybd_event(0x09,0,2,None);u.keybd_event(0x12,0,2,None);time.sleep(.5)
        if u.GetForegroundWindow()==hwnd:
            u.ShowWindowAsync(hwnd,3);time.sleep(.25)
            if u.GetForegroundWindow()==hwnd:return 'verified_alt_tab_existing_window'
    raise RuntimeError('Actual installed app not foreground for recording')
def targets(port):
    try:
        op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with op.open(f'http://127.0.0.1:{port}/json/list',timeout=2) as r:return json.load(r)
    except (OSError,ValueError):return []
def wait_page(p,port,host,path,timeout=150):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        if any(urlsplit(x.get('url','')).hostname==host and urlsplit(x.get('url','')).path.startswith(path) for x in targets(port)):
            try:
                browser=p.chromium.connect_over_cdp(f'http://127.0.0.1:{port}',timeout=8000)
                for ctx in browser.contexts:
                    for page in ctx.pages:
                        u=urlsplit(page.url)
                        if u.hostname==host and u.path.startswith(path):return browser,page
            except PlaywrightError:pass
        time.sleep(.4)
    raise RuntimeError('Expected actual installed WebView2 target not visible')

class Recorder:
    def __init__(self,evidence,work,install,port):
        self.evidence=evidence;self.work=work;self.install=install;self.port=port
        self.php=install/'runtime/php/php.exe';self.host=install/'deployment/windows/MRASIM.Desktop.exe'
        self.ps=Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
        self.cases=[];self.files=[];self.events=[];self.capture_start=datetime.fromisoformat(os.environ['MRASIM_CAPTURE_STARTED_UTC'])
        self.current=None
    def sec(self):return round(max(0,(utc()-self.capture_start).total_seconds()),3)
    def flush(self):dump(self.evidence/'local-branch-actions.json',{'scope':SCOPE,'cases':self.cases,'public_file_digests':self.files,'events':self.events,'full_branch_lane':'BLOCKED_ONE_HOST_SYNTHETIC_EXTERNAL_OWNER'})
    def shot(self,name):
        dest=self.evidence/screenshot_name(name)
        if dest.exists():raise RuntimeError('Duplicate screenshot filename')
        ImageGrab.grab(all_screens=True).save(dest);return proof(dest,self.evidence)
    def action(self,method,visible_control):
        if self.current is None:raise RuntimeError('Visible action outside recorded case')
        self.current['actions'].append({'method':method,'visible_control':visible_control});time.sleep(.35)
    @contextmanager
    def case(self,name):
        print('Visible local branch step: '+name,flush=True)
        item={'case_id':name,'status':'FAIL','mutation_origin':'visible_ui','actions':[],'video_start_seconds':self.sec(),'before':self.shot(name+'-before')}
        self.current=item
        try:
            yield item
            time.sleep(.7);item['status']='PASS'
        except Exception as e:
            item['reason']=type(e).__name__;raise
        finally:
            item['video_end_seconds']=self.sec();item['after']=self.shot(name+'-after');self.cases.append(item);self.current=None;self.flush()
    def click(self,page,selector):
        loc=page.locator(selector);loc.scroll_into_view_if_needed();loc.click(timeout=30000);self.action('playwright_click',selector)
    def fill(self,page,selector,value):
        loc=page.locator(selector);loc.scroll_into_view_if_needed();loc.fill(value,timeout=30000);self.action('playwright_fill',selector)
    def select(self,page,selector,value):
        loc=page.locator(selector);loc.scroll_into_view_if_needed();loc.select_option(value=value);self.action('playwright_select',selector)
    def check(self,page,selector):
        loc=page.locator(selector);loc.scroll_into_view_if_needed();loc.check();self.action('playwright_click',selector)
    def visible(self,page,selector,timeout=60000):
        loc=page.locator(selector);loc.wait_for(state='visible',timeout=timeout);loc.scroll_into_view_if_needed();self.action('visible_assertion',selector);return loc
    def public_file(self,path,kind,expected=None):
        d=sha(path)
        if expected is not None and d!=expected:raise RuntimeError('Exact signed file digest differs')
        self.files.append({'kind':kind,'filename':path.name,'sha256':d,'bytes':path.stat().st_size});self.flush();return d
    def owner(self,script,*args,expect_json=False):
        # External synthetic owner engineering preparation only. The script
        # is not a local branch transition and is not a final three-host PASS.
        self.events.append({'kind':'SYNTHETIC_EXTERNAL_OWNER_PREPARATION','script':Path(script).name,'seconds':self.sec()});self.flush()
        env={k:v for k,v in os.environ.items() if not k.startswith('MRASIM_') and k not in {'MYSQL_PWD','GITHUB_TOKEN','GH_TOKEN'}};env['PHPRC']=str(self.php.parent)
        r=subprocess.run([str(self.php),str(script),*map(str,args)],capture_output=True,timeout=60,env=env)
        if r.returncode!=0:raise RuntimeError('Synthetic external owner preparation rejected: '+Path(script).name)
        out=r.stdout.decode('utf-8-sig').strip()
        return json.loads(out) if expect_json else out
    def copy_visible(self,page,selector,select_button,path,kind):
        self.visible(page,selector);self.click(page,select_button)
        page.keyboard.press('Control+C');self.action('key_input','Copy selected visible public text')
        # The visible readonly input supplies exact text; clipboard is verified
        # through OS read only (never local secret or hidden app state).
        value=page.locator(selector).input_value()
        got=subprocess.run([str(self.ps),'-NoProfile','-STA','-Command',"[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Get-Clipboard -Raw"],capture_output=True,timeout=15,check=True).stdout.decode('utf-8').rstrip('\r\n')
        if got.replace('\r\n','\n')!=value.replace('\r\n','\n').rstrip('\r\n'):raise RuntimeError('Visible public copy did not match clipboard')
        write_bytes(path,value);self.public_file(path,kind)
        subprocess.run([str(self.ps),'-NoProfile','-STA','-Command','Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Clipboard]::Clear()'],capture_output=True,timeout=15,check=True)
    def picker(self,page,selector,path,kind):
        label=selector.strip('#').replace(':','-')
        prefix=self.evidence/('native-'+label+'-'+str(len(self.files)))
        helper=ROOT/'qa/final-ui/independent-native-picker.ps1'
        proc=subprocess.Popen([str(self.ps),'-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',str(helper),'-Kind',kind,'-Path',str(path),'-InstalledHost',str(self.host),'-EvidencePrefix',str(prefix)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        try:
            self.click(page,selector)
            out,err=proc.communicate(timeout=65)
            if proc.returncode!=0 or b'ACTUAL_NATIVE_PICKER_CONFIRMED' not in out:raise RuntimeError('Actual native file picker failed')
            self.action('uia_file_dialog',kind+' real foreground installed DesktopHost dialog')
            for suffix in ('dialog-before','dialog-typed'):
                f=Path(str(prefix)+'-'+suffix+'.png')
                if not f.is_file():raise RuntimeError('Actual native picker screenshot absent')
                self.current.setdefault('native_dialogs',[]).append(proof(f,self.evidence))
        finally:
            if proc.poll() is None:proc.kill();proc.wait(timeout=10)


def load_renewal():
    path=ROOT/'qa/final-ui/independent-renewal-recorder.py'
    spec=importlib.util.spec_from_file_location('independent_renewal_recorder',path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

def journey(r):
    identity=r.work/'public-identity.json';rootkey=r.work/'synthetic-owner-private.key'
    seed=r.work/'branch.mrasimseed';badseed=r.work/'wrong.mrasimseed';credrequest=r.work/'credential-request.json';credential=r.work/'staff.mrasimcred'
    physical=r.work/'physical.mrasimbindrequest';status_file=r.work/'physical-verified.json';binding=r.work/'branch.mrasimbinding';bindingproof=r.work/'proof.mrasimbindproof';grant=r.work/'branch.mrasimgrant';receipt=r.work/'receipt.mrasimaccept'
    topology=r.work/'branch.mrasimtopology';lease=r.work/'branch.mrasimlease'
    org='a'*32;branch='b'*32;password='Synthetic-'+secrets.token_hex(18)+'!';user=None
    helper=ROOT/'qa/final-ui/independent-owner-fixture.php';seedfixture=ROOT/'qa/branch-seed-windows-fixture.php';signfixture=ROOT/'qa/staged-branch-signing-fixture.php';verifyfixture=ROOT/'qa/local-acceptance-public-verify.php';leasefixture=ROOT/'qa/final-ui/independent-renewal-owner-fixture.php'
    with sync_playwright() as p:
        try:
            browser,page=wait_page(p,r.port,'setup.mrasim.local','/setup/',25)
        except RuntimeError:
            # Actual non-QA source preflight showed the WebView2 CDP port
            # unavailable while native visible UIA is healthy. Switch before
            # any setup wizard business transition; never change product security.
            path=ROOT/'qa/final-ui/independent-setup-recorder.py'
            spec=importlib.util.spec_from_file_location('independent_setup_recorder',path)
            native=importlib.util.module_from_spec(spec);spec.loader.exec_module(native)
            native.journey_uia(r,p,wait_page,foreground_maximize,load_renewal)
            return
        foreground_maximize(r,'setup')
        with r.case('local:identity') as c:
            r.click(page,'#install-next');r.visible(page,'#setup-app')
            page.locator('label.choice').filter(has=page.locator('input[name=kind][value=INDEPENDENT_BRANCH]')).click();r.action('playwright_click','Visible independent branch choice');r.click(page,'button[type=submit][form=wizard]')
            r.fill(page,'input[name=orgId]',org);r.fill(page,'input[name=branchId]',branch)
            r.click(page,'button[type=submit][form=wizard]');r.click(page,'button[type=submit][form=wizard]');r.click(page,'button[type=submit][form=wizard]')
            r.visible(page,'#branch-public-identity',120000)
            r.copy_visible(page,'#branch-public-identity','#select-branch-public',identity,'visible-public-identity')
            n=read_json(identity);assert n['org']==org and n['branch']==branch and set(n)=={'org','branch','node','public_key','proof'}
            assert r.owner(helper,'identity',identity)=='PUBLIC_IDENTITY_VERIFIED'
            c['visible_result']='Prepared actual signed public node identity via native wizard; no private key export'
        s=r.owner(seedfixture,'make',identity,seed,badseed,rootkey,expect_json=True);r.public_file(seed,'synthetic-owner-sealed-seed',s['seedSha256'])
        with r.case('local:seed-preview') as c:
            r.picker(page,'#seed-choose',seed,'SeedOpen');r.visible(page,'#seed-filename');assert seed.name in page.locator('#seed-filename').inner_text()
            r.fill(page,'#seed-root-key',s['rootPublicKey']);r.fill(page,'#seed-root-fingerprint',s['rootFingerprint']);r.fill(page,'#seed-sha256','0'*64)
            r.click(page,'#seed-verify');r.visible(page,'#error');assert page.locator('#seed-import').is_disabled()
            r.fill(page,'#seed-sha256',s['seedSha256']);r.click(page,'#seed-verify');text=r.visible(page,'#seed-review',120000).inner_text();assert s['seedSha256'] in text and s['rootFingerprint'] in text
            c['visible_result']='Wrong digest denied; exact signed seed verified before import confirmation'
        with r.case('local:seed-import') as c:
            r.check(page,'#seed-confirm');r.click(page,'#seed-import');text=r.visible(page,'#seed-imported',180000).inner_text();assert s['seedSha256'] in text
            c['visible_result']='Fresh seed imported through visible native picker and explicit confirmation; quarantine displayed'
        with r.case('local:credential-request') as c:
            r.fill(page,'#staged-root-key',s['rootPublicKey']);r.click(page,'#staged-refresh');r.visible(page,'#staged-store',120000)
            opts=page.locator('#staged-staff option').all();values=[x.get_attribute('value') for x in opts if x.get_attribute('value')]
            assert len(values)==1;user=values[0];r.select(page,'#staged-staff',user)
            r.check(page,'[data-staged-grant]');r.fill(page,'#staged-username','localqa');r.click(page,'#credential-prepare');r.visible(page,'#credential-request',120000)
            r.copy_visible(page,'#credential-request','[data-copy-area=credential-request]',credrequest,'visible-node-signed-credential-request')
            assert r.owner(helper,'credential',identity,credrequest,s['seedSha256'],user)=='PUBLIC_CREDENTIAL_REQUEST_VERIFIED'
            c['visible_result']='Actual selected imported staff and grant; visible signed credential request copied'
        d=r.owner(signfixture,'credential',rootkey,credrequest,identity,credential);r.public_file(credential,'synthetic-owner-credential-authorization',d)
        with r.case('local:credential-stage') as c:
            r.picker(page,'#credential-choose',credential,'StageOpen');assert credential.name in r.visible(page,'#credential-filename').inner_text()
            r.fill(page,'#credential-sha',d);r.click(page,'#credential-inspect');assert user in r.visible(page,'#credential-preview',120000).inner_text()
            assert page.locator('#credential-password').get_attribute('type')=='password';r.fill(page,'#credential-password',password);r.fill(page,'#credential-confirm-password',password)
            r.click(page,'#credential-stage');assert user in r.visible(page,'#credential-result',120000).inner_text()
            c['visible_result']='Chosen staff local password saved through masked fields, no login yet'
        with r.case('local:physical-request') as c:
            r.click(page,'#physical-binding-request');r.visible(page,'#physical-request-result',120000)
            r.picker(page,'#save-binding-request',physical,'Save');physical_sha=r.public_file(physical,'native-saved-physical-request')
            assert physical_sha in page.locator('#physical-request-result').inner_text()
            status=r.owner(helper,'physical',identity,physical,s['rootFingerprint'],s['seedSha256'],physical_sha,expect_json=True);write_bytes(status_file,json.dumps(status,separators=(',',':')))
            c['visible_result']='Actual node-signed physical database request saved via native dialog, exact SHA and signature verified'
        bd=r.owner(signfixture,'binding',rootkey,status_file,binding);r.public_file(binding,'synthetic-owner-binding',bd)
        with r.case('local:binding-stage') as c:
            r.picker(page,'#binding-choose',binding,'StageOpen');assert binding.name in r.visible(page,'#binding-filename').inner_text()
            r.fill(page,'#binding-sha',bd);r.check(page,'#binding-confirm');r.click(page,'#binding-stage');r.visible(page,'#binding-result',120000)
            r.picker(page,'#save-binding-proof',bindingproof,'Save');bpd=r.public_file(bindingproof,'native-saved-dual-signed-binding-proof')
            visible=json.loads(page.locator('#binding-result').input_value());assert visible['proofSha256']==bpd
            r.owner(verifyfixture,'binding',bindingproof,identity,status_file,bpd,s['rootPublicKey'])
            c['visible_result']='Root authorized binding stored in quarantined branch, actual dual-signed proof saved and verified'
        g=r.owner(signfixture,'grant',rootkey,bindingproof,binding,s['seedSha256'],grant,expect_json=True);r.public_file(grant,'synthetic-owner-grant',g['sha256'])
        with r.case('local:grant-stage') as c:
            r.picker(page,'#grant-choose',grant,'StageOpen');assert grant.name in r.visible(page,'#grant-filename').inner_text()
            r.fill(page,'#grant-sha',g['sha256']);r.fill(page,'#grant-central-key',g['centralPublicKey']);r.fill(page,'#grant-central-fingerprint',g['centralFingerprint']);r.check(page,'#grant-confirm');r.click(page,'#grant-stage')
            obj=json.loads(r.visible(page,'#grant-result',120000).input_value());assert obj['state']=='GRANT_STAGED' and obj['write_authority'] is False and obj['replication_enabled'] is False
            c['visible_result']='Signed grant visibly staged without authority or replication'
        with r.case('local:acceptance') as c:
            r.picker(page,'#acceptance-choose',credential,'StageOpen');assert credential.name in r.visible(page,'#acceptance-filename').inner_text()
            r.fill(page,'#acceptance-sha',d);r.check(page,'#acceptance-confirm');r.click(page,'#acceptance-stage');assert user in r.visible(page,'#acceptance-result',120000).inner_text()
            r.picker(page,'#save-acceptance',receipt,'Save');rd=r.public_file(receipt,'native-saved-node-signed-acceptance');assert rd in page.locator('#acceptance-result').inner_text()
            r.owner(verifyfixture,'receipt',receipt,identity,status_file,rd)
            c['visible_result']='Local acceptance receipt saved through actual native dialog; no login/write/replication'
        l=r.owner(leasefixture,'initial',rootkey,binding,receipt,identity,g['centralPublicKey'],r.work,expect_json=True)
        r.public_file(topology,'synthetic-owner-topology',l['topologySha256']);r.public_file(lease,'synthetic-owner-lease',l['leaseSha256'])
        with r.case('local:lease-preview') as c:
            r.fill(page,'#activation-center-key',g['centralPublicKey']);r.fill(page,'#activation-center-fingerprint',g['centralFingerprint'])
            r.picker(page,'#topology-choose',topology,'StageOpen');assert topology.name in r.visible(page,'#topology-filename').inner_text();r.fill(page,'#topology-sha',l['topologySha256'])
            r.picker(page,'#lease-choose',lease,'StageOpen');assert lease.name in r.visible(page,'#lease-filename').inner_text();r.fill(page,'#lease-sha',l['leaseSha256'])
            r.click(page,'#activation-preflight');text=r.visible(page,'#activation-review',120000).inner_text();assert user in text and l['leaseSha256'] in text
            c['visible_result']='Exact topology and signed offline lease selected by real native dialogs and visibly reviewed'
        with r.case('local:activate') as c:
            r.check(page,'#activation-confirm');r.click(page,'#activation-commit');assert user in r.visible(page,'#activation-result',120000).inner_text()
            c['visible_result']='Explicit local activation visibly recorded; quarantine and no service start displayed'
        with r.case('local:release') as c:
            r.visible(page,'#release-ip');ips=[v.get_attribute('value') for v in page.locator('#release-ip option').all() if v.get_attribute('value')]
            if not ips:raise RuntimeError('No actual OS-assigned private IPv4 visible')
            ip=ips[0];r.select(page,'#release-ip',ip);r.click(page,'#release-preflight');assert ip in r.visible(page,'#release-review',120000).inner_text()
            r.check(page,'#release-confirm');r.click(page,'#release-commit');text=r.visible(page,'#release-result',240000).inner_text();assert 'https://'+ip+':43790/' in text
            c['visible_result']='Actual published local branch and worker service displayed on selected private HTTPS LAN address; actual center connection not established'
        with r.case('local:staff-login') as c:
            try:r.click(page,'#release-open')
            except PlaywrightError:
                if not page.is_closed():raise
                r.action('playwright_click','#release-open actual wizard closure')
            try:
                _,app=wait_page(p,r.port,'127.0.0.1','/',45)
            except RuntimeError:
                # Actual Open button already launched installed app. Use
                # genuine native staff UIA, not a hidden substitute launch.
                app=None;load_renewal().record_staff_uia(r,password,'initial')
                c['visible_result']='Actual installed staff login through native UIA; visible staff/branch role. CDP session IDs unavailable in this fallback.'
            else:
                foreground_maximize(r,'app');r.visible(app,'form[data-p-form="login"]',80000)
                r.fill(app,'form[data-p-form="login"] input[name=email]','localqa');r.fill(app,'form[data-p-form="login"] input[name=password]',password)
                with app.expect_response(lambda x:'r=action' in x.url and x.request.method=='POST',timeout=20000) as response:r.click(app,'form[data-p-form="login"] button[type=submit]')
                assert response.value.status==200 and response.value.json().get('ok') is True
                r.visible(app,'.erp-shell',60000)
                assert len(app.locator('.erp-shell').inner_text())>30
                with app.expect_response(lambda x:'r=session' in x.url,timeout=20000) as observed:
                    app.reload();r.action('visible_navigation','Reload actual authenticated administration UI')
                session=observed.value.json()['data'];assert session['org']['id']==org and session['user']['id']==user and session['staff'] is True and branch in session['units'] and org not in session['units']
                r.visible(app,'.erp-shell',60000)
                c['visible_result']='Actual installed staff login accepted, authenticated administration UI visible; observed product session exact selected organization and branch-only scope'
        # Separate exact installed renewal UI supplement: real wall-clock
        # expiration of the synthetic external owner's bounded 360s lease.
        load_renewal().record_renewal(r,p,app,rootkey,receipt,lease,l['leaseSha256'],user,password,wait_page,foreground_maximize)
        r.flush();time.sleep(3)


def finalize(evidence,pin_path,source_path,run_id):
    source=read_json(source_path);pin=read_json(pin_path);video=read_json(evidence/'video-summary.json')
    actions=read_json(evidence/'local-branch-actions.json') if (evidence/'local-branch-actions.json').exists() else {'cases':[],'events':[],'public_file_digests':[]}
    installer=read_json(evidence/'installer-actions.json') if (evidence/'installer-actions.json').exists() else {'cases':[]}
    mp4=evidence/'MRASIM_Independent_Branch_Local_UI_Supplement.mp4'
    cases=installer.get('cases',[])+actions['cases']
    sys.path.insert(0,str(ROOT/'qa/final-ui'))
    from final_ui_contract import pin_id
    assert source['pin_id']==pin_id(pin) and source['candidate']==pin['candidate'] and source['recorder_commit']==pin['recorder_commit'] and source['verified'] is True
    duration=video.get('decodedSeconds',0)
    expected={'local:installed-exe','local:identity','local:seed-preview','local:seed-import','local:credential-request','local:credential-stage','local:physical-request','local:binding-stage','local:grant-stage','local:acceptance','local:lease-preview','local:activate','local:release','local:staff-login','local:renewal-expired','local:renewal-preview','local:renewal-commit','local:renewal-staff-login'}
    def valid_case(c):
        try:
            if c['status']!='PASS' or not c['visible_result'] or not c['actions'] or not (0<=c['video_start_seconds']<c['video_end_seconds']<=duration+5):return False
            before=evidence/c['before']['path'];after=evidence/c['after']['path']
            return before.resolve().is_relative_to(evidence) and after.resolve().is_relative_to(evidence) and before.is_file() and after.is_file() and c['before']==proof(before,evidence) and c['after']==proof(after,evidence) and c['before']['sha256']!=c['after']['sha256']
        except (KeyError,OSError,ValueError):return False
    recorded_complete=len(cases)==18 and {c['case_id'] for c in cases}==expected and all(valid_case(x) for x in cases) and video.get('continuous') is True and video.get('joined') is True and mp4.is_file() and sha(mp4)==video.get('sha256')
    capture_events=[json.loads(x) for x in (evidence/'capture-events.jsonl').read_text(encoding='utf-8').splitlines()] if (evidence/'capture-events.jsonl').exists() else []
    capture_starts=[x['utc'] for x in capture_events if x['status']=='capture_process_started'];capture_ends=[x['utc'] for x in capture_events if x['status']=='capture_segment_exit']
    report={'v':1,'scope':SCOPE,'pin_id':source['pin_id'],'candidate':pin['candidate'],'recorder_commit':pin['recorder_commit'],'run_id':run_id,'source_identity':proof(source_path,evidence),'environment':'one-real-windows-host-synthetic-external-owner','started_utc':capture_starts[0] if capture_starts else None,'ended_utc':capture_ends[-1] if capture_ends else None,'full_branch_activation_lane':'BLOCKED','full_branch_sync_lane':'BLOCKED','blocker':'Three independent installed Windows hosts and actual center owner signed exchange/replication not established by this single-host supplement.','local_visible_recording_complete':recorded_complete,'cases':cases,'public_file_digests':actions['public_file_digests'],'external_owner_fixture_events':actions['events'],'video':{**proof(mp4,evidence),'continuous':video.get('continuous') is True,'duration_seconds':video.get('decodedSeconds',0)} if mp4.exists() else None,'note':'Actual local installed wizard interactions only; external owner stimuli synthetic; not a final acceptance gate session.'}
    dump(evidence/'local-branch-supplement.json',report)
    if not recorded_complete:raise RuntimeError('Local visible supplement incomplete; see actual evidence and case result')

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--evidence',type=Path,required=True);ap.add_argument('--work',type=Path);ap.add_argument('--install',type=Path);ap.add_argument('--port',type=int,default=9222);ap.add_argument('--finalize',action='store_true');ap.add_argument('--pin',type=Path);ap.add_argument('--source',type=Path);ap.add_argument('--run-id',type=int)
    a=ap.parse_args()
    if a.finalize:finalize(a.evidence.resolve(),a.pin.resolve(),a.source.resolve(),a.run_id)
    else:
        if os.name!='nt' or not a.work or not a.install:raise RuntimeError('Actual installed Windows environment required')
        try:journey(Recorder(a.evidence.resolve(),a.work.resolve(),a.install.resolve(),a.port))
        except Exception as e:
            print('Local visible recorder stopped: '+type(e).__name__,file=sys.stderr,flush=True);sys.exit(1)
