"""Disposable generic Android system UI preflight. NOT MRASIM/product acceptance."""
from pathlib import Path
import hashlib,ipaddress,os,re,shutil,subprocess,tempfile,time,zipfile,sys
import imageio_ffmpeg,threading,http.server
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
os.environ['MRASIM_QA_FFMPEG']=imageio_ffmpeg.get_ffmpeg_exe()
from android_final_ui import Android,Evidence,require,run,sha,sdk_manager
def sample_apk(sdk,temp,host):
    bt=sdk/'build-tools'/'34.0.0';android=sdk/'platforms'/'android-34'/'android.jar'
    if not (bt/'d8.bat').is_file() or not android.is_file():
        mgr=sdk_manager(sdk)
        subprocess.run([str(mgr),'--sdk_root='+str(sdk),'--licenses'],input=b'y\n'*30,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=120)
        run([mgr,'--sdk_root='+str(sdk),'--install','build-tools;34.0.0','platforms;android-34'],timeout=300)
    require((bt/'d8.bat').is_file() and android.is_file(),'Pinned Android SDK34 fixture tools unavailable')
    print('Generic toolchain pinned: JDK17 / Android build-tools34.0.0 / API34',flush=True)
    manifest=temp/'AndroidManifest.xml';manifest.write_text('''<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.example.lanuisample" android:versionCode="1" android:versionName="1"><uses-permission android:name="android.permission.INTERNET"/><uses-sdk android:minSdkVersion="23" android:targetSdkVersion="34"/><application android:label="LAN UI Sample" android:allowBackup="false" android:usesCleartextTraffic="true"><activity android:name=".SampleActivity" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>''',encoding='utf-8')
    java=temp/'SampleActivity.java';java.write_text('''package org.example.lanuisample;
import android.app.Activity;import android.os.Bundle;import android.webkit.WebView;
public class SampleActivity extends Activity {
 public void onCreate(Bundle b){super.onCreate(b);WebView w=new WebView(this);setContentView(w);w.getSettings().setJavaScriptEnabled(true);w.loadUrl("http://HOST_PLACEHOLDER:43790/");}
}'''.replace('HOST_PLACEHOLDER',host),encoding='utf-8')
    cls=temp/'classes';cls.mkdir();dex=temp/'dex';dex.mkdir()
    raw=temp/'base.apk';aligned=temp/'aligned.apk';apk=temp/'lan-ui-sample.apk'
    run([bt/'aapt2.exe','link','-I',android,'--manifest',manifest,'-o',raw])
    run(['javac','-encoding','UTF-8','-source','8','-target','8','-classpath',android,'-d',cls,java])
    result=subprocess.run([str(bt/'d8.bat'),'--min-api','23','--lib',str(android),'--output',str(dex),*map(str,cls.rglob('*.class'))],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=90)
    if result.returncode:
        # Synthetic fixture only; no product or private data. Emit only
        # diagnostic category lines and restrict length.
        for line in result.stdout.decode('utf-8',errors='replace').splitlines():
            if re.search(r'error|exception|requires|unsupported|java version',line,re.I):print('Generic D8: '+line[:300],flush=True)
        raise RuntimeError('Pinned generic D8 compilation failed')
    with zipfile.ZipFile(raw,'a',compression=zipfile.ZIP_DEFLATED) as z:
        for p in dex.glob('classes*.dex'):z.write(p,p.name)
    run([bt/'zipalign.exe','-f','4',raw,aligned])
    key=temp/'synthetic-preflight.p12'
    run(['keytool','-genkeypair','-alias','fixture','-keyalg','RSA','-keysize','2048','-validity','2','-storetype','PKCS12','-keystore',key,'-storepass','Generic-QA-Only-123!','-dname','CN=Generic disposable QA only','-noprompt'])
    run([bt/'apksigner.bat','sign','--ks',key,'--ks-key-alias','fixture','--ks-pass','pass:Generic-QA-Only-123!','--out',apk,aligned])
    run([bt/'apksigner.bat','verify',apk])
    return {'apk':apk,'metadata':{'package':'org.example.lanuisample','name':'LAN UI Sample'},'version':1,'sha256':sha(apk)}
def main():
    sdk=Path(os.environ.get('ANDROID_SDK_ROOT') or os.environ['ANDROID_HOME'])
    host=run(['powershell','-NoProfile','-Command',r"Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred | Where-Object {!$_.SkipAsSource -and $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'} | Select-Object -First 1 -ExpandProperty IPAddress"]).strip()
    require(ipaddress.ip_address(host).is_private,'Host private IPv4 missing')
    body=("<html lang='ar' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><body>"
          "<h1>Generic Date QA</h1><button onclick=\"this.innerText='Visible Generic LAN Action Done'\">حسابي</button>"
          "<label>تاريخ المناسبة<input type='date'></label></body></html>").encode('utf-8')
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        def log_message(self,*args):pass
    server=http.server.ThreadingHTTPServer((host,43790),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with tempfile.TemporaryDirectory(prefix='generic-lan-ui-stability-',ignore_cleanup_errors=True) as path:
        root=Path(path);e=Evidence(root);android=Android(sdk,root,e)
        sample=sample_apk(sdk,root,host)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=False,args=['--no-first-run'])
            page=browser.new_page();page.goto('http://'+host+':43790/')
            require(page.get_by_text('Generic Date QA',exact=True).is_visible(),'Actual PC generic server UI unavailable')
            # Representative live visible Windows capture load concurrent
            # with the actual emulator and Edge client; no MRASIM package.
            command=[imageio_ffmpeg.get_ffmpeg_exe(),'-hide_banner','-loglevel','error','-f','gdigrab','-framerate','10','-i','desktop','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-t','900',str(root/'generic-host.mkv')]
            capture=subprocess.Popen(command,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            try:
                time.sleep(3);require(capture.poll() is None,'Representative Windows desktop capture unavailable')
                android.start(host)
                android.launch(sample)
                android.wait_interactive_portal('Generic Date QA')
                android.tap('حسابي',exact=True,seconds=20)
                android.find('Visible Generic LAN Action Done',seconds=40)
                print('PASS generic exact APK system Files install, actual launcher and interactive WebView private LAN under Windows capture',flush=True)
                android.quick_airplane(True,host);android.quick_airplane(False,host)
                android.launcher_open(sample['metadata']['name'],sample['metadata']['package'])
                android.find('Visible Generic LAN Action Done',seconds=40)
                print('PASS generic visible Settings offline/reconnect and actual exact launcher resumes',flush=True)
            except Exception:
                try:
                    print('VISIBLE GENERIC FAILURE NODES:',flush=True)
                    for n in android.nodes():
                        if android.visible(n):print(n.get('class'),android.desc(n),n.get('clickable'),flush=True)
                except Exception:pass
                raise
            finally:
                android.stop()
                capture.terminate()
                try:capture.wait(timeout=15)
                except subprocess.TimeoutExpired:capture.kill()
                browser.close()
    server.shutdown()
if __name__=='__main__':main()
