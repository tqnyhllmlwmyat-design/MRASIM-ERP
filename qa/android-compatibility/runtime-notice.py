"""Actual native old-WebView compatibility notice acceptance; no app/server API injection."""
import pathlib,sys,subprocess,time,xml.etree.ElementTree as ET,re,json
out=pathlib.Path('reports/lan-mobile');out.mkdir(parents=True,exist_ok=True)
pkg=pathlib.Path(sys.argv[1]).read_text().strip()
def adb(*args):return subprocess.check_output(['adb',*args],stderr=subprocess.STDOUT,text=True,timeout=35)
def dump():
    adb('shell','uiautomator','dump','/sdcard/mrasim-notice.xml')
    data=adb('shell','cat','/sdcard/mrasim-notice.xml')
    return data,list(ET.fromstring(data).iter('node'))
provider=adb('shell','dumpsys','webviewupdate')
(out/'webview-provider.txt').write_text(provider)
result={'accepted':False,'scope':'actual old Android emulator native compatibility guard test-only APK'}
try:
    adb('install','-r',str(pathlib.Path(sys.argv[1]).with_name('test.apk')))
    adb('shell','am','start','-W','-n',pkg+'/org.mrasim.app.MainActivity')
    title='يلزم تحديث محرك عرض مراسيم'
    def wait_notice(stage):
        end=time.monotonic()+30
        while time.monotonic()<end:
            try:
                raw,nodes=dump()
                (out/(stage+'.xml')).write_text(raw)
                terms=[n.get('text','')+' '+n.get('content-desc','') for n in nodes]
                if any(title in t for t in terms):
                    assert any('WebView' in t and '93' in t and 'أعد فتح' in t for t in terms),terms
                    (out/(stage+'.png')).write_bytes(subprocess.check_output(['adb','exec-out','screencap','-p']))
                    return nodes
            except (subprocess.CalledProcessError,ET.ParseError): pass
            time.sleep(1)
        raise AssertionError("Actual Arabic compatibility notice not visible")
    nodes=wait_notice('01-native-compatibility-notice')
    text=' '.join(n.get('text','') for n in nodes)
    major=re.search(r'الإصدار المكتشف:\s*([0-9]+)',text)
    assert major and 0<int(major.group(1))<93,text
    result['observed_major']=int(major.group(1))
    result['notice_visible']=True
    retry=next(n for n in nodes if n.get('text')=='إعادة المحاولة' and n.get('clickable')=='true')
    x,y,a,b=map(int,re.findall(r'\d+',retry.get('bounds')))
    adb('shell','input','tap',str((x+a)//2),str((y+b)//2))
    wait_notice('02-retry-same-actionable-notice')
    result.update(retry_preserves_notice=True,accepted=True)
    print('PASS actual native old-WebView notice and retry, engine major',result['observed_major'],flush=True)
finally:
    (out/'runtime-notice-result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    try:(out/'final-android.png').write_bytes(subprocess.check_output(['adb','exec-out','screencap','-p']))
    except Exception:pass
    try:(out/'android-errors.txt').write_text(adb('logcat','-d','-s','AndroidRuntime:E','chromium:E'))
    except Exception:pass
assert result['accepted']
