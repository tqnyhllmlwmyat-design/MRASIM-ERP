import ast, pathlib, unittest
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[1]
class RemoteInstalledContract(unittest.TestCase):
 def test_pin_only_and_no_package(self):
  w=(ROOT/'.github/workflows/final-installed-remote-supplement.yml').read_text()
  self.assertIn('branches: [qa/final-installed-expanded-remote-diagnostic]',w);self.assertIn("paths: ['qa/final-ui/candidate-pin.json']",w)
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
  self.assertIn('qaDiagnosticSync($branchRuntime->sender(),16,',(HERE/'external_fixture.php').read_text())
 def test_safe_diagnostic_only(self):
  r=(HERE/'record.py').read_text()
  self.assertIn('Diagnostic-only stop after verified fixture',r)
  self.assertIn('SAFE_REMOTE_DIAGNOSTIC',r)
  h=(HERE/'fixture_scope.php').read_text()
  self.assertIn("$sender->pullGlobalPolicy()",h)
  self.assertIn("'verify_peer'=>true,'verify_peer_name'=>true,'allow_self_signed'=>false",h)
  self.assertNotIn("echo $e->getMessage()",h)
if __name__=='__main__':unittest.main()
