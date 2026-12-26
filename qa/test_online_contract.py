"""Source boundary regressions; actual Windows execution is separate."""
import sys, unittest
from pathlib import Path
ROOT=Path(sys.argv.pop(1))
def read(name): return (ROOT/name).read_text(encoding='utf-8-sig')
class OnlineContract(unittest.TestCase):
    def test_engine_requires_provision_success_before_launch(self):
        iss=read('setup-online.iss')
        self.assertIn('procedure CurStepChanged',iss)
        self.assertIn('GetCustomSetupExitCode',iss)
        self.assertIn('ResultCode <> 0',iss)
        self.assertIn('runtime\\ready.json',iss)
        self.assertIn('Check: OnlineValidatedSuccessfully',iss)
    def test_version_and_native_shortcut(self):
        iss=read('setup-online.iss')
        self.assertIn('AppVersion=2.5',iss)
        self.assertIn('MRASIM.Desktop.exe',iss)
        self.assertIn('Parameters: "--launch"',iss)
    def test_webview_and_real_probes_before_ready(self):
        script=read('Provision-Runtime.ps1')
        write=script.index('ready.pending.json')
        self.assertIn('webview2-x64.exe',script[:write])
        self.assertIn('Check-Offline.php',script[:write])
        self.assertIn('mysqld.exe',script[:write])
        self.assertIn('caddy.exe',script[:write])
        self.assertIn('java.exe',script[:write])
    def test_pinned_java_and_safe_download(self):
        s=read('Provision-Runtime.ps1')
        self.assertNotIn('api.adoptium.net/v3/assets/latest',s)
        self.assertIn('$m.jdk',s)
        self.assertIn('Get-MrasimRuntimeFileSha256',s)
        self.assertIn('--proto-redir',s)
    def test_silent_install_requires_explicit_licenses(self):
        iss=read('setup-online.iss')
        self.assertIn('ACCEPTANDROIDSDKLICENSES',iss)
        self.assertIn('WizardSilent',iss)
        s=read('Provision-Runtime.ps1')
        self.assertIn('AcceptAndroidSdkLicenses',s)
    def test_existing_marker_not_blindly_accepted(self):
        self.assertNotIn('if(Test-Path "$rt\\ready.json"){exit 0}',read('Provision-Runtime.ps1'))
    def test_visible_failure_and_cleanup_are_independently_observed(self):
        s=Path('qa/test-online-ui.ps1').read_text(encoding='utf-8-sig')
        self.assertIn('$journeyFailure = $_',s)
        self.assertIn('if($journeyFailure){throw $journeyFailure}',s)
        self.assertIn('online-visible-failure.json',s)
        self.assertIn('online-cleanup.json',s)
        self.assertIn('msedgewebview2.exe',s)
        self.assertIn('$cleanupDeadline',s)
if __name__=='__main__': unittest.main()
