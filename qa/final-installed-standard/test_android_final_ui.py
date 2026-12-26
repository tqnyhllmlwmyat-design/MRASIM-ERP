"""Static/metadata unit checks only. Does not build or exercise an APK."""
import importlib.util,json,base64,tempfile,unittest,zipfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('android_final_ui',Path(__file__).with_name('android_final_ui.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class PublicMetadataContract(unittest.TestCase):
    def fixture(self,root,**changes):
        v=dict(endpoint='https://10.1.0.33:43790/',targetKind='HALL',orgId='a'*32,targetId='b'*32,package='org.mrasim.iaaa.hallbbb',pin=base64.b64encode(b'x'*32).decode())
        v.update(changes);p=Path(root)/'metadata-only.zip'
        with zipfile.ZipFile(p,'w') as z:z.writestr('assets/site/installation.json',json.dumps(v))
        return p
    def test_real_private_address_shape(self):
        with tempfile.TemporaryDirectory() as t:
            v,pin,ip=m.public_meta(self.fixture(t));self.assertEqual(str(ip),'10.1.0.33');self.assertEqual(pin,b'x'*32)
    def test_wrong_addresses_fail_closed(self):
        with tempfile.TemporaryDirectory() as t:
            for endpoint in ['http://10.1.0.33:43790/','https://127.0.0.1:43790/','https://169.254.1.1:43790/','https://8.8.8.8:43790/','https://10.1.0.33:443/','https://10.1.0.33:43790/?x=1']:
                with self.subTest(endpoint=endpoint),self.assertRaises((AssertionError,ValueError)):m.public_meta(self.fixture(t,endpoint=endpoint))
    def test_bad_identity_fails_closed(self):
        with tempfile.TemporaryDirectory() as t:
            for changes in [dict(targetKind='ORG'),dict(targetId='bad'),dict(pin='dGVzdA=='),dict(package='bad package')]:
                with self.subTest(changes=changes),self.assertRaises((AssertionError,ValueError)):m.public_meta(self.fixture(t,**changes))
    def test_actual_sdk37_certificate_and_legacy(self):
        digest='a55433e0ef3715d7cebbf43bd0d98aa36da909395a73082262cca4ce30826a2e'
        self.assertEqual(m.apk_signer_sha256('V3.0 Signer: certificate SHA-256 digest: '+digest+'\r\nV3.0 Signer: public key SHA-256 digest: '+'f'*64+'\r\n'),digest)
        self.assertEqual(m.apk_signer_sha256('Signer #1 certificate SHA-256 digest: '+digest.upper()),digest)
    def test_reject_multiple_or_not_certificate(self):
        for s in ['V3.0 Signer: public key SHA-256 digest: '+'a'*64,'Signer #2 certificate SHA-256 digest: '+'a'*64,'Signer #1 certificate SHA-256 digest: '+'a'*63,'Signer #1 certificate SHA-256 digest: '+'a'*65,'Signer #1 certificate SHA-256 digest: '+'a'*64+'\nSigner #2 certificate SHA-256 digest: '+'b'*64,'V3.0 Signer: certificate SHA-256 digest: '+'a'*64+'\nV3.1 Signer: certificate SHA-256 digest: '+'b'*64]:
            with self.subTest(s=s),self.assertRaises(AssertionError):m.apk_signer_sha256(s)
    def test_pc_fixtures_precede_cold_emulator_and_known_os_anr_only(self):
        source=Path(m.__file__).read_text(encoding='utf8')
        self.assertLess(source.index("e.phase('pc_visible_fixtures_complete_before_android_boot')"),source.index("android.start(a['ip'])"))
        self.assertIn("preinstall_launcher_anr=not self.e.result.get('actual_verified_apk_ids')",source)
        self.assertIn("Actual Android application ANR observed",source)
        self.assertIn("e.result['failure_phase']",source)
        self.assertIn("e.pc(active_page,'failure-pc-visible')",source)
    def test_owner_linked_draft_uses_real_visible_account_route(self):
        source=Path(m.__file__).read_text(encoding='utf8')
        f=source.split('def owner_create_linked(',1)[1].split('def publish_hall(',1)[0]
        self.assertIn("navigate(page,'booking-client',trail=trail)",f)
        self.assertIn("row.get_by_text('تسجيل طلب له',exact=True)",f)
        self.assertNotIn("page.goto",f)
        self.assertNotIn("visible_link(page,'#/booking-new')",f)
        admin=(Path(m.__file__).parents[2]/'src/public/js/admin.js').read_text(encoding='utf8')
        self.assertIn("function bookingClient(route)",admin)
        self.assertIn("['booking-client','حساب العميل'",admin)
        self.assertIn("jump('booking-new','','تسجيل طلب له'",admin)
        self.assertIn("{customer_user_id:row.id}",admin)
    def test_global_signup_is_associated_only_through_visible_customer_booking(self):
        source=Path(m.__file__).read_text(encoding='utf8')
        self.assertLess(source.index('seed_a_url,seed_a_ref=customer_create_seed_draft'),source.index("e.phase('pc_owner_linked_draft_a_visible_start')"))
        self.assertIn("navigate(page,'client-request')",source)
        self.assertIn("f.locator('[data-mode=draft]:visible').click()",source)
        self.assertIn("pc_owner_observed_initial_customer_drafts",source)
        self.assertIn('customer_cancel_seed(one,seed_a_ref,e)',source)
        root=Path(m.__file__).parents[2]
        auth=(root/'src/app/Auth.php').read_text(encoding='utf8').split('function authSignup(',1)[1].split('function authLogout(',1)[0]
        read=(root/'src/app/Read.php').read_text(encoding='utf8')
        self.assertIn("insert('users'",auth);self.assertNotIn("insert('role_grants'",auth)
        self.assertIn('WHERE g.id IS NOT NULL OR b.id IS NOT NULL OR u.id=?',read)
    def test_files_drawer_and_real_installer_transition(self):
        import xml.etree.ElementTree as ET
        a=object.__new__(m.Android)
        def nodes(xml):return list(ET.fromstring(xml).iter('node'))
        def ui(label,package='com.google.android.documentsui',rid='',click='false'):
            return f'<node text="{label}" package="{package}" resource-id="{rid}" enabled="true" clickable="{click}" bounds="[0,0][100,100]"/>'
        header=ui('Files in Downloads')
        row='<node enabled="true" clickable="true" bounds="[0,0][120,140]">'+ui('venue-a-first.apk')+'</node>'
        closed=nodes('<root>'+header+row+'</root>')
        opened=nodes('<root>'+header+row+ui('Recent')+ui('Downloads')+'</root>')
        self.assertTrue(a.files_downloads_ready(closed))
        self.assertFalse(a.files_downloads_ready(opened))
        self.assertIsNone(a.exact_download_apk_row(opened,'venue-a-first.apk'))
        self.assertIsNotNone(a.exact_download_apk_row(closed,'venue-a-first.apk'))
        self.assertIsNone(a.exact_download_apk_row(closed,'venue-a-first'))
        self.assertIsNone(a.installer_state(nodes('<root>'+ui('Install')+'</root>')))
        self.assertEqual(a.installer_state(nodes('<root>'+ui('Install','com.google.android.packageinstaller')+'</root>')),'install')
        self.assertEqual(a.installer_state(nodes('<root>'+ui('For your security, unknown apps','com.google.android.packageinstaller')+ui('Settings','com.google.android.packageinstaller')+'</root>')),'source_prompt')
        with self.assertRaises(AssertionError):a.installer_state(nodes('<root>'+ui('App not installed','com.google.android.packageinstaller')+'</root>'))
        source=Path(m.__file__).read_text(encoding='utf8')
        self.assertLess(source.index('state=self.wait_installer()',source.index('def open_exact_apk')),source.index("self.snap('installer-'+stem+'-opened')"))
    def test_native_loading_is_not_interactive_portal_and_exit_info_is_exact(self):
        import xml.etree.ElementTree as ET
        a=object.__new__(m.Android);pkg='org.mrasim.iaaa.hallbbb'
        def nodes(xml):return list(ET.fromstring(xml).iter('node'))
        def ui(label,klass='android.widget.TextView',package=pkg):
            return f'<node text="{label}" package="{package}" class="{klass}" enabled="true" clickable="true" bounds="[0,0][100,100]"/>'
        hall='قاعة الياسمين التجريبية'
        self.assertFalse(a.interactive_portal_ready(nodes('<root>'+ui(hall)+ui('جار التحميل...')+'</root>'),pkg,hall))
        self.assertFalse(a.interactive_portal_ready(nodes('<root>'+ui(hall)+ui('حسابي')+'</root>'),pkg,hall))
        self.assertTrue(a.interactive_portal_ready(nodes('<root>'+ui('','android.webkit.WebView')+ui(hall)+ui('حسابي')+'</root>'),pkg,hall))
        self.assertFalse(a.interactive_portal_ready(nodes('<root>'+ui('','android.webkit.WebView','other')+ui(hall)+ui('حسابي')+'</root>'),pkg,hall))
        raw='ApplicationExitInfo #0:\n timestamp=2026-12-26 06:23:00 pid=123 realUid=12\n process='+pkg+' reason=4 (CRASH) subreason=0\nApplicationExitInfo #1:\n timestamp=2026-12-26 06:24:00 pid=456\n process='+pkg+'.other reason=6 (ANR)'
        self.assertEqual(list(a.parse_exit_info(raw,pkg).values()),[4])
        source=Path(m.__file__).read_text(encoding='utf8')
        self.assertIn("self.wait_interactive_portal(hall);self.snap('01-android-venue-a-visible')",source)
        self.assertIn("require(not reasons and not crashed",source)
    def test_no_hidden_business_api_or_js_mutation(self):
        s=Path(m.__file__).read_text(encoding='utf8')
        for forbidden in ('page.evaluate(','.request.post(','.request.put(','adb reverse','adb forward',"self.adb('install'","self.adb('shell','am','start'",'setWebContentsDebuggingEnabled','ignore_https_errors=True'):
            self.assertNotIn(forbidden,s)
if __name__=='__main__':unittest.main()
