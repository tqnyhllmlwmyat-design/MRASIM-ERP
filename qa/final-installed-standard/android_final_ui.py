"""Final installer Android LAN evidence; exact visible exported APKs only.
No product API/JS business mutation, no private key read/copy, no TLS bypass on phone.
Invoke: python qa/final-installed-standard/android_final_ui.py EVIDENCE
"""
from pathlib import Path
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
import base64, hashlib, ipaddress, json, os, re, secrets, shutil, socket, ssl, subprocess, sys, tempfile, threading, time, traceback, xml.etree.ElementTree as ET, zipfile
from playwright.sync_api import sync_playwright

SERIAL='emulator-5554'
HERE=Path(__file__).resolve().parent
RECEIPT_NAMES=('venue-a-first','venue-a-update','venue-b-first')
def require(ok,message):
    if not ok:raise AssertionError(message)
def utc():return datetime.now(timezone.utc).isoformat()
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def run(args,timeout=60,ok=True,binary=False):
    # Never emit command lines, native error payloads, or synthetic passwords.
    try:r=subprocess.run([str(a) for a in args],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=timeout)
    except (OSError,subprocess.TimeoutExpired):raise RuntimeError('Native tool unavailable or timed out') from None
    if ok and r.returncode:raise RuntimeError('Native tool rejected operation') from None
    return r.stdout if binary else r.stdout.decode('utf-8',errors='replace')
def sdk_tool(sdk,name):
    p=sdk/'platform-tools'/name
    require(p.is_file(),'Official Android SDK tool missing')
    return p
def sdk_manager(sdk):
    choices=sorted((sdk/'cmdline-tools').glob('*/bin/sdkmanager.bat'),reverse=True)
    require(choices,'Official Android SDK manager missing');return choices[0]
def public_meta(p):
    with zipfile.ZipFile(p) as z:
        info=z.getinfo('assets/site/installation.json')
        require(info.file_size<32768,'APK public identity metadata too large')
        v=json.loads(z.read(info))
    u=urlsplit(v['endpoint']);ip=ipaddress.IPv4Address(u.hostname)
    require(u.scheme=='https' and u.port==43790 and u.path=='/' and not u.username and not u.password and not u.query and not u.fragment
            and any(ip in ipaddress.IPv4Network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')),'APK endpoint must be actual private IPv4 TLS address')
    require(v['targetKind']=='HALL' and re.fullmatch('[a-f0-9]{32}',v['orgId']) and re.fullmatch('[a-f0-9]{32}',v['targetId']),'Invalid exported hall identity')
    require(re.fullmatch(r'[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+',v['package']),'Invalid package identity')
    pin=base64.b64decode(v['pin'],validate=True);require(len(pin)==32,'Pin must be SHA-256 leaf digest')
    return v,pin,ip
def apk_signer_sha256(output):
    # Android build-tools 35 older text: Signer #1 certificate ...
    # Actual hosted build-tools 37 text: V3.0 Signer: certificate ...
    # Keep exact single-signing-certificate rule and never match the public
    # key digest, SHA-1/MD5, partial hex, or conflicting/multiple signers.
    matches=re.findall(r'(?m)^(Signer #\d+|V[1-4](?:\.\d+)? Signer:)[ \t]+certificate SHA-256 digest:[ \t]*([a-fA-F0-9]{64})[ \t\r]*$',output)
    require(len(matches)==1 and (not matches[0][0].startswith('Signer #') or matches[0][0]=='Signer #1'),'Cannot independently verify actual signed APK')
    return matches[0][1].lower()
def public_identity(evidence,sdk):
    entries=json.loads((evidence/'apk-public-identity.json').read_text(encoding='utf-8-sig'))
    if isinstance(entries,dict):entries=entries.get('exports',entries.get('apks'))
    require(isinstance(entries,list) and len(entries)==3,'Expected three independent visible export receipts')
    bt=sorted((sdk/'build-tools').glob('*/aapt2.exe'),reverse=True)
    require(bt,'Official aapt2 missing')
    aapt=bt[0];signer=aapt.parent/'apksigner.bat'
    require(signer.is_file(),'Official apksigner missing')
    result=[]
    for name in RECEIPT_NAMES:
        apk=evidence/'apk-exports'/(name+'.apk')
        receipt=apk.with_suffix('.apk.json')
        require(apk.is_file() and receipt.is_file(),'Visible-export APK/receipt missing')
        # This native receipt contains public export metadata only. Its hash and
        # native package evidence are independently cross-checked below.
        require(receipt.stat().st_size<32768,'Oversized public native receipt')
        native=json.loads(receipt.read_text(encoding='utf-8-sig'))
        require(isinstance(native,dict),'Malformed native public export receipt')
        matches=[e for e in entries if Path(e['path']).name==apk.name or e.get('id')==name]
        require(len(matches)==1,'Missing exact independent public APK verification')
        e=matches[0];v,pin,ip=public_meta(apk)
        require(native.get('package')==v['package'] and native.get('targetId')==v['targetId'] and native.get('kind')=='HALL' and str(native.get('sha256','')).lower()==sha(apk) and int(native.get('bytes',0))==apk.stat().st_size and str(native.get('certificateSha256','')).lower()==str(e['signer_sha256']).lower() and int(native.get('versionCode',0))==int(e['version_code']),'Native public receipt differs from exact exported APK')
        badging=run([aapt,'dump','badging',apk])
        m=re.search(r"package: name='([^']+)' versionCode='(\d+)'",badging)
        signing=run([signer,'verify','--verbose','--print-certs',apk])
        actual_signer=apk_signer_sha256(signing)
        require(m,'Cannot independently verify actual APK badging')
        require(sha(apk)==str(e['sha256']).lower() and apk.stat().st_size==int(e['bytes']) and m.group(1)==v['package']==e['package_id']
                and int(m.group(2))==int(e['version_code']) and actual_signer==str(e['signer_sha256']).lower()
                and pin.hex()==str(e['endpoint_leaf_sha256']).lower() and v['endpoint']==e['endpoint'],'Actual APK differs from visible export public evidence')
        result.append({'apk':apk,'metadata':v,'pin':pin,'ip':str(ip),'sha256':sha(apk),'signer':actual_signer,'version':int(m.group(2))})
    a,update,b=result
    require(a['metadata']['orgId']==update['metadata']['orgId']==b['metadata']['orgId'] and
            a['metadata']['targetId']==update['metadata']['targetId']!=b['metadata']['targetId'] and
            a['metadata']['package']==update['metadata']['package']!=b['metadata']['package'] and
            a['signer']==update['signer']!=b['signer'] and update['version']>a['version'] and
            a['ip']==update['ip']==b['ip'] and a['pin']==update['pin']==b['pin'],'Per-venue package/update identity mismatch')
    return result
def verify_live_tls(items,data):
    root=data/'server-ca.crt';leaf=data/'server.crt'
    require(root.is_file() and leaf.is_file(),'Actual installed public TLS certificate/CA missing')
    ctx=ssl.create_default_context(cafile=str(root))
    wanted=items[0]['pin'];ip=items[0]['ip']
    with socket.create_connection((ip,43790),timeout=10) as conn:
        with ctx.wrap_socket(conn,server_hostname=ip) as tls:
            current=tls.getpeercert(binary_form=True)
    require(hashlib.sha256(current).digest()==wanted and hashlib.sha256(ssl.PEM_cert_to_DER_cert(leaf.read_text(encoding='ascii'))).digest()==wanted,
            'Actual live TLS leaf/SAN not identical to APK pin')
    # No CA installation on the Android guest, no trust bypass. PC local
    # Chromium uses its installed HTTP loopback channel; mobile APK pins TLS.
    return wanted.hex()
class Evidence:
    def __init__(self,path):
        self.root=path/'android-lan';self.root.mkdir(exist_ok=False)
        self.result={'scope':'actual exported signed APKs from final installed Windows UI; Android emulator on same host private IPv4; visible UI only business actions',
                    'accepted':False,'checks':{},'phases':[],'actual_verified_apk_ids':[]}
        self.write()
    def write(self):
        (self.root/'result.json').write_text(json.dumps(self.result,ensure_ascii=False,indent=2),encoding='utf-8')
    def check(self,key,extra=None):
        self.result['checks'][key]={'passed':True,'utc':utc()}
        if extra is not None:self.result['checks'][key]['proof']=extra
        self.write();print('PASS '+key,flush=True)
    def phase(self,key):
        self.result['phases'].append({'name':key,'utc':utc()});self.write();print('PHASE '+key,flush=True)
    def case(self,case_id,start,before,after,actions,method):
        require((self.root/before).is_file() and (self.root/after).is_file(),'Actual case screenshots missing')
        entry={'case_id':case_id,'status':'PASS','utc_start':start,'utc_end':utc(),'before':before,'after':after,'visible_actions':actions,'method':method}
        with (self.root/'case-evidence.jsonl').open('a',encoding='utf-8') as f:f.write(json.dumps(entry,ensure_ascii=False)+'\n')
    def pc(self,page,stage):
        page.screenshot(path=str(self.root/(stage+'.png')),mask=[page.locator('input[type=password], input[name=token]')],full_page=True)
class Android:
    def __init__(self,sdk,temp,e):
        self.sdk=sdk;self.temp=temp;self.e=e;self.adb_path=sdk_tool(sdk,'adb.exe')
        self.emu=sdk/'emulator'/'emulator.exe';self.proc=None;self.log=None
        self.frame_thread=None;self.stop_frames=threading.Event();self.ui_dumping=threading.Event();self.frames=[];self.os_wait_count=0;self.current_app=None;self.exit_baseline={}
    def adb(self,*args,timeout=35,ok=True,binary=False):return run([self.adb_path,'-s',SERIAL,*args],timeout=timeout,ok=ok,binary=binary)
    def start(self,host):
        require(self.emu.is_file(),'Official emulator missing')
        accel=run([self.emu,'-accel-check'],ok=False)
        require('installed and usable' in accel,'Windows WHPX acceleration required')
        mgr=sdk_manager(self.sdk);avd=mgr.parent/'avdmanager.bat'
        image='system-images;android-34;google_apis;x86_64'
        prop=self.sdk/'system-images'/'android-34'/'google_apis'/'x86_64'/'source.properties'
        if not prop.is_file():
            subprocess.run([str(mgr),'--sdk_root='+str(self.sdk),'--licenses'],input=b'y\n'*30,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=120)
            run([mgr,'--sdk_root='+str(self.sdk),'--install',image],timeout=420)
        require(prop.is_file(),'Official API34 image unavailable')
        os.environ['ANDROID_AVD_HOME']=str(self.temp/'avd');Path(os.environ['ANDROID_AVD_HOME']).mkdir()
        r=subprocess.run([str(avd),'create','avd','--force','--name','mrasim_final_lan','--package',image,'--device','pixel_5'],input=b'no\n',
                         stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=90)
        require(r.returncode==0,'Disposable final AVD creation failed')
        run([self.adb_path,'start-server'])
        # Window intentionally visible to the standard host continuous desktop recorder.
        flags=['-avd','mrasim_final_lan','-port','5554','-accel','on','-no-snapshot','-gpu','swiftshader_indirect','-noaudio','-no-boot-anim','-memory','3072','-cores','2','-no-metrics']
        self.log=(self.temp/'emulator.log').open('wb')
        started=time.monotonic();self.proc=subprocess.Popen([str(self.emu),*flags],stdout=self.log,stderr=subprocess.STDOUT)
        self.e.phase('actual_visible_android_emulator_boot_started')
        while time.monotonic()-started<420:
            require(self.proc.poll() is None,'Official emulator process exited')
            if 'emulator-5554\tdevice' in run([self.adb_path,'devices'],ok=False) and self.adb('shell','getprop','sys.boot_completed',ok=False).strip()=='1':break
            time.sleep(7)
        else:raise AssertionError('Official emulator boot timeout')
        require(self.adb('shell','getprop','ro.build.version.sdk').strip()=='34','Unexpected Android API')
        wv=self.adb('shell','dumpsys','webviewupdate')
        m=re.search(r'Current WebView package \(name, version\): \(([^)]+)\)',wv);require(m,'Actual WebView provider unavailable')
        self.e.check('actual_android_boot',{'elapsed_seconds':round(time.monotonic()-started,1),'api':34,'webview':m.group(1),'accelerated':'WHPX'})
        for cmd in ('cmd connectivity airplane-mode disable','svc wifi enable','svc data enable','cmd wifi connect-network AndroidWifi open',
                    'settings put system show_password 0','settings put global window_animation_scale 0','settings put global transition_animation_scale 0','settings put global animator_duration_scale 0','input keyevent 82'):
            self.adb('shell',cmd,ok=False)
        deadline=time.monotonic()+100
        while time.monotonic()<deadline:
            route=self.adb('shell','ip','route','get',host,ok=False)
            if ' via ' in route and 'dev wlan0' in route:
                # TCP probe only; actual TLS trust is independently verified and
                # final app's visible data proves its own pinned HTTPS transport.
                self.adb('shell',f'toybox nc -w 3 {host} 43790 </dev/null',ok=False)
                break
            time.sleep(5)
        else:raise AssertionError('Real Android WiFi route to private Windows IP unavailable')
        self.e.check('actual_android_wifi_private_ipv4',{'endpoint':host,'route':route.strip()})
        # Let Android System UI finish cold startup before any package action.
        time.sleep(15)
        self.frame_thread=threading.Thread(target=self.capture_frames,daemon=True);self.frame_thread.start()
    def capture_frames(self):
        d=self.temp/'frames';d.mkdir()
        while not self.stop_frames.is_set():
            started=time.monotonic()
            if self.ui_dumping.is_set():
                self.stop_frames.wait(.3);continue
            try:
                raw=self.adb('exec-out','screencap','-p',timeout=12,binary=True)
                if raw.startswith(b'\x89PNG\r\n\x1a\n'):
                    p=d/f'{len(self.frames):06d}.png';p.write_bytes(raw);self.frames.append((started,p))
            except Exception:pass
            self.stop_frames.wait(max(0.1,1.2-(time.monotonic()-started)))
    def finish_frames(self):
        self.stop_frames.set()
        if self.frame_thread:self.frame_thread.join(20)
        require(len(self.frames)>=5,'Actual Android screen frame evidence missing')
        manifest=self.temp/'frames.txt'
        lines=[]
        for idx,(stamp,path) in enumerate(self.frames):
            duration=(self.frames[idx+1][0]-stamp) if idx+1<len(self.frames) else .8
            lines+=[f"file '{path.as_posix()}'",f'duration {max(.04,duration):.5f}']
        lines.append(f"file '{self.frames[-1][1].as_posix()}'")
        manifest.write_text('\n'.join(lines)+'\n',encoding='utf-8')
        ff=os.environ.get('MRASIM_QA_FFMPEG') or shutil.which('ffmpeg')
        if ff:require(Path(ff).is_file(),'Configured FFmpeg executable missing')
        require(ff,'FFmpeg missing for actual screen frame evidence')
        run([ff,'-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',manifest,'-vf','fps=10,scale=720:-2','-c:v','libx264','-pix_fmt','yuv420p',
             self.e.root/'android-screen-frames.mp4'],timeout=180)
        require((self.e.root/'android-screen-frames.mp4').stat().st_size>1024,'Android frame video unavailable')
        gaps=[round(self.frames[i+1][0]-self.frames[i][0],2) for i in range(len(self.frames)-1)]
        self.e.result['android_frame_capture']={'actual_frames':len(self.frames),'duration_seconds':round(self.frames[-1][0]-self.frames[0][0],2),
                    'max_sampling_gap_seconds':max(gaps),'note':'timestamped actual Android framebuffer samples; host desktop recorder provides separate continuous window recording'}
        self.e.write()
    def stop(self):
        try:self.finish_frames()
        finally:
            if self.proc:
                self.adb('emu','kill',ok=False)
                try:self.proc.wait(30)
                except subprocess.TimeoutExpired:
                    run(['taskkill','/PID',str(self.proc.pid),'/T','/F'],timeout=20,ok=False)
                    try:self.proc.wait(15)
                    except subprocess.TimeoutExpired:self.proc.terminate();self.proc.wait(10)
                time.sleep(3)
            if self.log:self.log.close()
    def snap(self,stage):
        raw=self.adb('exec-out','screencap','-p',binary=True);require(raw.startswith(b'\x89PNG'),'Actual screenshot invalid')
        (self.e.root/(stage+'.png')).write_bytes(raw)
    def launcher_open(self,name,pkg=None):
        # Actual user-visible app drawer only. Verify the exact expected
        # Android package foreground, including system Files and Settings.
        known={'Files':('com.google.android.documentsui','com.android.documentsui'),
               'Settings':('com.android.settings',)}
        expected=(pkg,) if pkg else known.get(name,())
        require(bool(expected),'Exact Android launcher package required')
        launchers=('com.google.android.apps.nexuslauncher','com.android.launcher3')
        for attempt in range(2):
            self.adb('shell','input','keyevent','3');time.sleep(3)
            self.adb('shell','input','swipe','520','2100','520','400','450');time.sleep(8)
            deadline=time.monotonic()+75;icon=None
            while time.monotonic()<deadline:
                nodes=self.nodes()
                choices=[n for n in self.visible_exact(nodes,name)
                         if n.get('package') in launchers and
                         n.get('clickable')=='true']
                if choices:
                    choices.sort(key=lambda n:(n.get('resource-id','').split('/')[-1]!='icon',
                                               self.bounds(n)[1]))
                    icon=choices[0];break
                time.sleep(3)
            require(icon is not None,'Actual exact visible launcher icon unavailable: '+name)
            self.tap_node(icon)
            deadline=time.monotonic()+30
            while time.monotonic()<deadline:
                if any(self.foreground_state(p)=='target' for p in expected):return
                time.sleep(2)
            # One ordinary visible Home/drawer retry, never a hidden intent.
            self.snap('launcher-wrong-foreground-'+str(attempt+1))
        raise AssertionError('Visible launcher did not open exact expected Android package: '+name)
    def foreground_state(self,pkg):
        activity=self.adb('shell','dumpsys','activity','activities',ok=False)
        window=self.adb('shell','dumpsys','window','windows',ok=False)
        lines=[x for x in activity.splitlines() if re.search(r'topResumedActivity|mResumedActivity|ResumedActivity',x)]
        focus=[x for x in window.splitlines() if 'mCurrentFocus' in x]
        # Prefer actual window focus; account for transient null focus.
        selected=[x for x in focus if '/' in x] or lines
        if any(pkg+'/' in x for x in selected):return 'target'
        if any('com.google.android.apps.nexuslauncher/' in x or 'com.android.launcher3/' in x for x in selected):return 'home'
        return 'other'
    @staticmethod
    def parse_exit_info(raw,pkg):
        # Never persist raw OS dumps, PIDs or application data. Timestamp and
        # PID used only in RAM to distinguish a new exit from prior history.
        ret={}
        for block in re.split(r'(?=ApplicationExitInfo\s*#\d+)',raw):
            process=re.search(r'\bprocess=([^\s]+)',block)
            reason=re.search(r'(?<!sub)\breason=(\d+)',block,re.I)
            stamp=re.search(r'\btimestamp=([^\r\n]+?)\s+pid=(\d+)',block)
            if not process or not reason or not stamp:continue
            if not (process[1]==pkg or process[1].startswith(pkg+':')):continue
            ret[(stamp[1],stamp[2],process[1])]=int(reason[1])
        return ret
    def exit_info(self,pkg):
        raw=self.adb('shell','dumpsys','activity','exit-info',pkg,ok=False)
        available='ApplicationExitInfo' in raw or 'Historical Process Exit' in raw
        return available,self.parse_exit_info(raw,pkg)
    def safe_app_diagnostic(self,pkg,nodes=None):
        available,current=self.exit_info(pkg)
        prev_available,previous=self.exit_baseline.get(pkg,(False,{}))
        reasons=[v for k,v in current.items() if k not in previous] if prev_available and available else []
        # Crash logcat is package-specific and inspected in memory only.
        # No message/exception payload, account, stack, or PID is persisted.
        crash=self.adb('logcat','-d','-b','crash','-s','AndroidRuntime',ok=False)
        crashed=bool(re.search(r'Process:\s*'+re.escape(pkg)+r'(?::[\w.-]+)?,\s*PID:',crash))
        provider=self.adb('shell','dumpsys','webviewupdate',ok=False)
        match=re.search(r'Current WebView package[^\n]*?\b(com\.google\.android\.webview|com\.android\.webview|com\.android\.chrome)\b',provider,re.I)
        categories={0:'unknown',1:'exit_self',2:'signaled',3:'low_memory',4:'crash',5:'crash_native',6:'anr',7:'initialization_failure',
                    8:'permission_change',9:'excessive_resource',10:'user_requested',11:'user_stopped',
                    12:'dependency_died',13:'other',14:'freezer',15:'package_state_change',16:'package_updated'}
        value={'utc':utc(),'foreground':self.foreground_state(pkg),'exit_history_available':available and prev_available,
               'new_exit_categories':sorted(set(categories.get(x,'other') for x in reasons)),
               'package_androidruntime_crash':crashed,'webview_provider':match[1] if match else 'unavailable'}
        if nodes is not None:
            value['visible_webview']=any(self.visible(n) and n.get('package')==pkg and n.get('class')=='android.webkit.WebView' for n in nodes)
            value['visible_native_loading']=any(self.visible(n) and 'جار التحميل' in self.desc(n) for n in nodes)
        self.e.result.setdefault('android_app_diagnostics',[]).append(value)
        if reasons or crashed:self.e.result['actual_package_exit_or_crash_observed']=True
        self.e.write()
        require(not reasons and not crashed,'Actual MRASIM package process exit/crash observed')
        return value
    def interactive_portal_ready(self,nodes,pkg,hall):
        own=[n for n in nodes if self.visible(n) and n.get('package')==pkg]
        if any('جار التحميل' in self.desc(n) for n in own):return False
        if not any(n.get('class')=='android.webkit.WebView' for n in own):return False
        labels=[self.desc(n) for n in own]
        return any(hall in x for x in labels) and any(
            x in ('حسابي','القائمة','تسجيل الدخول','دخول العملاء','حجوزاتي') for x in labels)
    def wait_interactive_portal(self,hall):
        require(self.current_app is not None,'Exact installed Android app identity unavailable')
        name,pkg=self.current_app
        deadline=time.monotonic()+180;reopened=0;snapshot=False
        while time.monotonic()<deadline:
            nodes=self.nodes();diag=self.safe_app_diagnostic(pkg,nodes)
            if diag['foreground']=='target' and self.interactive_portal_ready(nodes,pkg,hall):
                self.snap('android-interactive-'+str(len(self.e.result.get('android_app_diagnostics',[]))))
                return
            if not snapshot:
                self.snap('android-native-loading-before-interactive');snapshot=True
            if diag['foreground']=='home':
                # HOME recovery is ordinary visible launcher UI only; never
                # hide product process exits, crashes, or unavailable exit history.
                require(diag['exit_history_available'],'Cannot distinguish package exit from home transition')
                require(reopened<1,'Actual Android app repeatedly returned to HOME before interactive portal')
                reopened+=1;self.snap('android-home-before-visible-reopen')
                self.launcher_open(name,pkg);continue
            time.sleep(3)
        raise AssertionError('Actual interactive Android WebView portal not ready after bounded wait')
    def visible_exact(self,nodes,label):
        return [n for n in nodes if self.visible(n) and label in
                (self.desc(n),n.get('text','').strip(),n.get('content-desc','').strip())]
    def files_drawer_open(self,nodes):
        # DocumentsUI can expose dimmed underlying grid controls while the
        # navigation drawer covers them. A Downloads header alone is not proof.
        recent=self.visible_exact(nodes,'Recent')
        downloads=self.visible_exact(nodes,'Downloads')
        roots=[n for n in nodes if self.visible(n) and
               n.get('resource-id','').split('/')[-1] in ('roots_list','roots_fragment')]
        return bool((recent and downloads) or (roots and downloads) or
                    self.visible_exact(nodes,'Open from'))
    def files_downloads_ready(self,nodes):
        return not self.files_drawer_open(nodes) and any(
            self.visible(n) and 'Files in Downloads' in self.desc(n) for n in nodes)
    def exact_download_apk_row(self,nodes,filename):
        if not self.files_downloads_ready(nodes):return None
        labels=self.visible_exact(nodes,filename)
        for n in labels:
            if n.get('clickable')=='true':return n
        # XML is flattened by nodes(); descendants remain in the Element
        # objects. Only an actual clickable ancestor of the exact filename.
        parents=[n for n in nodes if self.visible(n) and n.get('clickable')=='true'
                 and any(x is label for x in n.iter('node') for label in labels)]
        parents.sort(key=lambda n:(self.bounds(n)[2]-self.bounds(n)[0])*
                     (self.bounds(n)[3]-self.bounds(n)[1]))
        return parents[0] if parents else None
    def choose_downloads(self):
        time.sleep(5)
        for attempt in range(4):
            nodes=self.nodes()
            if self.files_downloads_ready(nodes):return
            if not self.files_drawer_open(nodes):
                for nav in ('Show roots','Open navigation drawer','Menu','Navigation drawer'):
                    controls=self.visible_exact(nodes,nav)
                    if controls:
                        self.tap_node(controls[0]);break
                else:raise AssertionError('Visible Files navigation drawer unavailable')
                time.sleep(2);nodes=self.nodes()
            if self.files_drawer_open(nodes):
                roots=[n for n in self.visible_exact(nodes,'Downloads') if
                       n.get('resource-id','').split('/')[-1] not in ('toolbar','directory_header')]
                require(bool(roots),'Visible Downloads drawer entry unavailable')
                # Prefer the actual drawer root label (DocumentsUI title).
                roots.sort(key=lambda n:(n.get('resource-id','').split('/')[-1]!='title',
                                          n.get('clickable')!='true',self.bounds(n)[0]))
                self.tap_node(roots[0]);time.sleep(3);nodes=self.nodes()
                if self.files_drawer_open(nodes):
                    self.adb('shell','input','keyevent','4');time.sleep(3)
                    nodes=self.nodes()
                if self.files_downloads_ready(nodes):return
        raise AssertionError('Visible Files Downloads drawer did not close')
    def installer_state(self,nodes):
        # Only actual Android system installer/permission surfaces qualify.
        trusted=('com.google.android.packageinstaller','com.android.packageinstaller',
                 'com.google.android.permissioncontroller','com.android.permissioncontroller',
                 'com.android.settings')
        system=[n for n in nodes if self.visible(n) and n.get('package') in trusted]
        labels=[self.desc(n) for n in system]
        for message in ('App not installed','There was a problem parsing the package',
                        'Blocked by Play Protect',"This app isn't compatible",
                        'This app is not compatible'):
            if any(message.lower() in x.lower() for x in labels):
                raise AssertionError('Actual Android package installer: '+message)
        if self.visible_exact(system,'App installed'):return 'installed'
        if self.visible_exact(system,'Install unknown apps') and any('Allow from this source' in x for x in labels):return 'permission'
        if self.visible_exact(system,'Settings') and any(
            'unknown' in x.lower() or 'for your security' in x.lower() or
            'not allowed to install' in x.lower() for x in labels):return 'source_prompt'
        if self.visible_exact(system,'Update'):return 'update'
        if self.visible_exact(system,'Install'):return 'install'
        return None
    def wait_installer(self,seconds=45):
        end=time.monotonic()+seconds
        while time.monotonic()<end:
            nodes=self.nodes();state=self.installer_state(nodes)
            if state:return state
            time.sleep(2)
        return None
    def open_exact_apk(self,item):
        filename=item['apk'].name;stem=item['apk'].stem
        for attempt in range(3):
            self.choose_downloads()
            end=time.monotonic()+45;row=None
            while time.monotonic()<end:
                nodes=self.nodes()
                if not self.files_downloads_ready(nodes):break
                row=self.exact_download_apk_row(nodes,filename)
                if row is not None:break
                self.adb('shell','input','swipe','500','1500','500','750','450')
                time.sleep(2)
            if row is None:continue
            self.snap('installer-'+stem+'-file-row-'+str(attempt+1))
            self.tap_node(row)
            state=self.wait_installer()
            if state:
                self.snap('installer-'+stem+'-opened')
                return state
            # A retry is safe only while we can prove we are still in Files,
            # not when an unknown dialog or a pending install is in front.
            nodes=self.nodes()
            if not (self.files_drawer_open(nodes) or self.files_downloads_ready(nodes)):
                raise AssertionError('Unknown screen after visible exact APK file tap; no retry')
        raise AssertionError('Visible exact APK file did not open the Android system installer')
    def launch(self,item,update=False):
        pkg=item['metadata']['package'];name=item['metadata']['name']
        guest='/sdcard/Download/'+item['apk'].name
        # Engineering transfer of the exact exported bytes only. Installation
        # and launch are accepted solely from actual visible Android controls.
        self.adb('push',str(item['apk']),guest,timeout=120)
        check=self.adb('shell','toybox','sha256sum',guest)
        require(check.split()[0].lower()==item['sha256'],'Transferred APK differs from actual UI export')
        self.launcher_open('Files')
        started=utc();state=self.open_exact_apk(item)
        if state=='source_prompt':
            self.tap('Settings',exact=True,seconds=15)
            state=self.wait_installer()
            require(state=='permission','Visible Android unknown source permission unavailable')
        if state=='permission':
            n=self.find('Allow from this source',seconds=15)
            toggles=[x for x in self.nodes() if self.visible(x) and x.get('checkable')=='true'
                     and (x.get('class','').endswith('Switch') or
                          'Allow from this source' in self.desc(x))]
            if not (n.get('checked')=='true' or (len(toggles)==1 and toggles[0].get('checked')=='true')):
                self.tap_node(n)
            self.snap('installer-'+item['apk'].stem+'-source-permission')
            self.adb('shell','input','keyevent','4')
            state=self.wait_installer()
        # Do not accept a Files row tap, a hidden dialog, or a preexisting
        # installation as the actual install/update confirmation.
        require(state in (('update','install') if update else ('install',)),
                'Visible Android system install/update confirmation unavailable')
        self.tap('Update' if state=='update' else 'Install',exact=True,seconds=20)
        self.find('App installed',seconds=90)
        self.snap('installer-'+item['apk'].stem+'-installed')
        self.tap('Done',exact=True,seconds=30)
        info=self.adb('shell','dumpsys','package',pkg)
        require(re.search(r'\bversionCode='+str(item['version'])+r'\b',info),'Installed package version differs from exported APK')
        self.e.check('visible_android_system_install_'+item['apk'].stem,{'package':pkg,'version':item['version'],'sha256':item['sha256']})
        self.e.result['actual_verified_apk_ids'].append(item['apk'].stem);self.e.write()
        self.e.case('android:android-install' if item['apk'].stem=='venue-a-first' else 'android:'+item['apk'].stem+'-install',started,'installer-'+item['apk'].stem+'-opened.png','installer-'+item['apk'].stem+'-installed.png',['Files Downloads exact APK','system install/update confirmation','App installed'],'adb_visible_tap')
        self.current_app=(name,pkg);self.exit_baseline[pkg]=self.exit_info(pkg)
        launched=utc();self.launcher_open(name,pkg)
        self.snap('launcher-'+item['apk'].stem+'-opened')
        self.e.check('visible_android_launcher_'+item['apk'].stem,{'package':pkg})
        self.e.case('android:android-launch' if item['apk'].stem=='venue-a-first' else 'android:'+item['apk'].stem+'-launch',launched,'installer-'+item['apk'].stem+'-installed.png','launcher-'+item['apk'].stem+'-opened.png',['Home','app drawer','exact app icon'],'adb_visible_tap')
    @staticmethod
    def desc(n):
        a=n.get('text','').strip();b=n.get('content-desc','').strip();return a if a==b else (a+' '+b).strip()
    @staticmethod
    def bounds(n):
        nums=[int(x) for x in re.findall(r'\d+',n.get('bounds',''))]
        return nums if len(nums)==4 else [0,0,0,0]
    def nodes(self):
        self.ui_dumping.set()
        try:
            for attempt in range(10):
                try:
                    self.adb('shell','rm','-f','/sdcard/mrasim-final-ui.xml')
                    args=['shell','uiautomator','dump']
                    if attempt>=3:args.append('--compressed')
                    result=self.adb(*args,'/sdcard/mrasim-final-ui.xml',ok=False)
                    if 'dumped to' not in result.lower():
                        time.sleep(1.5);continue
                    xml=self.adb('shell','cat','/sdcard/mrasim-final-ui.xml',ok=False)
                    if not xml.lstrip().startswith('<?xml'):
                        time.sleep(1.5);continue
                    nodes=list(ET.fromstring(xml).iter('node'))
                    if nodes:
                        labels=[self.desc(n) for n in nodes if self.visible(n)]
                        system_anr=any(re.fullmatch(r"Process system isn['’]t responding",x,re.I) for x in labels)
                        preinstall_launcher_anr=not self.e.result.get('actual_verified_apk_ids') and any(re.fullmatch(r"Pixel Launcher isn['’]t responding",x,re.I) for x in labels)
                        if system_anr or preinstall_launcher_anr:
                            wait=[n for n in nodes if self.visible(n) and self.desc(n)=='Wait' and n.get('clickable')=='true']
                            require(len(wait)==1 and self.os_wait_count<3,'Actual Android system remains unresponsive')
                            self.os_wait_count+=1
                            self.snap('android-system-anr-wait-'+str(self.os_wait_count))
                            self.e.result.setdefault('system_ui_wait_events',[]).append({'utc':utc(),'reason':'Exact Android OS process system ANR; visible Wait only' if system_anr else 'Exact pre-install Pixel Launcher OS ANR; visible Wait only'})
                            self.e.write()
                            self.tap_node(wait[0]);time.sleep(8);continue
                        # Do not suppress product-level application ANR dialogs.
                        require(not any(re.search(r"isn['’]t responding$",x,re.I) for x in labels),'Actual Android application ANR observed')
                        return nodes
                except (RuntimeError,ET.ParseError):pass
                time.sleep(1.5)
            raise RuntimeError('Fresh actual Android accessibility UI dump unavailable after ten bounded retries')
        finally:self.ui_dumping.clear()
    def visible(self,n):
        x,y,a,b=self.bounds(n);return n.get('enabled')=='true' and a>x and b>y
    def point(self,n):
        x,y,a,b=self.bounds(n);return str((x+a)//2),str((y+b)//2)
    def tap_node(self,n):
        self.adb('shell','input','tap',*self.point(n));time.sleep(.6)
    def find(self,label,seconds=30,exact=False,scroll=False):
        end=time.monotonic()+seconds
        while time.monotonic()<end:
            try:
                matches=[n for n in self.nodes() if self.visible(n) and (label in (self.desc(n),n.get('text','').strip(),n.get('content-desc','').strip()) if exact else label in self.desc(n))]
                if matches:
                    matches.sort(key=lambda n:(n.get('class')!='android.widget.Button',n.get('clickable')!='true',
                        (self.bounds(n)[2]-self.bounds(n)[0])*(self.bounds(n)[3]-self.bounds(n)[1])))
                    return matches[0]
                if scroll:self.adb('shell','input','swipe','500','1500','500','750','450')
            except (RuntimeError,ET.ParseError):pass
            time.sleep(.7)
        raise AssertionError('Visible Android control missing: '+label)
    def tap(self,label,**kw):self.tap_node(self.find(label,**kw))
    def edit(self,n,value):
        self.tap_node(n)
        # Real visible keyboard actions clear a stale search value without
        # DOM access, clipboard injection, or app internals.
        self.adb('shell','input','keyevent','123',*(['67']*max(1,min(128,len(n.get('text',''))+1))))
        self.adb('shell','input','text',value);self.adb('shell','input','keyevent','4')
    def search_field(self):
        try:return self.find('رقم الحجز أو اسم القاعة',seconds=6)
        except AssertionError:
            nodes=self.nodes()
            require(any('حجوزاتي' in self.desc(n) for n in nodes),'Not on visible bookings page')
            edits=[n for n in nodes if self.visible(n) and n.get('class')=='android.widget.EditText']
            require(len(edits)==1,'Expected one visible bookings search field');return edits[0]
    def customer_login(self,user,password,hall=None,staff_entry=False):
        if hall:
            self.wait_interactive_portal(hall);self.snap('01-android-venue-a-visible')
            try:self.tap('حسابي',seconds=12)
            except AssertionError:
                self.tap('القائمة',seconds=12);self.tap('تسجيل الدخول',seconds=12)
        try:self.tap('حجوزاتي',seconds=6);return
        except AssertionError:pass
        if not staff_entry:
            try:self.tap('دخول العملاء',exact=True,seconds=6)
            except AssertionError:pass
        self.find('تسجيل الدخول',seconds=25)
        end=time.monotonic()+25
        while time.monotonic()<end:
            edits=[n for n in self.nodes() if self.visible(n) and n.get('class')=='android.widget.EditText']
            pwd=[n for n in edits if n.get('password')=='true'];email=[n for n in edits if n.get('password')!='true']
            if len(pwd)==len(email)==1:break
            time.sleep(1)
        else:raise AssertionError('Actual Android credential controls not visible')
        self.edit(email[0],user)
        pwd=[n for n in self.nodes() if self.visible(n) and n.get('class')=='android.widget.EditText' and n.get('password')=='true']
        require(len(pwd)==1,'Password field changed unexpectedly')
        self.edit(pwd[0],password)
        self.tap('تسجيل الدخول',exact=True,seconds=20)
        self.tap('حجوزاتي',seconds=45)
    def settings_airplane_row(self):
        # Settings resumes its prior submenu when relaunched. Locate the
        # actual exact preference, never descriptive "Airplane mode is on".
        # If in Internet or another subpage, use visible Navigate up.
        for _ in range(6):
            nodes=self.nodes()
            def exact(n,label):
                return self.visible(n) and label in (self.desc(n),n.get('text','').strip(),n.get('content-desc','').strip())
            rows=[n for n in nodes if exact(n,'Airplane mode')]
            if rows:
                rows.sort(key=lambda n:(n.get('clickable')!='true',n.get('class')!='android.widget.Switch',
                    (self.bounds(n)[2]-self.bounds(n)[0])*(self.bounds(n)[3]-self.bounds(n)[1])))
                return rows[0]
            up=[n for n in nodes if exact(n,'Navigate up') and n.get('clickable')=='true']
            if up:
                self.tap_node(up[0]);time.sleep(2);continue
            net=[n for n in nodes if exact(n,'Network & internet')]
            if net:
                net.sort(key=lambda n:n.get('clickable')!='true')
                self.tap_node(net[0]);time.sleep(2);continue
            # Root may be scrolled. Move only the actual Settings screen.
            require(any(n.get('package')=='com.android.settings' for n in nodes),'Actual Settings app is not foreground')
            self.adb('shell','input','swipe','500','600','500','1600','500');time.sleep(2)
        raise AssertionError('Visible exact Android airplane preference unavailable')
    def quick_airplane(self,enabled,host,app=None):
        # Ordinary visible Android Settings provides the OS toggle without
        # any command that changes network state.
        self.launcher_open('Settings')
        before=self.settings_airplane_row()
        state=self.adb('shell','settings','get','global','airplane_mode_on').strip()
        want='1' if enabled else '0'
        self.snap('os-airplane-before-'+('on' if enabled else 'off'))
        if state!=want:
            self.tap_node(before)
            limit=time.monotonic()+20
            while time.monotonic()<limit:
                if self.adb('shell','settings','get','global','airplane_mode_on').strip()==want:break
                time.sleep(2)
            else:
                # Normalize via visible back and check the exact row again.
                # Retry only when read-only state proves no toggle occurred.
                row=self.settings_airplane_row()
                require(self.adb('shell','settings','get','global','airplane_mode_on').strip()!=want,'Airplane state already changed')
                self.tap_node(row)
        limit=time.monotonic()+30
        while time.monotonic()<limit:
            if self.adb('shell','settings','get','global','airplane_mode_on').strip()==want:break
            time.sleep(2)
        else:raise AssertionError('Visible airplane mode toggle did not apply')
        self.snap('os-airplane-'+('on' if enabled else 'off'))
        if app:self.launcher_open(app['metadata']['name'],app['metadata']['package'])
        else:self.adb('shell','input','keyevent','3')
        limit=time.monotonic()+90
        while time.monotonic()<limit:
            route=self.adb('shell','ip','route','get',host,ok=False)
            has='dev wlan0' in route or ' via ' in route
            if has!=enabled:
                self.e.check('actual_visible_os_airplane_'+('on' if enabled else 'off'),{'system_state':want,'private_route_reachable':has})
                return
            time.sleep(3)
        raise AssertionError('Visible OS network toggle did not change real private route')
    def choose_near_date(self):
        # Actual observed Android 14 WebView DatePicker: clickable day nodes
        # have "DD Month YYYY" content descriptions and button "Set".
        device=self.adb('shell','date','+%Y-%m-%d').strip()
        today=datetime.strptime(device,'%Y-%m-%d').date();target=today+timedelta(days=3)
        self.tap('تاريخ المناسبة',seconds=30)
        nodes=self.nodes()
        require(any(n.get('class')=='android.widget.DatePicker' for n in nodes),'Actual WebView DatePicker not visible')
        if target.month!=today.month:
            self.tap('Next month',exact=True,seconds=35)
            nodes=self.nodes()
            require(any(n.get('class')=='android.widget.DatePicker' for n in nodes),'Actual DatePicker closed during next-month action')
        wanted=target.strftime('%d %B %Y')
        candidates=[n for n in nodes if self.visible(n) and n.get('clickable')=='true' and n.get('content-desc','').strip()==wanted]
        require(len(candidates)==1,'Actual exact near-future native day cell unavailable')
        self.tap_node(candidates[0])
        self.tap('Set',exact=True,seconds=35)
        self.find(target.isoformat(),exact=True,seconds=25)
        return target.isoformat()
    def choose_public_availability(self,hall):
        self.tap('الرئيسية',exact=True,seconds=20)
        self.tap('استكشف القاعات',seconds=20,scroll=True)
        self.tap(hall,seconds=20,scroll=True)
        self.tap('تحقّق من الموعد',seconds=25,scroll=True)
        self.choose_near_date()
        self.tap('الفترة',seconds=15)
        self.tap('مسائية',exact=True,seconds=15)
        self.tap('تحقّق من الموعد',exact=True,seconds=20)
        self.find('متاحة للفترة مسائية',seconds=35)
        self.tap('طلب الحجز',exact=True,seconds=20)
        self.find('بداية المناسبة',seconds=20,scroll=True)
        self.find('نهاية المناسبة',seconds=20,scroll=True)
    def secure_offline_draft(self,host,marker,app):
        self.quick_airplane(True,host,app)
        try:self.find('يمكنك حفظ المسودة على هذا الجهاز',seconds=65,scroll=True)
        except AssertionError:
            # Read-only visible availability request prompts a real offline
            # transport failure if the product has not polled status yet.
            try:self.tap('تحقّق من الموعد',seconds=6,scroll=True)
            except AssertionError:pass
            self.find('يمكنك حفظ المسودة على هذا الجهاز',seconds=25,scroll=True)
        note=self.find('ملاحظات الطلب',seconds=25,scroll=True)
        self.edit(note,marker)
        self.find(marker,seconds=12)
        self.tap('حفظ على الجهاز',exact=True,seconds=30,scroll=True)
        self.find('تحديث المسودة المحلية',seconds=35,scroll=True)
        self.snap('offline-android-local-draft')
    def reconnect_local_draft(self,host,app):
        self.quick_airplane(False,host,app)
        # Product may automatically synchronize on reconnection. If pending,
        # use only its actual visible sync button, not an API/JS shortcut.
        try:self.find('مزامنة المسودات',seconds=75,scroll=True)
        except AssertionError:pass
        try:self.tap('مزامنة المسودات',exact=True,seconds=10,scroll=True)
        except AssertionError:pass
    def old_session_denied(self,reference):
        limit=time.monotonic()+95
        while time.monotonic()<limit:
            labels=[self.desc(n) for n in self.nodes() if self.visible(n)]
            if any('تسجيل الدخول' in x for x in labels) and not any(reference in x for x in labels):
                require(not any('حجوزاتي' in x for x in labels),'Revoked customer booking navigation remains visible')
                return
            time.sleep(5)
        raise AssertionError('Actual stale Android customer session was not visibly revoked')
    def booking(self,ref):
        try:n=self.find(ref,seconds=8)
        except AssertionError:
            self.edit(self.search_field(),ref);self.tap('بحث',exact=True,seconds=20);n=self.find(ref,seconds=20)
        self.tap_node(n);self.find('رقم الحجز',seconds=25);self.find(ref,seconds=15,scroll=True)

def customer_signup(page,base,name,email,phone,password):
    page.goto(base+'#/login?mode=customer',wait_until='domcontentloaded',timeout=60000)
    page.locator('a[href^="#/signup"]:visible').first.click(timeout=45000)
    f=page.locator('form[data-p-form=signup]');f.wait_for(state='visible',timeout=45000)
    for k,v in [('display_name',name),('email',email),('phone',phone),('password',password)]:f.locator('[name='+k+']').fill(v)
    f.locator('[type=submit]').click()
    page.locator('a[href="#/client-bookings"]:visible').first.wait_for(timeout=45000)
def owner_login(page,base,password):
    page.goto(base+'#/login?mode=staff',wait_until='domcontentloaded',timeout=60000)
    f=page.locator('form[data-p-form=login]');f.wait_for(state='visible',timeout=45000)
    f.locator('input[name=email]').fill('qaowner');f.locator('input[name=password]').fill(password)
    f.locator('button[type=submit]').click()
    page.locator('.erp-shell').wait_for(timeout=45000)
def visible_link(page,href):
    loc=page.locator('a[href="'+href+'"]:visible').first;loc.wait_for(timeout=30000);loc.click()
def customer_create_seed_draft(page,target,hall_name,days,e,label):
    # Public signup creates a global account without org association.
    # First real customer booking associates it visibly with this tenant;
    # never broaden the staff privacy projection or insert a hidden link.
    from visible_navigation import navigate
    e.phase('pc_customer_'+label+'_initial_visible_draft_navigation')
    navigate(page,'client-request')
    f=page.locator('form[data-p-form="booking-request"]');f.wait_for(state='visible',timeout=45000)
    option=f.locator('select[name=resource_id] option[value="'+target+'"]')
    require(option.count()==1 and hall_name in option.inner_text(),'Customer initial draft hall not exact')
    f.locator('select[name=resource_id]').select_option(target)
    f.locator('select[name=event_type]').select_option('WEDDING')
    day=(datetime.now()+timedelta(days=days)).strftime('%Y-%m-%d')
    f.locator('[name=start]').fill(day+'T16:00');f.locator('[name=end]').fill(day+'T20:00')
    f.locator('[name=expected_guests]').fill('25');f.locator('[name=note]').fill('Final LAN initial customer association draft')
    e.pc(page,'pc-customer-'+label+'-initial-draft-form')
    e.phase('pc_customer_'+label+'_initial_visible_draft_submit')
    f.locator('[data-mode=draft]:visible').click()
    page.wait_for_url('**/#/client-booking/*',timeout=45000)
    page.get_by_text('رقم الحجز',exact=True).wait_for(timeout=30000)
    page.get_by_text('مسودة',exact=True).first.wait_for(timeout=30000)
    text=page.locator('#app').inner_text()
    m=re.search(r'MR-[A-F0-9]{12}',text);require(m,'No actual initial visible customer booking reference')
    e.pc(page,'pc-customer-'+label+'-initial-draft-saved')
    e.check('pc_customer_'+label+'_initial_visible_draft_created',{'reference':m.group()})
    return page.url,m.group()
def customer_cancel_seed(page,ref,e):
    # Cancel only the actual initial A association draft after owner linkage.
    # Its history remains, while A's future Android-owned draft is isolated.
    e.phase('pc_customer_a_initial_draft_cancel_visible')
    customer_booking_url(page,ref)
    page.locator('[data-p-action=booking-cancel]:visible').first.click(timeout=30000)
    f=page.locator('form[data-p-form=booking-cancel]');f.wait_for(state='visible',timeout=30000)
    f.locator('[name=reason]').fill('Final LAN initial association draft completed')
    f.locator('button[type=submit]').click()
    page.get_by_text('ملغى',exact=True).first.wait_for(timeout=45000)
    require(ref in page.locator('#app').inner_text(),'Wrong initial customer draft after cancellation')
    e.pc(page,'pc-customer-a-initial-draft-cancelled')
    e.check('pc_customer_a_initial_draft_cancelled',{'reference':ref})
def owner_create_linked(page,email,target,hall_name,days,e,label):
    # Actual failure screenshot was on hall detail with the reception group
    # collapsed. Use the already-verified visible hyperlink navigator to
    # genuine desk -> account-selection route, never a synthesized hash.
    from visible_navigation import navigate
    e.phase('pc_owner_linked_'+label+'_visible_account_navigation')
    trail=[];navigate(page,'booking-client',trail=trail)
    page.get_by_role('heading',name='حساب العميل',exact=True).wait_for(state='visible',timeout=30000)
    e.pc(page,'pc-owner-account-picker-'+label)
    e.check('pc_owner_account_picker_'+label+'_visible',{'navigation':trail})
    e.phase('pc_owner_linked_'+label+'_exact_user_row')
    row=page.locator('tr:visible').filter(has_text=email);row.first.wait_for(state='visible',timeout=45000)
    require(row.count()==1,'Exact visible account row unavailable')
    action=row.get_by_text('تسجيل طلب له',exact=True);action.wait_for(state='visible',timeout=20000);action.click()
    e.phase('pc_owner_linked_'+label+'_actual_booking_form')
    f=page.locator('form[data-erp-submit="booking-save"]')
    f.wait_for(state='visible',timeout=45000)
    option=f.locator('select[name=resource_id] option[value="'+target+'"]')
    require(option.count()==1 and hall_name in option.inner_text(),'Wrong hall in visible booking form')
    f.locator('select[name=resource_id]').select_option(target)
    f.locator('select[name=event_type]').select_option('WEDDING')
    day=(datetime.now()+timedelta(days=days)).strftime('%Y-%m-%d')
    f.locator('[name=start]').fill(day+'T16:00');f.locator('[name=end]').fill(day+'T20:00')
    f.locator('[name=expected_guests]').fill('30');f.locator('[name=note]').fill('Final LAN visible booking')
    require(f.locator('[name=email]').input_value()==email,'Visible selected customer is not exact account')
    e.pc(page,'pc-owner-linked-form-'+label)
    e.phase('pc_owner_linked_'+label+'_visible_draft_submit')
    f.locator('button[name=mode][value=draft]').click()
    page.wait_for_url('**/#/booking/*',timeout=45000)
    page.get_by_text('مسودة',exact=True).first.wait_for(timeout=45000)
    text=page.locator('#app').inner_text()
    m=re.search(r'MR-[A-F0-9]{12}',text);require(m,'No visible booking reference')
    return page.url,m.group()
def publish_hall(page,target,hall):
    # The target ID was read from the actual signed exported APK and verified
    # against its public receipt. Visit the visible resource editor, not API.
    page.goto('http://127.0.0.1:43789/#/resource-edit/'+target)
    page.locator('[data-erp-do="catalog-save"]:visible').first.click()
    f=page.locator('#dialog[open] form');f.wait_for()
    require(f.locator('[name=name]').input_value()==hall,'Wrong visible hall editor')
    public=f.locator('[name=is_public]');require(public.is_visible(),'Visible hall publication control missing')
    if not public.is_checked():
        public.check();f.locator('button[type=submit]').first.click();f.wait_for(state='detached',timeout=15000)
    else:page.locator('#dialog[open] .dialog-close').click()
def owner_portal_toggle(page,enabled):
    page.goto('http://127.0.0.1:43789/#/policies')
    page.locator('[data-erp-do="org-policy"]:visible').first.click()
    f=page.locator('#dialog[open] form');f.wait_for()
    customers=f.locator('input[name=customers]')
    require(customers.is_visible(),'Visible owner customer portal policy missing')
    customers.set_checked(enabled)
    f.locator('button[type=submit]').first.click();f.wait_for(state='detached',timeout=15000)
    page.locator('[data-erp-do="org-policy"]:visible').first.click();f.wait_for()
    require(f.locator('input[name=customers]').is_checked()==enabled,'Owner portal setting failed visible persisted verification')
    page.locator('#dialog[open] .dialog-close').click()
def customer_refs(page,base):
    page.goto(base+'#/client-bookings')
    page.get_by_text('حجوزاتي',exact=True).first.wait_for(timeout=25000)
    return set(re.findall(r'MR-[A-F0-9]{12}',page.locator('#app').inner_text()))
def customer_booking_url(page,ref):
    visible_link(page,'#/client-bookings')
    search=page.locator('form[data-p-form="client-filter"]')
    search.locator('[name=q]').fill(ref);search.locator('button[type=submit]').click()
    loc=page.locator('a:visible').filter(has_text=ref).first
    loc.wait_for(timeout=20000);loc.click()
    page.wait_for_url('**/#/client-booking/*',timeout=20000)
    return page.url
def main(evidence):
    require(os.name=='nt','Final actual same-Windows-host acceptance only')
    data=Path(os.environ['LOCALAPPDATA'])/'MRASIM'
    sdk=Path(os.environ.get('ANDROID_SDK_ROOT') or os.environ.get('ANDROID_HOME') or '')
    e=Evidence(evidence);android=None
    # Use randomly generated disposable synthetic credentials; never write
    # them to files, logs, XML, or artifacts.
    passwd='Aa9-'+secrets.token_hex(12)+'!'
    token=secrets.token_hex(5);emails=[f'lan-a-{token}@example.test',f'lan-b-{token}@example.test']
    ownerpw=os.environ.get('QA_OWNER_PASSWORD');require(ownerpw,'Synthetic owner password environment missing')
    with tempfile.TemporaryDirectory(prefix='mrasim-final-android-',ignore_cleanup_errors=True) as tempdir:
        try:
            pin_started=utc();items=public_identity(evidence,sdk);a,upd,b=items
            pin=verify_live_tls(items,data)
            e.check('exact_visible_apks_verified_against_actual_live_tls',{'leaf_sha256':pin,'private_endpoint':a['metadata']['endpoint'],
                    'packages':[{'sha256':i['sha256'],'package':i['metadata']['package'],'version':i['version'],'target':i['metadata']['targetId'],'signer':i['signer']} for i in items]})
            # Complete real visible PC fixtures BEFORE cold Android boot.
            # V3 proved live TLS and guest route, then Pixel Launcher OS ANR
            # while PC setup was competing with emulator initial background load.
            base='http://127.0.0.1:43789/'
            halls=['قاعة الياسمين التجريبية','قاعة الورد التجريبية']
            with sync_playwright() as p:
                browser=p.chromium.launch(channel='msedge',headless=False,args=['--start-maximized','--no-first-run','--disable-features=Translate,TranslateUI','--disable-translate'])
                contexts=[browser.new_context(viewport={'width':1280,'height':850}) for _ in range(3)]
                owner,one,two=[c.new_page() for c in contexts];active_page=owner
                try:
                    e.phase('pc_owner_login_visible_start')
                    owner.bring_to_front();owner_login(owner,base,ownerpw);e.pc(owner,'pc-owner-login-visible')
                    e.check('pc_owner_login_visible')
                    e.phase('pc_publish_hall_a_visible_start')
                    publish_hall(owner,a['metadata']['targetId'],halls[0]);e.check('pc_hall_a_publication_visible')
                    e.phase('pc_publish_hall_b_visible_start')
                    publish_hall(owner,b['metadata']['targetId'],halls[1]);e.check('pc_hall_b_publication_visible')
                    e.pc(owner,'00-pc-visible-hall-publication')
                    for page,email,n,phone in [(one,emails[0],'LAN Client Alpha','+967777'+str(100000+secrets.randbelow(900000))),
                                               (two,emails[1],'LAN Client Beta','+967778'+str(100000+secrets.randbelow(900000)))]:
                        active_page=page;stage='a' if page==one else 'b'
                        e.phase('pc_customer_'+stage+'_signup_visible_start')
                        page.bring_to_front();customer_signup(page,base,n,email,phone,passwd);e.pc(page,'pc-customer-'+stage+'-signup-complete')
                        e.check('pc_customer_'+stage+'_signup_visible')
                    # A public signup alone must not expose unrelated global users
                    # in the org owner's account picker. Establish tenant
                    # association via actual customer-created visible drafts.
                    active_page=one;one.bring_to_front()
                    seed_a_url,seed_a_ref=customer_create_seed_draft(one,a['metadata']['targetId'],halls[0],40,e,'a')
                    active_page=two;two.bring_to_front()
                    seed_b_url,seed_b_ref=customer_create_seed_draft(two,a['metadata']['targetId'],halls[0],41,e,'b')
                    require(seed_a_ref!=seed_b_ref,'Distinct initial customer references required')
                    active_page=owner;owner.bring_to_front();owner.reload(wait_until='domcontentloaded',timeout=60000);owner.locator('.erp-shell').wait_for(timeout=45000)
                    from visible_navigation import navigate
                    e.phase('pc_owner_visible_initial_association_refs')
                    navigate(owner,'bookings')
                    owner.get_by_text(seed_a_ref,exact=True).first.wait_for(state='visible',timeout=45000)
                    owner.get_by_text(seed_b_ref,exact=True).first.wait_for(state='visible',timeout=45000)
                    e.pc(owner,'pc-owner-visible-initial-customer-refs')
                    e.check('pc_owner_observed_initial_customer_drafts',{'references':[seed_a_ref,seed_b_ref]})
                    e.phase('pc_owner_linked_draft_a_visible_start')
                    own_url,ref=owner_create_linked(owner,emails[0],a['metadata']['targetId'],halls[0],110,e,'a')
                    e.pc(owner,'01-pc-owner-created-client-draft');e.check('pc_owner_linked_draft_a_visible')
                    e.phase('pc_owner_linked_draft_b_visible_start')
                    other_url,other_ref=owner_create_linked(owner,emails[1],a['metadata']['targetId'],halls[0],111,e,'b')
                    require(ref!=other_ref,'Distinct visible references required');e.pc(owner,'02-pc-owner-created-foreign-draft')
                    e.check('pc_owner_created_two_exact_linked_drafts',{'own_reference':ref,'foreign_reference':other_ref})
                    active_page=one;one.bring_to_front();customer_cancel_seed(one,seed_a_ref,e)
                    # Distinct authorized PC customer shows its own record, then
                    # rejects actual other customer's visible record URL.
                    e.phase('pc_customer_visible_own_and_foreign_scope_start')
                    one.reload(wait_until='domcontentloaded',timeout=60000);two.reload(wait_until='domcontentloaded',timeout=60000)
                    active_page=one;own_customer_url=customer_booking_url(one,ref)
                    active_page=two;foreign_customer_url=customer_booking_url(two,other_ref)
                    active_page=one;one.bring_to_front();one.goto(foreign_customer_url)
                    one.get_by_text('السجل غير متاح',exact=True).wait_for(timeout=25000)
                    require(other_ref not in one.locator('#app').inner_text() and one.locator('[data-p-action=booking-cancel]:visible').count()==0,'Foreign booking leaked in visible customer UI')
                    e.pc(one,'03-pc-customer-foreign-denied');e.check('pc_foreign_booking_ui_denied')
                    one.goto(own_customer_url)
                    e.phase('pc_visible_fixtures_complete_before_android_boot')
                    # The distinct foreign customer is no longer needed; PC owner
                    # continues independent verification of that exact draft.
                    contexts[2].close()
                    android=Android(sdk,Path(tempdir),e);android.start(a['ip'])
                    e.phase('native_exact_exported_apk_a_first')
                    android.launch(a)
                    e.case('android:exported-apk-pinned',pin_started,'installer-venue-a-first-opened.png','installer-venue-a-first-installed.png',['exact visible export bytes and native receipt','actual trusted TLS leaf/SAN','system install exact APK'],'adb_visible_tap')
                    e.phase('android_exact_interactive_portal_before_customer_login')
                    login_started=utc();android.customer_login(emails[0],passwd,halls[0]);android.snap('android-customer-login-bookings')
                    e.case('android:android-login',login_started,'01-android-venue-a-visible.png','android-customer-login-bookings.png',['visible account login','actual customer workspace'],'adb_visible_tap')
                    bidirectional_started=utc();android.booking(ref);android.snap('04-android-sees-pc-owner-draft');e.check('actual_android_saw_exact_pc_draft')
                    android.tap('إلغاء الطلب',seconds=25,scroll=True)
                    end=time.monotonic()+25
                    while time.monotonic()<end:
                        edits=[n for n in android.nodes() if android.visible(n) and n.get('class')=='android.widget.EditText']
                        if len(edits)==1:break
                        time.sleep(1)
                    else:raise AssertionError('Visible cancellation reason field missing')
                    android.edit(edits[0],'Final-LAN-Mobile-Cancel')
                    android.tap('تأكيد الإلغاء',exact=True,seconds=25,scroll=True)
                    android.find('ملغى',seconds=30,scroll=True);android.snap('05-android-cancelled');e.check('actual_android_visible_cancellation')
                    active_page=owner;owner.bring_to_front();owner.goto(own_url)
                    owner.get_by_text('ملغى',exact=True).first.wait_for(timeout=25000)
                    require(ref in owner.locator('#app').inner_text(),'PC wrong booking after mobile mutation')
                    e.pc(owner,'06-pc-owner-sees-mobile-cancellation');e.check('pc_owner_observed_exact_mobile_cancellation')
                    e.case('android:phone-pc-bidirectional',bidirectional_started,'01-pc-owner-created-client-draft.png','06-pc-owner-sees-mobile-cancellation.png',['PC owner linked draft','Android sees exact ref','Android visible cancel','PC owner sees same cancelled ref'],'adb_visible_tap')
                    owner.goto(other_url);owner.get_by_text('مسودة',exact=True).first.wait_for(timeout=25000)
                    require(other_ref in owner.locator('#app').inner_text(),'Unrelated PC draft not verified')
                    e.pc(owner,'07-pc-owner-foreign-draft-unchanged');e.check('pc_foreign_booking_unchanged')
                    # Android activity may be in background after PC screenshot;
                    # actual visible launcher resumes same installed instance.
                    unauthorized_started=utc();android.launcher_open(a['metadata']['name'],a['metadata']['package'])
                    android.tap('حجوزاتي',seconds=25)
                    android.edit(android.search_field(),other_ref)
                    android.tap('بحث',exact=True,seconds=20)
                    android.find('لا توجد حجوزات تطابق البحث',seconds=25);android.snap('08-android-foreign-reference-search-empty')
                    e.check('actual_android_foreign_reference_search_denied')
                    e.phase('android_actual_offline_local_draft')
                    offline_started=utc();active_page=one;one.bring_to_front();before_refs=customer_refs(one,base)
                    require(ref in before_refs and other_ref not in before_refs,'Visible customer baseline reference scope mismatch')
                    e.pc(one,'11-pc-before-offline-reference-list')
                    android.launcher_open(a['metadata']['name'],a['metadata']['package'])
                    android.choose_public_availability(halls[0]);android.snap('12-android-new-draft-before-offline')
                    offline_marker='Final-LAN-Offline-'+token
                    android.secure_offline_draft(a['ip'],offline_marker,a)
                    one.bring_to_front();after_offline=customer_refs(one,base)
                    require(after_offline==before_refs,'PC visible records changed before offline mobile reconnect')
                    e.pc(one,'13-pc-offline-no-remote-commit')
                    e.check('actual_android_offline_local_draft_no_remote_commit',{'visible_pc_references':sorted(after_offline)})
                    e.case('android:phone-pc-offline',offline_started,'12-android-new-draft-before-offline.png','offline-android-local-draft.png',['visible Android hall/date/period selection','Android Settings airplane mode','local save only','PC reference list unchanged'],'os_network_toggle')
                    e.phase('android_actual_reconnect_sync')
                    reconnect_started=utc();android.launcher_open(a['metadata']['name'],a['metadata']['package'])
                    android.reconnect_local_draft(a['ip'],a);android.snap('14-android-reconnect-sync')
                    limit=time.monotonic()+100;new_ref=None
                    while time.monotonic()<limit:
                        refs=customer_refs(one,base);created=refs-before_refs
                        if len(created)==1:
                            new_ref=next(iter(created));require(before_refs.issubset(refs),'Prior customer records lost on reconnect');break
                        require(len(created)<=1,'Reconnect duplicated mobile local draft')
                        time.sleep(5)
                    require(new_ref,'Reconnected mobile draft not visible on actual PC')
                    one.bring_to_front();new_url=customer_booking_url(one,new_ref)
                    require(offline_marker in one.locator('#app').inner_text(),'PC synced record does not contain exact mobile draft note')
                    e.pc(one,'15-pc-reconnected-exact-draft')
                    e.check('actual_android_reconnect_exact_once',{'new_reference':new_ref,'visible_prior_references':sorted(before_refs)})
                    e.case('android:phone-pc-reconnect',reconnect_started,'offline-android-local-draft.png','15-pc-reconnected-exact-draft.png',['Android Settings reconnect','actual mobile sync control/automatic reconnect','PC sees exactly one new ref and exact note'],'os_network_toggle')
                    e.phase('android_stale_customer_session_revocation')
                    android.launcher_open(a['metadata']['name'],a['metadata']['package'])
                    android.tap('حجوزاتي',seconds=30);android.booking(new_ref);android.snap('16-android-live-before-owner-revoke')
                    active_page=owner;owner.bring_to_front();owner_portal_toggle(owner,False);e.pc(owner,'17-pc-owner-customer-portal-disabled')
                    android.launcher_open(a['metadata']['name'],a['metadata']['package'])
                    android.old_session_denied(new_ref);android.snap('18-android-stale-session-denied')
                    e.check('actual_android_stale_session_revoked')
                    owner.bring_to_front();owner_portal_toggle(owner,True);e.pc(owner,'19-pc-owner-customer-portal-reenabled')
                    android.launcher_open(a['metadata']['name'],a['metadata']['package'])
                    # Actual customer credentials from the visible staff-mode
                    # login must resolve only to the customer's authorized role.
                    try:android.tap('دخول الإدارة',exact=True,seconds=10)
                    except AssertionError:pass
                    android.customer_login(emails[0],passwd,staff_entry=True)
                    labels=[android.desc(n) for n in android.nodes() if android.visible(n)]
                    require(not any('مكتب الاستقبال' in x or 'الحجوزات والطلبات' in x for x in labels),'Customer escalated into admin role')
                    android.booking(new_ref);android.snap('20-android-reenabled-role-customer-only')
                    e.check('actual_android_reenabled_customer_no_admin_role')
                    e.case('android:android-unauthorized',unauthorized_started,'04-android-sees-pc-owner-draft.png','20-android-reenabled-role-customer-only.png',['PC foreign ref denied','Android foreign search empty','owner Customer Portal OFF','stale Android session visibly denied','owner ON','customer credentials cannot enter admin role'],'adb_visible_tap')
                    e.phase('native_exact_exported_apk_a_update')
                    update_started=utc();android.launch(upd,update=True)
                    # Actual app package remains existing instance; re-auth only
                    # if product legitimately requires it after native restart.
                    try:android.tap('حجوزاتي',seconds=12)
                    except AssertionError:android.customer_login(emails[0],passwd,halls[0])
                    android.booking(ref);android.find('ملغى',seconds=25,scroll=True)
                    android.snap('09-android-update-same-venue-and-booking');e.check('actual_apk_update_preserves_venue_and_booking')
                    e.case('android:android-update',update_started,'20-android-reenabled-role-customer-only.png','09-android-update-same-venue-and-booking.png',['visible Files update','exact same signed package higher version','launcher icon','same prior booking visible'],'adb_visible_tap')
                    e.phase('native_exact_exported_apk_b_separate')
                    second_started=utc();android.launch(b);android.wait_interactive_portal(halls[1])
                    android.snap('10-android-distinct-venue-b')
                    packages=android.adb('shell','pm','list','packages')
                    require('package:'+a['metadata']['package'] in packages and 'package:'+b['metadata']['package'] in packages,'Both distinct APK packages not installed')
                    e.check('actual_distinct_venue_b_package_and_hall')
                    e.case('android:android-second-venue',second_started,'09-android-update-same-venue-and-booking.png','10-android-distinct-venue-b.png',['visible Files separate package install','launcher icon separate venue','actual venue B hall and both packages installed'],'adb_visible_tap')
                except Exception as pc_or_android_exc:
                    e.result['failure_phase']=e.result['phases'][-1]['name'] if e.result['phases'] else 'before_visible_pc_setup'
                    e.result['failure_stage_type']=type(pc_or_android_exc).__name__
                    if android is not None and android.current_app:
                        try:android.safe_app_diagnostic(android.current_app[1])
                        except Exception:pass
                    e.write()
                    if active_page is not None and not active_page.is_closed():
                        try:e.pc(active_page,'failure-pc-visible')
                        except Exception:pass
                    raise
                finally:
                    for c in contexts:
                        try:c.close()
                        except Exception:pass
                    browser.close()
            e.phase('native_android_ui_acceptance_completed')
            required={'android:exported-apk-pinned','android:android-install','android:android-launch','android:android-login','android:phone-pc-bidirectional','android:phone-pc-offline','android:phone-pc-reconnect','android:android-unauthorized','android:android-update','android:android-second-venue'}
            actual={json.loads(line)['case_id'] for line in (e.root/'case-evidence.jsonl').read_text(encoding='utf-8').splitlines()}
            require(required.issubset(actual) and set(e.result['actual_verified_apk_ids'])==set(RECEIPT_NAMES),'Required actual Android case evidence incomplete')
            e.result['ui_completed']=True;e.write()
        except Exception as exc:
            e.result['failure']=type(exc).__name__
            if isinstance(exc,AssertionError):e.result['failure_reason']=str(exc)[:180]
            e.write()
            if android:
                try:android.snap('failure-android-visible')
                except Exception:pass
            raise RuntimeError('Final Android LAN UI acceptance failed: '+type(exc).__name__) from None
        finally:
            if android:
                try:android.stop()
                except Exception:
                    e.result['accepted']=False;e.result['evidence_error']='Actual Android frame evidence cleanup/encoding failed';e.write();raise
            if e.result.get('ui_completed') and e.result.get('android_frame_capture'):
                e.result['accepted']=True;e.write()
if __name__=='__main__':
    main(Path(sys.argv[1]).resolve())
