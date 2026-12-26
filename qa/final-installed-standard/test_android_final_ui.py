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
    def test_no_hidden_business_api_or_js_mutation(self):
        s=Path(m.__file__).read_text(encoding='utf8')
        for forbidden in ('page.evaluate(','.request.post(','.request.put(','adb reverse','adb forward',"self.adb('install'","self.adb('shell','am','start'",'setWebContentsDebuggingEnabled','ignore_https_errors=True'):
            self.assertNotIn(forbidden,s)
if __name__=='__main__':unittest.main()
