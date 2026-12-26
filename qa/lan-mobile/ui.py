"""Visible Chromium plus native Android UIAutomator actions; no direct API transactions."""
from pathlib import Path
from datetime import datetime,timedelta
import subprocess,sys,json,re,time,xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright

out=Path('reports/lan-mobile')
base='https://127.0.0.1:43790/'
pkg=Path(sys.argv[1]).read_text().strip()
result={'scope':'unchanged Build39 native source compiled into a test-only APK; SQLite demo fixture, not Windows export; isolated virtual LAN','accepted':False,'checks':{}}
def write():
    (out/'ui-result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
def check(k):
    result['checks'][k]=True;write();print('PASS '+k,flush=True)
def adb(*args):
    return subprocess.check_output(['adb',*args],stderr=subprocess.STDOUT,text=True,timeout=35)
def screenshot(stage):
    (out/(stage+'.png')).write_bytes(subprocess.check_output(['adb','exec-out','screencap','-p'],timeout=20))
def ui(label=None):
    adb('shell','uiautomator','dump','/sdcard/mrasim-ui.xml')
    xml=adb('shell','cat','/sdcard/mrasim-ui.xml')
    if label:
        (out/(label+'.xml')).write_text(xml)
    return list(ET.fromstring(xml).iter('node'))
def desc(n):
    return (n.get('text','')+' '+n.get('content-desc','')).strip()
def bounds(n):
    t=[int(x) for x in re.findall(r'\d+',n.get('bounds',''))]
    return t if len(t)==4 else [0,0,0,0]
def point(n):
    x,y,a,b=bounds(n);return str((x+a)//2),str((y+b)//2)
def tap_node(n):
    adb('shell','input','tap',*point(n));time.sleep(.7)
def find(label,seconds=25,exact=False,scroll=False):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            nodes=ui()
            matches=[n for n in nodes if n.get('enabled')=='true' and bounds(n)[2]>bounds(n)[0] and (desc(n)==label if exact else label in desc(n))]
            if matches:
                # Prefer actual actionable control, then the smallest labelled visible node.
                matches.sort(key=lambda n:(n.get('class')!='android.widget.Button',n.get('clickable')!='true',(bounds(n)[2]-bounds(n)[0])*(bounds(n)[3]-bounds(n)[1])))
                return matches[0]
            if scroll:
                adb('shell','input','swipe','500','1450','500','750','450')
        except (subprocess.SubprocessError,ET.ParseError): pass
        time.sleep(.8)
    raise AssertionError('Android visible control not found: '+label)
def tap(label,**kw):tap_node(find(label,**kw))
def search_field():
    try:return find('رقم الحجز أو اسم القاعة',seconds=6)
    except AssertionError:
        assert any('حجوزاتي' in desc(n) for n in ui()), 'Not on bookings list'
        edits=[n for n in ui() if n.get('class')=='android.widget.EditText' and bounds(n)[2]>bounds(n)[0]]
        assert len(edits)==1, 'Expected one visible bookings search field'
        return edits[0]
def screenshot_pc(page,stage):page.screenshot(path=str(out/(stage+'.png')),full_page=True)
def create_booking(page,days):
    page.locator('a[href="#/client-request"]:visible').first.click()
    f=page.locator('form[data-p-form="booking-request"]')
    f.wait_for()
    options=f.locator('select[name=resource_id] option').all()
    hall=next(o.get_attribute('value') for o in options if o.get_attribute('value'))
    f.locator('select[name=resource_id]').select_option(hall)
    f.locator('select[name=event_type]').select_option('WEDDING')
    day=(datetime.now()+timedelta(days=days)).strftime('%Y-%m-%d')
    f.locator('[name=start]').fill(day+'T16:00')
    f.locator('[name=end]').fill(day+'T20:00')
    f.locator('[name=expected_guests]').fill('30')
    f.locator('[name=note]').fill('LAN synthetic visible booking')
    f.locator('[data-mode=draft]').click()
    page.wait_for_url('**/#/client-booking/*',timeout=25000)
    page.get_by_text('رقم الحجز',exact=True).wait_for()
    text=page.locator('#app').inner_text()
    ref=re.search(r'MR-[A-F0-9]{12}',text)
    assert ref,'No visible created booking reference'
    return page.url,ref.group()
def login(page,user,password):
    page.goto(base+'#/login?mode=customer')
    f=page.locator('form[data-p-form=login]')
    f.locator('input[name=email]').fill(user);f.locator('input[name=password]').fill(password)
    f.locator('button[type=submit]').click()
    page.locator('a[href="#/client-bookings"]:visible').first.wait_for(timeout=25000)
def do_test(p):
    browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(ignore_https_errors=True,viewport={'width':1280,'height':960},record_video_dir=str(out/'pc-video'))
    other_ctx=browser.new_context(ignore_https_errors=True,viewport={'width':1280,'height':960})
    page=ctx.new_page();other=other_ctx.new_page()
    try:
        login(page,'client@mrasim.test','Mrasim-demo-2026!')
        own_url,own_ref=create_booking(page,45);screenshot_pc(page,'01-pc-created-draft')
        result['reference']=own_ref;check('pc_visible_booking_created')
        other.goto(base+'#/login?mode=customer')
        other.locator('a[href^="#/signup"]:visible').first.click()
        f=other.locator('form[data-p-form=signup]')
        for n,v in [('display_name','LAN Other Customer'),('email','lanother@mrasim.test'),('phone','+967777112234'),('password','LanOther-2026!')]:
            f.locator('[name='+n+']').fill(v)
        f.locator('[type=submit]').click()
        other.locator('a[href="#/client-bookings"]:visible').first.wait_for(timeout=25000)
        other_url,other_ref=create_booking(other,46);screenshot_pc(other,'02-other-created-draft')
        assert own_ref!=other_ref
        # Attempt the actual previously visible URL as the distinct logged-in customer.
        page.goto(other_url);page.get_by_text('السجل غير متاح',exact=True).wait_for(timeout=25000)
        assert other_ref not in page.locator('#app').inner_text()
        assert page.locator('[data-p-action=booking-cancel]:visible').count()==0
        screenshot_pc(page,'03-pc-foreign-scope-denied');check('pc_foreign_booking_ui_denied')
        page.goto(own_url);page.get_by_text('رقم الحجز',exact=True).wait_for()
        adb('shell','am','start','-W','-n',pkg+'/org.mrasim.app.MainActivity')
        assert pkg in adb('shell','dumpsys','activity','activities')
        # Product native WebView remains debugging-disabled. Only actual visible controls.
        # Native ORG package opens staff login by default, unlike public browser home.
        # API35 XML proved the real login screen and demo control already visible.
        # Permit a bounded read-only reconnect after bringing the visible app
        # foreground again. Never retry a business mutation after ambiguity.
        try:find('حسابات التجربة',seconds=18)
        except AssertionError:
            nodes=ui('android-initial-surface')
            if any('تعذر الاتصال بالخادم' in desc(n) for n in nodes):
                screenshot('android-initial-offline')
                adb('shell','input','keyevent','3')
                adb('shell','am','start','-W','-n',pkg+'/org.mrasim.app.MainActivity')
                find('حسابات التجربة',seconds=35)
            else:
                try:tap('حسابي',seconds=15)
                except AssertionError:
                    tap('القائمة',seconds=15);tap('تسجيل الدخول',seconds=15)
        tap('حسابات التجربة',seconds=30,scroll=True);tap('العميل',exact=True,seconds=25,scroll=True)
        tap('تسجيل الدخول',exact=True,seconds=20,scroll=True)
        tap('حجوزاتي',seconds=40)
        screenshot('04-android-bookings')
        # Search from the visible field if the new reference isn't in the current viewport.
        try: n=find(own_ref,seconds=8)
        except AssertionError:
            n=search_field();tap_node(n)
            adb('shell','input','text',own_ref);adb('shell','input','keyevent','4')
            tap('بحث',exact=True,seconds=20);n=find(own_ref,seconds=20)
        tap_node(n);find('رقم الحجز',seconds=25)
        find(own_ref,seconds=15,scroll=True)
        screenshot('05-android-pc-draft-visible');check('android_saw_same_pc_booking')
        # Edit existing booking using actual UI cancellation on native runtime.
        tap('إلغاء الطلب',seconds=25,scroll=True)
        end=time.monotonic()+25
        while True:
            nodes=ui()
            edits=[n for n in nodes if n.get('class')=='android.widget.EditText' and bounds(n)[2]>bounds(n)[0]]
            if edits:break
            if time.monotonic()>end:raise AssertionError('Cancellation reason editor not visible')
            time.sleep(1)
        tap_node(edits[0]);adb('shell','input','text','LAN-Mobile-Cancel')
        adb('shell','input','keyevent','4')
        tap('تأكيد الإلغاء',exact=True,seconds=25,scroll=True)
        find('ملغى',seconds=30,scroll=True)
        screenshot('06-android-cancelled');check('android_visible_cancellation')
        page.reload();page.get_by_text('ملغى',exact=True).first.wait_for(timeout=25000)
        assert own_ref in page.locator('#app').inner_text()
        screenshot_pc(page,'07-pc-sees-android-cancelled');check('pc_observed_same_android_cancellation')
        other.reload();other.get_by_text('مسودة',exact=True).first.wait_for(timeout=25000)
        assert other_ref in other.locator('#app').inner_text()
        screenshot_pc(other,'08-other-booking-unchanged');check('foreign_booking_unchanged')
        # Native user's visible search cannot expose the other customer's unique reference.
        tap('حجوزاتي',seconds=25)
        n=search_field();tap_node(n)
        adb('shell','input','text',other_ref);adb('shell','input','keyevent','4')
        tap('بحث',exact=True,seconds=20)
        find('لا توجد حجوزات تطابق البحث',seconds=25)
        screenshot('09-android-other-search-empty');check('android_foreign_reference_search_empty')
        result['accepted']=all(result['checks'].values()) and len(result['checks'])==7
        write()
    except Exception as e:
        result['failure']=str(e);write()
        try:screenshot('failure-android');ui('failure-android')
        except Exception:pass
        try:screenshot_pc(page,'failure-pc')
        except Exception:pass
        raise
    finally:
        ctx.close();other_ctx.close();browser.close()
write()
with sync_playwright() as p:do_test(p)
assert result['accepted'],result
