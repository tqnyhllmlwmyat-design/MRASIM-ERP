import ast,hashlib,pathlib,subprocess,unittest
HERE=pathlib.Path(__file__).resolve().parent;ROOT=HERE.parents[1]
class HybridStatic(unittest.TestCase):
 def test_actual_pin_and_scope(self):
  w=(ROOT/'.github/workflows/final-installed-hybrid-supplement.yml').read_text()
  self.assertIn('branches: [qa/final-installed-attachment-hybrid-retry]',w)
  self.assertIn("paths: ['qa/final-ui/candidate-pin.json']",w)
  self.assertNotIn('Build-Installer',w);self.assertNotIn('workflow_dispatch:',w)
  p=(ROOT/'qa/final-installed-standard/pin_fetch.py').read_text()
  c=(ROOT/'qa/final-ui/final_ui_contract.py').read_text()
  for s in (p,c):
   self.assertIn('release/mrasim-attachment-final',s);self.assertNotIn('release/mrasim-expanded-final-recovery',s)
  self.assertIn('5509c4d65bddb174127dcc218ff0dd174cb6332c',p)
  raw=subprocess.check_output(['git','show','HEAD:src/sync/BranchAttachmentDelivery.php'],cwd=ROOT)
  self.assertEqual(hashlib.sha1(b'blob '+str(len(raw)).encode()+bytes([0])+raw).hexdigest(),'5e04ea3d3acca61a298b3925eb19a4f3ad42be5f')
 def test_real_ui_no_hidden_business_changes(self):
  r=(HERE/'record.py').read_text();u=(HERE/'hybrid_visible.py').read_text()
  for src in HERE.glob('*.py'):ast.parse(src.read_text())
  self.assertIn('headless=False',u);self.assertNotIn('page.request.',u);self.assertNotIn('page.evaluate(',u)
  self.assertIn('page.expect_response(',u);self.assertIn('[data-erp-do="branch-save"]',u)
  self.assertIn('[data-erp-do="gov-deployment"]',u)
  self.assertIn("'external_cloud_credit':False",r);self.assertIn("'source_overlay':False",r)
  self.assertIn("ENGINEERING_OPERATOR_FIXTURE_NOT_UI",r)
  self.assertIn("('127.0.0.1',port)",r);self.assertIn('https://localhost:18445/',r);self.assertIn('https://localhost:18447/',u)
  self.assertIn("ops['disconnect']",u);self.assertIn("ops['reconnect']",u)
  self.assertIn('submit(b,d,status=503)',u)
  self.assertIn("actual visible local write continues",u)
  self.assertIn("root/'bin'/'migrate-initial.php'",r);self.assertIn("root/'bin'/'hybrid.php'",r);self.assertIn("root/'bin'/'standby-worker.php'",r)
  self.assertNotIn('os.replace(temp,original)',r);self.assertNotIn('ignore_https_errors',u)
 def test_fixture_read_only_counts(self):
  f=(HERE/'hybrid_fixture.php').read_text()
  self.assertIn("qaInstalled()",f);self.assertIn("qaPrivate()",f);self.assertIn("qaSchema($db)",f)
  self.assertIn('SELECT COUNT(*) AS n FROM org_units WHERE display_name=?',f)
  self.assertNotIn('runAction(',f);self.assertNotIn('INSERT INTO',f);self.assertNotIn('DELETE FROM',f)
 def test_exact_shared_machine_trust_no_bypass(self):
  import hashlib
  h=subprocess.check_output(['git','show','HEAD:qa/final-installed-hybrid/trust_fixture.py'],cwd=ROOT)
  self.assertEqual(hashlib.sha1(b'blob '+str(len(h)).encode()+bytes([0])+h).hexdigest(),'42069993228e606b73f0bc69d2243bfafdd643d4')
  r=(HERE/'record.py').read_text()
  self.assertIn('item=FixtureTrust(',r);self.assertIn('trust.append(item)',r)
  self.assertIn('item.install()',r);self.assertIn('item.remove()',r)
  self.assertIn('verify_tls_listener',r);self.assertIn("protocol_version='HTTP/1.1'",r)
  self.assertNotIn("'certutil.exe','-user'",r);self.assertNotIn('ignore_https_errors',r)
 def test_visible_retry_after_enable_real_fresh_boot(self):
  u=(HERE/'hybrid_visible.py').read_text()
  self.assertIn("name='إعادة المحاولة',exact=True",u)
  self.assertIn("with page.expect_response(lambda r:route_of(r)=='session'",u)
  self.assertIn('button.click()',u)
  self.assertIn("pending.value.status==200",u)
  self.assertIn("('session',200) in observed and ('public',200) in observed",u)
  self.assertIn('retry_enabled_cloud(b)',u)
  self.assertIn('login(b,base_cloud,fresh_boot=True)',u)
  self.assertLess(u.index('retry_enabled_cloud(b)'),u.index('login(b,base_cloud,fresh_boot=True)'))
if __name__=='__main__':unittest.main()
