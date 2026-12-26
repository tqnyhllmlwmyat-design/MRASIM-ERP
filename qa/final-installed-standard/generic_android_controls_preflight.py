"""Disposable generic Android system UI preflight. NOT MRASIM/product acceptance."""
from pathlib import Path
import hashlib,ipaddress,os,re,shutil,subprocess,tempfile,time,zipfile,sys
import imageio_ffmpeg
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
os.environ['MRASIM_QA_FFMPEG']=imageio_ffmpeg.get_ffmpeg_exe()
from android_final_ui import Android,Evidence,require,run,sha
def sample_apk(sdk,temp):
    bt=sorted((sdk/'build-tools').glob('*/aapt2.exe'),reverse=True)[0].parent
    android=sorted((sdk/'platforms').glob('android-*/android.jar'),reverse=True)[0]
    manifest=temp/'AndroidManifest.xml';manifest.write_text('''<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.example.lanuisample" android:versionCode="1" android:versionName="1"><uses-sdk android:minSdkVersion="23" android:targetSdkVersion="34"/><application android:label="LAN UI Sample" android:allowBackup="false"><activity android:name=".SampleActivity" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>''',encoding='utf-8')
    java=temp/'SampleActivity.java';java.write_text('''package org.example.lanuisample;
import android.app.Activity;import android.os.Bundle;import android.webkit.WebView;
public class SampleActivity extends Activity {
 public void onCreate(Bundle b){super.onCreate(b);WebView w=new WebView(this);setContentView(w);w.loadDataWithBaseURL(null,"<html lang='ar' dir='rtl'><meta name='viewport' content='width=device-width'><body><h1>Generic Date QA</h1><label>تاريخ المناسبة<input type='date'></label><p><label>الفترة<select><option>أي فترة</option><option>مسائية</option></select></label></p></body></html>","text/html","UTF-8",null);}
}''',encoding='utf-8')
    cls=temp/'classes';cls.mkdir();dex=temp/'dex';dex.mkdir()
    raw=temp/'base.apk';aligned=temp/'aligned.apk';apk=temp/'lan-ui-sample.apk'
    run([bt/'aapt2.exe','link','-I',android,'--manifest',manifest,'-o',raw])
    run(['javac','-encoding','UTF-8','-source','8','-target','8','-classpath',android,'-d',cls,java])
    run([bt/'d8.bat','--min-api','23','--lib',android,'--output',dex,*cls.rglob('*.class')])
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
    with tempfile.TemporaryDirectory(prefix='generic-lan-ui-preflight-',ignore_cleanup_errors=True) as path:
        root=Path(path);e=Evidence(root);android=Android(sdk,root,e)
        try:
            sample=sample_apk(sdk,root);android.start(host)
            android.launch(sample)
            android.find('Generic Date QA',seconds=30)
            print('PASS generic visible Files/system package installer and launcher',flush=True)
            android.tap('تاريخ المناسبة',seconds=20)
            for node in android.nodes():
                if android.visible(node):print('DATE-PICKER-NODE',node.get('class'),android.desc(node),node.get('clickable'),flush=True)
            for _ in range(4):
                try:android.tap('Next month',seconds=8)
                except AssertionError:android.tap('الشهر التالي',seconds=8)
            candidates=[]
            for n in android.nodes():
                label=n.get('content-desc','');txt=n.get('text','')
                if android.visible(n) and n.get('clickable')=='true' and (txt in ('19','١٩') or re.search(r'(^19\s|[A-Za-z]+\s19(?:,|\s))',label)):candidates.append(n)
            require(len(candidates)==1,'Generic actual native date day selector mismatch')
            android.tap_node(candidates[0])
            try:android.tap('OK',exact=True,seconds=10)
            except AssertionError:android.tap('موافق',exact=True,seconds=10)
            android.tap('الفترة',seconds=15);android.tap('مسائية',exact=True,seconds=15)
            android.find('مسائية',seconds=15)
            print('PASS generic actual native date and select picker',flush=True)
            android.quick_airplane(True,host);android.quick_airplane(False,host)
            print('PASS actual visible Quick Settings airplane toggles change guest private route',flush=True)
        except Exception:
            try:
                print('VISIBLE GENERIC FAILURE NODES:',flush=True)
                for n in android.nodes():
                    if android.visible(n):print(n.get('class'),android.desc(n),n.get('clickable'),flush=True)
            except Exception:pass
            raise
        finally:
            # Actual generic frame and temporary key remain on discarded runner.
            android.stop()
if __name__=='__main__':main()
