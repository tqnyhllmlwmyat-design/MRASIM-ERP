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
    matches=re.findall(r'(?m)^(Signer #\d+|V[1-4](?:\.\d+)? Signer:)[ \t]+certificate SHA-256 digest:[ \t]*([a-fA-F0-9]{64})[ \t\r]*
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
        self.result['phases'].append({'name':key,'utc':utc()});self.write()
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
        self.frame_thread=None;self.stop_frames=threading.Event();self.ui_dumping=threading.Event();self.frames=[];self.os_wait_count=0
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
        flags=['-avd','mrasim_final_lan','-port','5554','-accel','on','-no-snapshot','-gpu','swiftshader_indirect','-noaudio','-no-boot-anim','-memory','3072','-cores','3','-no-metrics']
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
        # Ordinary visible Android launcher; no am start product shortcut.
        self.adb('shell','input','keyevent','3');time.sleep(1)
        self.adb('shell','input','swipe','520','2100','520','400','450');time.sleep(7)
        # Cold Windows-hosted launcher accessibility can take >40s before
        # the actual drawer icon becomes available. Do not swipe away from
        # the current visible icon while the drawer is still loading.
        try:self.tap(name,exact=True,seconds=75)
        except AssertionError:self.tap(name,seconds=60,scroll=True)
        if pkg:
            deadline=time.monotonic()+20
            while time.monotonic()<deadline:
                activities=self.adb('shell','dumpsys','activity','activities')
                if any(pkg+'/' in line for line in activities.splitlines() if re.search(r'topResumedActivity|mResumedActivity|ResumedActivity',line)):return
                window=self.adb('shell','dumpsys','window','windows')
                if any(pkg+'/' in line for line in window.splitlines() if 'mCurrentFocus' in line):return
                time.sleep(1)
            raise AssertionError('Visible launcher did not open exact installed activity')
    def choose_downloads(self):
        # The actual official Files app often starts directly in Downloads.
        # Its non-clickable toolbar/header is state evidence, not a button.
        time.sleep(8)
        nodes=self.nodes()
        if any(self.visible(n) and 'Files in Downloads' in self.desc(n) for n in nodes):return
        for nav in ('Show roots','Open navigation drawer','Menu','Navigation drawer'):
            try:self.tap(nav,seconds=12);break
            except AssertionError:continue
        else:raise AssertionError('Visible Files navigation drawer unavailable')
        self.tap('Downloads',exact=True,seconds=20)
        self.find('Files in Downloads',seconds=20)
    def launch(self,item,update=False):
        pkg=item['metadata']['package'];name=item['metadata']['name']
        guest='/sdcard/Download/'+item['apk'].name
        # Engineering transfer of the exact exported bytes only. Installation
        # and launch are accepted solely from actual visible Android controls.
        self.adb('push',str(item['apk']),guest,timeout=120)
        check=self.adb('shell','toybox','sha256sum',guest)
        require(check.split()[0].lower()==item['sha256'],'Transferred APK differs from actual UI export')
        self.launcher_open('Files')
        started=utc();self.choose_downloads()
        self.tap(item['apk'].stem,seconds=70,scroll=True)
        self.snap('installer-'+item['apk'].stem+'-opened')
        try:
            self.tap('Settings',exact=True,seconds=25)
            self.find('Install unknown apps',seconds=15)
            n=self.find('Allow from this source',seconds=15)
            self.tap_node(n)
            self.snap('installer-'+item['apk'].stem+'-source-permission')
            self.adb('shell','input','keyevent','4')
        except AssertionError:pass
        # System confirmation is always required. An already-installed package
        # may say Update or Install depending on Android Package Installer UI.
        labels=('Update','Install') if update else ('Install',)
        for label in labels:
            try:self.tap(label,exact=True,seconds=35);break
            except AssertionError:continue
        else:raise AssertionError('Visible Android system install/update confirmation unavailable')
        self.find('App installed',seconds=90)
        self.snap('installer-'+item['apk'].stem+'-installed')
        self.tap('Done',exact=True,seconds=30)
        info=self.adb('shell','dumpsys','package',pkg)
        require(re.search(r'\bversionCode='+str(item['version'])+r'\b',info),'Installed package version differs from exported APK')
        self.e.check('visible_android_system_install_'+item['apk'].stem,{'package':pkg,'version':item['version'],'sha256':item['sha256']})
        self.e.result['actual_verified_apk_ids'].append(item['apk'].stem);self.e.write()
        self.e.case('android:android-install' if item['apk'].stem=='venue-a-first' else 'android:'+item['apk'].stem+'-install',started,'installer-'+item['apk'].stem+'-opened.png','installer-'+item['apk'].stem+'-installed.png',['Files Downloads exact APK','system install/update confirmation','App installed'],'adb_visible_tap')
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
                        if any(re.fullmatch(r"Process system isn['’]t responding",x,re.I) for x in labels):
                            wait=[n for n in nodes if self.visible(n) and self.desc(n)=='Wait' and n.get('clickable')=='true']
                            require(len(wait)==1 and self.os_wait_count<3,'Actual Android system remains unresponsive')
                            self.os_wait_count+=1
                            self.snap('android-system-anr-wait-'+str(self.os_wait_count))
                            self.e.result.setdefault('system_ui_wait_events',[]).append({'utc':utc(),'reason':'Exact Android OS process system ANR; visible Wait only'})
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
            self.find(hall,seconds=50,scroll=True);self.snap('01-android-venue-a-visible')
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
    page.goto(base+'#/login?mode=customer')
    page.locator('a[href^="#/signup"]:visible').first.click()
    f=page.locator('form[data-p-form=signup]')
    for k,v in [('display_name',name),('email',email),('phone',phone),('password',password)]:f.locator('[name='+k+']').fill(v)
    f.locator('[type=submit]').click()
    page.locator('a[href="#/client-bookings"]:visible').first.wait_for(timeout=25000)
def owner_login(page,base,password):
    page.goto(base+'#/login?mode=staff')
    f=page.locator('form[data-p-form=login]')
    f.locator('input[name=email]').fill('qaowner');f.locator('input[name=password]').fill(password)
    f.locator('button[type=submit]').click()
    page.locator('.erp-shell').wait_for(timeout=30000)
def visible_link(page,href):
    loc=page.locator('a[href="'+href+'"]:visible').first;loc.wait_for(timeout=12000);loc.click()
def owner_create_linked(page,email,target,hall_name,days):
    # Select account through actual visible account-selection route and row,
    # no arbitrary client ID submitted behind the form.
    visible_link(page,'#/booking-new')
    page.get_by_text('اختيار حساب عميل',exact=True).click()
    row=page.locator('tr').filter(has_text=email);require(row.count()==1,'Exact visible account row unavailable')
    row.get_by_text('تسجيل طلب له',exact=True).click()
    f=page.locator('form[data-erp-submit="booking-save"]')
    f.wait_for()
    option=f.locator('select[name=resource_id] option[value="'+target+'"]')
    require(option.count()==1 and hall_name in option.inner_text(),'Wrong hall in visible booking form')
    f.locator('select[name=resource_id]').select_option(target)
    f.locator('select[name=event_type]').select_option('WEDDING')
    day=(datetime.now()+timedelta(days=days)).strftime('%Y-%m-%d')
    f.locator('[name=start]').fill(day+'T16:00');f.locator('[name=end]').fill(day+'T20:00')
    f.locator('[name=expected_guests]').fill('30');f.locator('[name=note]').fill('Final LAN visible booking')
    require(f.locator('[name=email]').input_value()==email,'Visible selected customer is not exact account')
    f.locator('button[name=mode][value=draft]').click()
    page.wait_for_url('**/#/booking/*',timeout=30000)
    page.get_by_text('مسودة',exact=True).first.wait_for(timeout=20000)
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
            android=Android(sdk,Path(tempdir),e);android.start(a['ip'])
            base='http://127.0.0.1:43789/'
            halls=['قاعة الياسمين التجريبية','قاعة الورد التجريبية']
            with sync_playwright() as p:
                browser=p.chromium.launch(channel='msedge',headless=False,args=['--window-size=1380,1000'])
                contexts=[browser.new_context(viewport={'width':1280,'height':850}) for _ in range(3)]
                owner,one,two=[c.new_page() for c in contexts]
                try:
                    owner.bring_to_front();owner_login(owner,base,ownerpw)
                    publish_hall(owner,a['metadata']['targetId'],halls[0]);publish_hall(owner,b['metadata']['targetId'],halls[1])
                    e.pc(owner,'00-pc-visible-hall-publication')
                    for page,email,n,phone in [(one,emails[0],'LAN Client Alpha','+967777'+str(100000+secrets.randbelow(900000))),
                                               (two,emails[1],'LAN Client Beta','+967778'+str(100000+secrets.randbelow(900000)))]:
                        page.bring_to_front();customer_signup(page,base,n,email,phone,passwd)
                    owner.bring_to_front();owner.reload();owner.locator('.erp-shell').wait_for()
                    own_url,ref=owner_create_linked(owner,emails[0],a['metadata']['targetId'],halls[0],110)
                    e.pc(owner,'01-pc-owner-created-client-draft')
                    other_url,other_ref=owner_create_linked(owner,emails[1],a['metadata']['targetId'],halls[0],111)
                    require(ref!=other_ref,'Distinct visible references required');e.pc(owner,'02-pc-owner-created-foreign-draft')
                    e.check('pc_owner_created_two_exact_linked_drafts',{'own_reference':ref,'foreign_reference':other_ref})
                    # Distinct authorized PC customer shows its own record, then
                    # rejects actual other customer's visible record URL.
                    one.reload();two.reload()
                    own_customer_url=customer_booking_url(one,ref);foreign_customer_url=customer_booking_url(two,other_ref)
                    one.bring_to_front();one.goto(foreign_customer_url)
                    one.get_by_text('السجل غير متاح',exact=True).wait_for(timeout=25000)
                    require(other_ref not in one.locator('#app').inner_text() and one.locator('[data-p-action=booking-cancel]:visible').count()==0,'Foreign booking leaked in visible customer UI')
                    e.pc(one,'03-pc-customer-foreign-denied');e.check('pc_foreign_booking_ui_denied')
                    one.goto(own_customer_url)
                    e.phase('native_exact_exported_apk_a_first')
                    android.launch(a)
                    e.case('android:exported-apk-pinned',pin_started,'installer-venue-a-first-opened.png','installer-venue-a-first-installed.png',['exact visible export bytes and native receipt','actual trusted TLS leaf/SAN','system install exact APK'],'adb_visible_tap')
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
                    owner.bring_to_front();owner.goto(own_url)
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
                    offline_started=utc();one.bring_to_front();before_refs=customer_refs(one,base)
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
                    owner.bring_to_front();owner_portal_toggle(owner,False);e.pc(owner,'17-pc-owner-customer-portal-disabled')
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
                    second_started=utc();android.launch(b);android.find(halls[1],seconds=60,scroll=True)
                    android.snap('10-android-distinct-venue-b')
                    packages=android.adb('shell','pm','list','packages')
                    require('package:'+a['metadata']['package'] in packages and 'package:'+b['metadata']['package'] in packages,'Both distinct APK packages not installed')
                    e.check('actual_distinct_venue_b_package_and_hall')
                    e.case('android:android-second-venue',second_started,'09-android-update-same-venue-and-booking.png','10-android-distinct-venue-b.png',['visible Files separate package install','launcher icon separate venue','actual venue B hall and both packages installed'],'adb_visible_tap')
                finally:
                    for c in contexts:c.close()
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
,output)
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
        signers=re.findall(r'Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})',signing)
        require(m and len(signers)==1,'Cannot independently verify actual signed APK')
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
        self.result['phases'].append({'name':key,'utc':utc()});self.write()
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
        self.frame_thread=None;self.stop_frames=threading.Event();self.ui_dumping=threading.Event();self.frames=[];self.os_wait_count=0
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
        flags=['-avd','mrasim_final_lan','-port','5554','-accel','on','-no-snapshot','-gpu','swiftshader_indirect','-noaudio','-no-boot-anim','-memory','3072','-cores','3','-no-metrics']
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
        # Ordinary visible Android launcher; no am start product shortcut.
        self.adb('shell','input','keyevent','3');time.sleep(1)
        self.adb('shell','input','swipe','520','2100','520','400','450');time.sleep(7)
        # Cold Windows-hosted launcher accessibility can take >40s before
        # the actual drawer icon becomes available. Do not swipe away from
        # the current visible icon while the drawer is still loading.
        try:self.tap(name,exact=True,seconds=75)
        except AssertionError:self.tap(name,seconds=60,scroll=True)
        if pkg:
            deadline=time.monotonic()+20
            while time.monotonic()<deadline:
                activities=self.adb('shell','dumpsys','activity','activities')
                if any(pkg+'/' in line for line in activities.splitlines() if re.search(r'topResumedActivity|mResumedActivity|ResumedActivity',line)):return
                window=self.adb('shell','dumpsys','window','windows')
                if any(pkg+'/' in line for line in window.splitlines() if 'mCurrentFocus' in line):return
                time.sleep(1)
            raise AssertionError('Visible launcher did not open exact installed activity')
    def choose_downloads(self):
        # The actual official Files app often starts directly in Downloads.
        # Its non-clickable toolbar/header is state evidence, not a button.
        time.sleep(8)
        nodes=self.nodes()
        if any(self.visible(n) and 'Files in Downloads' in self.desc(n) for n in nodes):return
        for nav in ('Show roots','Open navigation drawer','Menu','Navigation drawer'):
            try:self.tap(nav,seconds=12);break
            except AssertionError:continue
        else:raise AssertionError('Visible Files navigation drawer unavailable')
        self.tap('Downloads',exact=True,seconds=20)
        self.find('Files in Downloads',seconds=20)
    def launch(self,item,update=False):
        pkg=item['metadata']['package'];name=item['metadata']['name']
        guest='/sdcard/Download/'+item['apk'].name
        # Engineering transfer of the exact exported bytes only. Installation
        # and launch are accepted solely from actual visible Android controls.
        self.adb('push',str(item['apk']),guest,timeout=120)
        check=self.adb('shell','toybox','sha256sum',guest)
        require(check.split()[0].lower()==item['sha256'],'Transferred APK differs from actual UI export')
        self.launcher_open('Files')
        started=utc();self.choose_downloads()
        self.tap(item['apk'].stem,seconds=70,scroll=True)
        self.snap('installer-'+item['apk'].stem+'-opened')
        try:
            self.tap('Settings',exact=True,seconds=25)
            self.find('Install unknown apps',seconds=15)
            n=self.find('Allow from this source',seconds=15)
            self.tap_node(n)
            self.snap('installer-'+item['apk'].stem+'-source-permission')
            self.adb('shell','input','keyevent','4')
        except AssertionError:pass
        # System confirmation is always required. An already-installed package
        # may say Update or Install depending on Android Package Installer UI.
        labels=('Update','Install') if update else ('Install',)
        for label in labels:
            try:self.tap(label,exact=True,seconds=35);break
            except AssertionError:continue
        else:raise AssertionError('Visible Android system install/update confirmation unavailable')
        self.find('App installed',seconds=90)
        self.snap('installer-'+item['apk'].stem+'-installed')
        self.tap('Done',exact=True,seconds=30)
        info=self.adb('shell','dumpsys','package',pkg)
        require(re.search(r'\bversionCode='+str(item['version'])+r'\b',info),'Installed package version differs from exported APK')
        self.e.check('visible_android_system_install_'+item['apk'].stem,{'package':pkg,'version':item['version'],'sha256':item['sha256']})
        self.e.result['actual_verified_apk_ids'].append(item['apk'].stem);self.e.write()
        self.e.case('android:android-install' if item['apk'].stem=='venue-a-first' else 'android:'+item['apk'].stem+'-install',started,'installer-'+item['apk'].stem+'-opened.png','installer-'+item['apk'].stem+'-installed.png',['Files Downloads exact APK','system install/update confirmation','App installed'],'adb_visible_tap')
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
                        if any(re.fullmatch(r"Process system isn['’]t responding",x,re.I) for x in labels):
                            wait=[n for n in nodes if self.visible(n) and self.desc(n)=='Wait' and n.get('clickable')=='true']
                            require(len(wait)==1 and self.os_wait_count<3,'Actual Android system remains unresponsive')
                            self.os_wait_count+=1
                            self.snap('android-system-anr-wait-'+str(self.os_wait_count))
                            self.e.result.setdefault('system_ui_wait_events',[]).append({'utc':utc(),'reason':'Exact Android OS process system ANR; visible Wait only'})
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
            self.find(hall,seconds=50,scroll=True);self.snap('01-android-venue-a-visible')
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
    page.goto(base+'#/login?mode=customer')
    page.locator('a[href^="#/signup"]:visible').first.click()
    f=page.locator('form[data-p-form=signup]')
    for k,v in [('display_name',name),('email',email),('phone',phone),('password',password)]:f.locator('[name='+k+']').fill(v)
    f.locator('[type=submit]').click()
    page.locator('a[href="#/client-bookings"]:visible').first.wait_for(timeout=25000)
def owner_login(page,base,password):
    page.goto(base+'#/login?mode=staff')
    f=page.locator('form[data-p-form=login]')
    f.locator('input[name=email]').fill('qaowner');f.locator('input[name=password]').fill(password)
    f.locator('button[type=submit]').click()
    page.locator('.erp-shell').wait_for(timeout=30000)
def visible_link(page,href):
    loc=page.locator('a[href="'+href+'"]:visible').first;loc.wait_for(timeout=12000);loc.click()
def owner_create_linked(page,email,target,hall_name,days):
    # Select account through actual visible account-selection route and row,
    # no arbitrary client ID submitted behind the form.
    visible_link(page,'#/booking-new')
    page.get_by_text('اختيار حساب عميل',exact=True).click()
    row=page.locator('tr').filter(has_text=email);require(row.count()==1,'Exact visible account row unavailable')
    row.get_by_text('تسجيل طلب له',exact=True).click()
    f=page.locator('form[data-erp-submit="booking-save"]')
    f.wait_for()
    option=f.locator('select[name=resource_id] option[value="'+target+'"]')
    require(option.count()==1 and hall_name in option.inner_text(),'Wrong hall in visible booking form')
    f.locator('select[name=resource_id]').select_option(target)
    f.locator('select[name=event_type]').select_option('WEDDING')
    day=(datetime.now()+timedelta(days=days)).strftime('%Y-%m-%d')
    f.locator('[name=start]').fill(day+'T16:00');f.locator('[name=end]').fill(day+'T20:00')
    f.locator('[name=expected_guests]').fill('30');f.locator('[name=note]').fill('Final LAN visible booking')
    require(f.locator('[name=email]').input_value()==email,'Visible selected customer is not exact account')
    f.locator('button[name=mode][value=draft]').click()
    page.wait_for_url('**/#/booking/*',timeout=30000)
    page.get_by_text('مسودة',exact=True).first.wait_for(timeout=20000)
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
            android=Android(sdk,Path(tempdir),e);android.start(a['ip'])
            base='http://127.0.0.1:43789/'
            halls=['قاعة الياسمين التجريبية','قاعة الورد التجريبية']
            with sync_playwright() as p:
                browser=p.chromium.launch(channel='msedge',headless=False,args=['--window-size=1380,1000'])
                contexts=[browser.new_context(viewport={'width':1280,'height':850}) for _ in range(3)]
                owner,one,two=[c.new_page() for c in contexts]
                try:
                    owner.bring_to_front();owner_login(owner,base,ownerpw)
                    publish_hall(owner,a['metadata']['targetId'],halls[0]);publish_hall(owner,b['metadata']['targetId'],halls[1])
                    e.pc(owner,'00-pc-visible-hall-publication')
                    for page,email,n,phone in [(one,emails[0],'LAN Client Alpha','+967777'+str(100000+secrets.randbelow(900000))),
                                               (two,emails[1],'LAN Client Beta','+967778'+str(100000+secrets.randbelow(900000)))]:
                        page.bring_to_front();customer_signup(page,base,n,email,phone,passwd)
                    owner.bring_to_front();owner.reload();owner.locator('.erp-shell').wait_for()
                    own_url,ref=owner_create_linked(owner,emails[0],a['metadata']['targetId'],halls[0],110)
                    e.pc(owner,'01-pc-owner-created-client-draft')
                    other_url,other_ref=owner_create_linked(owner,emails[1],a['metadata']['targetId'],halls[0],111)
                    require(ref!=other_ref,'Distinct visible references required');e.pc(owner,'02-pc-owner-created-foreign-draft')
                    e.check('pc_owner_created_two_exact_linked_drafts',{'own_reference':ref,'foreign_reference':other_ref})
                    # Distinct authorized PC customer shows its own record, then
                    # rejects actual other customer's visible record URL.
                    one.reload();two.reload()
                    own_customer_url=customer_booking_url(one,ref);foreign_customer_url=customer_booking_url(two,other_ref)
                    one.bring_to_front();one.goto(foreign_customer_url)
                    one.get_by_text('السجل غير متاح',exact=True).wait_for(timeout=25000)
                    require(other_ref not in one.locator('#app').inner_text() and one.locator('[data-p-action=booking-cancel]:visible').count()==0,'Foreign booking leaked in visible customer UI')
                    e.pc(one,'03-pc-customer-foreign-denied');e.check('pc_foreign_booking_ui_denied')
                    one.goto(own_customer_url)
                    e.phase('native_exact_exported_apk_a_first')
                    android.launch(a)
                    e.case('android:exported-apk-pinned',pin_started,'installer-venue-a-first-opened.png','installer-venue-a-first-installed.png',['exact visible export bytes and native receipt','actual trusted TLS leaf/SAN','system install exact APK'],'adb_visible_tap')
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
                    owner.bring_to_front();owner.goto(own_url)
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
                    offline_started=utc();one.bring_to_front();before_refs=customer_refs(one,base)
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
                    owner.bring_to_front();owner_portal_toggle(owner,False);e.pc(owner,'17-pc-owner-customer-portal-disabled')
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
                    second_started=utc();android.launch(b);android.find(halls[1],seconds=60,scroll=True)
                    android.snap('10-android-distinct-venue-b')
                    packages=android.adb('shell','pm','list','packages')
                    require('package:'+a['metadata']['package'] in packages and 'package:'+b['metadata']['package'] in packages,'Both distinct APK packages not installed')
                    e.check('actual_distinct_venue_b_package_and_hall')
                    e.case('android:android-second-venue',second_started,'09-android-update-same-venue-and-booking.png','10-android-distinct-venue-b.png',['visible Files separate package install','launcher icon separate venue','actual venue B hall and both packages installed'],'adb_visible_tap')
                finally:
                    for c in contexts:c.close()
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
