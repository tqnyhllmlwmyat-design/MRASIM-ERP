"""Structural only; never launches installer, actors, web server or browser."""
import ast
import unittest
from pathlib import Path
from center_owner_visible import CENTER_CASES, FIXTURE_SCOPE, NATIVE_INPUT_SCOPE
from final_ui_contract import SCOPE
HERE=Path(__file__).resolve().parent
class SupplementStructure(unittest.TestCase):
    def test_pin_only_trigger_and_exact_reuse(self):
        workflow=(HERE.parent.parent/'.github/workflows/final-installed-center-supplement.yml').read_text()
        self.assertIn('branches: [qa/final-installed-expanded-center-recovery]',workflow)
        self.assertIn("paths: ['qa/final-ui/candidate-pin.json']",workflow)
        self.assertNotIn('workflow_dispatch:',workflow)
        self.assertIn('qa/final-installed-standard/pin_fetch.py verified-center-candidate',workflow)
        self.assertNotIn('offline-web-v2-qa.yml',workflow)
        self.assertNotIn('actors',workflow.split('path: |')[-1])
    def test_fixture_is_not_center_bootstrap(self):
        f=(HERE/'installed_center_remote_fixture.php').read_text()
        self.assertNotIn("if($cmd==='bootstrap')",f)
        self.assertNotIn("if($cmd==='verify-center')",f)
        self.assertNotIn("/app/config.php",f)
        self.assertIn("[44306,44307]",f)
        self.assertIn("$port===43306",f)
        self.assertIn('ENGINEERING EXTERNAL FIXTURES ONLY',f)
        self.assertNotIn('BranchLocalRuntimeActivation',f)
        self.assertIn('BranchIntentSchema::ensure($db)',f)
        self.assertIn("BranchIntentSchema::status($db)!=='CURRENT'",f)
        self.assertIn('count(MRASIM_ENTITIES)!==21',f)
        self.assertIn('count(BranchIntentStore::tableNames())!==3',f)
    def test_recording_adapter_not_gate(self):
        self.assertNotEqual(FIXTURE_SCOPE,SCOPE);self.assertNotEqual(NATIVE_INPUT_SCOPE,SCOPE)
        self.assertNotIn('branch:activate-a',CENTER_CASES);self.assertNotIn('branch:activate-b',CENTER_CASES)
        self.assertNotIn('sync:renewal-ui',CENTER_CASES)
        r=(HERE/'record_center_supplement.py').read_text()
        ast.parse(r)
        self.assertIn("'native_or_physical_lan_credit':False",r)
        self.assertIn("MRASIM_REQUIRE_NON_LOOPBACK='1'",r)
        self.assertIn("STD/'native.ps1'",r)
        self.assertIn("STD/'capture.py'",r)
        self.assertIn("headless=False",r)
        self.assertNotIn('ignore_https_errors',r)
        self.assertNotIn('/src/public',r)
        self.assertNotIn('root.dpapi',r)
        self.assertNotIn('MRASIM_SOURCE_ROOT',r)
        self.assertIn("root/'runtime'/'mysql'",r)
        self.assertIn("'--ssl-mode=VERIFY_CA','--ssl-ca='+str(ca)",r)
        self.assertIn("SHOW SESSION STATUS LIKE 'Ssl_cipher'",r)
        self.assertNotIn('--get-server-public-key',r)
        self.assertIn("root/'runtime'/'php'/'php.exe'",r)
        self.assertIn("'physical_tables':24",r)
if __name__=='__main__':unittest.main()
