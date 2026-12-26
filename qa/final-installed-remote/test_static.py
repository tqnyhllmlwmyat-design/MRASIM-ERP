import ast, pathlib, unittest
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[1]
class RemoteInstalledContract(unittest.TestCase):
 def test_pin_only_and_no_package(self):
  w=(ROOT/'.github/workflows/final-installed-remote-supplement.yml').read_text()
  self.assertIn('branches: [qa/final-installed-attachment-policy-navigation]',w);self.assertIn("paths: ['qa/final-ui/candidate-pin.json']",w)
  self.assertNotIn('workflow_dispatch:',w);self.assertNotIn('Build-Installer',w)
  self.assertIn('pin_fetch.py verified-remote-candidate',w)
 def test_exact_installed_assets_and_real_visible_browser(self):
  for p in HERE.glob('*.py'):ast.parse(p.read_text())
  for name in ('intent_visible.py','external_visible.py'):
   s=(HERE/name).read_text()
   self.assertIn("APP=Path(os.environ['QA_INSTALLED_ROOT'])/'public'",s);self.assertIn('headless=False',s)
   self.assertNotIn('src/public',s);self.assertNotIn('page.request',s);self.assertNotIn('api_request',s)
  r=(HERE/'record.py').read_text()
  self.assertIn("STD/'native.ps1'",r);self.assertIn("STD/'capture.py'",r)
  self.assertIn("'native_branch_or_physical_lan_credit':False",r)
  self.assertIn('VERIFY_CA',r);self.assertIn('Ssl_cipher',r);self.assertNotIn('--get-server-public-key',r)
 def test_disposable_runtime_setup_and_actual_signed_transport(self):
  for name in ('intent_fixture.php','external_fixture.php','pump.php','tls_worker.php'):
   s=(HERE/name).read_text()
   self.assertIn('qaInstalled()',s);self.assertNotIn('../src/',s)
  helper=(HERE/'fixture_scope.php').read_text()
  self.assertIn("['44306','44307']",helper);self.assertIn('BranchIntentSchema::ensure($db)',helper)
  self.assertIn("BranchIntentSchema::status($db)!=='CURRENT'",helper)
  self.assertIn('handleStream', (HERE/'tls_worker.php').read_text())
  self.assertIn('SSLContext(ssl.PROTOCOL_TLS_SERVER)',(HERE/'tls_relay.py').read_text())
  self.assertNotIn('runAction(', (HERE/'intent_fixture.php').read_text())
  self.assertNotIn('BranchExternalAccessIssuer::', (HERE/'external_fixture.php').read_text())
  self.assertIn('->sender()->synchronize(16)',(HERE/'external_fixture.php').read_text())
 def test_corrected_file_installed_no_overlay(self):
  import hashlib,subprocess
  raw=subprocess.check_output(['git','show','HEAD:src/sync/BranchAttachmentDelivery.php'],cwd=ROOT)
  self.assertEqual(hashlib.sha1(b'blob '+str(len(raw)).encode()+bytes([0])+raw).hexdigest(),'5e04ea3d3acca61a298b3925eb19a4f3ad42be5f')
  self.assertFalse((HERE/'overlay').exists())
  r=(HERE/'record.py').read_text()
  self.assertIn('installed_corrected_source_read_only',r)
  self.assertIn("'source_overlay':False",r)
  self.assertNotIn('os.replace(temp,original)',r)
  self.assertNotIn("original_blob=",r)
 def test_exact_release_guard_alignment(self):
  contract=(ROOT/'qa/final-ui/final_ui_contract.py').read_text()
  pin=(ROOT/'qa/final-installed-standard/pin_fetch.py').read_text()
  for s in (contract,pin):
   self.assertNotIn('release/mrasim-expanded-final-recovery',s)
   self.assertIn('release/mrasim-attachment-final',s)
  self.assertIn("EXPECTED_PRODUCT_COMMIT='5509c4d65bddb174127dcc218ff0dd174cb6332c'",pin)
  self.assertIn("EXPECTED_PRODUCT_TREE='82b90273e843d6ed0eb4555abd1d39ea1b9edc78'",pin)
 def test_targeted_policy_applied_toast_and_no_attachment_replay(self):
  s=(HERE/'intent_visible.py').read_text()
  for marker in ("'APPLIED':'تم التحقق وتطبيق سياسة المركز'","'UNCHANGED':'تم التحقق من سياسة المركز؛ لا تغييرات'","expected_delivered=0,expected_policy='APPLIED'","visible_flags(owner,False)","visible_flags(owner,True)","branch_guest_flags(guest,False","branch_guest_flags(guest,True"):
   self.assertIn(marker,s)
  self.assertIn('a[href="#/branches-tree"]:visible',s)
  self.assertLess(s.index('a[href="#/branches-tree"]:visible'),s.index('a[href="#/policies"]:visible'))
  self.assertIn('policy-owner-parent-',s)
  self.assertIn('root_version=evidence',s)
  for forbidden in ('attachment.upload','expect_download','def pump(','set_mode(owner,','data-mode=intent'):
   self.assertNotIn(forbidden,s)
  r=(HERE/'record.py').read_text()
  self.assertIn("expected={'intent':{'PASS actual center visible global policy disable and reenable via branch manual sync and guest links'}",r)
  w=(ROOT/'.github/workflows/final-installed-remote-supplement.yml').read_text()
  self.assertNotIn('- lane: external',w)
if __name__=='__main__':unittest.main()
