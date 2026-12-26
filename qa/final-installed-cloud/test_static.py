import pathlib,unittest
ROOT=pathlib.Path(__file__).resolve().parents[2]
Q=ROOT/'qa/final-installed-cloud'
class Scope(unittest.TestCase):
 def test_immutable(self):
  pin=(ROOT/'qa/final-installed-standard/pin_fetch.py').read_text()
  self.assertIn("EXPECTED_PRODUCT_COMMIT='5509c4d65bddb174127dcc218ff0dd174cb6332c'",pin)
  self.assertIn("EXPECTED_PRODUCT_TREE='82b90273e843d6ed0eb4555abd1d39ea1b9edc78'",pin)
  self.assertNotIn('633bc936f79bd5fb68a3e1cf16acb0f0173bc2b3',pin)
  self.assertIn('qa/final-installed-cloud-visible-b46-v2',pin)
  self.assertIn("git('diff','--name-only','HEAD^','HEAD')=='qa/final-ui/candidate-pin.json'",pin)
 def test_scope(self):
  r=(Q/'record.py').read_text()
  self.assertIn("bind 127.0.0.1",r)
  self.assertIn("'source_overlay':False",r)
  self.assertIn("'actual_external_hosting':False",r)
  self.assertIn("'physical_multiple_clients':False",r)
  self.assertIn("root/'bin'/'arm-cloud.php'",r)
  self.assertNotIn('ignore_https_errors=True',r)
  self.assertNotIn('verify=False',r)
  self.assertNotIn('settings.enrollment',r)
  self.assertIn("choices.select_option(label='Cloud Branch QA')",r)
  self.assertIn('assert_client_profile',r)
  self.assertIn('not listen(43306)',r)
  self.assertIn('first_profile_preserved',r)
  self.assertIn('FixtureTrust(cert)',r)
  self.assertIn('trust.remove()',r)
  t=(Q/'trust_fixture.py').read_text()
  self.assertIn('LocalMachine',t)
  self.assertNotIn("'-user'",t)
  self.assertNotIn('verify=False',t)
 def test_visible(self):
  s=(Q/'wizard.ps1').read_text(encoding='utf-8-sig')
  for x in ('ربط جهاز فرع','سحابي','اسم المنشأة','رابط مراسيم HTTPS','مفتاح الربط أحادي الاستخدام','تهيئة النظام','فتح تسجيل الدخول','تحديث كلمة المرور'):
   self.assertIn(x,s)
  self.assertIn('Button ',s)
  self.assertNotIn('Complete-Setup.ps1',s)
  w=(ROOT/'.github/workflows/final-installed-cloud-visible.yml').read_text()
  self.assertIn("paths: ['qa/final-ui/candidate-pin.json']",w)
  self.assertNotIn('Build-Installer',w)
  self.assertNotIn('workflow_dispatch',w)
  self.assertNotIn('cloud-storage',w)
  self.assertIn('cloud-review/cloud-status.json',w)
if __name__=='__main__':unittest.main()
