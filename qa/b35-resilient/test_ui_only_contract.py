"""Reject previous bypasses before a new recorded candidate can run."""
import ast,pathlib,re,unittest
root=pathlib.Path(__file__).parent
class Contract(unittest.TestCase):
 def test_no_test_driven_product_api_or_hash_assignment(self):
  for name in ('browser.py','role_journeys.py'):
   src=(root/name).read_text(encoding='utf-8')
   self.assertFalse(re.search(r"\.act\(|\.api\(|location\.hash\s*=\s*\w",src),name)
 def test_mobile_menu_is_not_hidden_scrim(self):
  src=(root/'browser.py').read_text(encoding='utf-8')
  self.assertIn('[data-menu]',src)
  self.assertIn('.erp-scrim',src)
 def test_safe_extract_is_user_visible_and_bridge_has_whitelist(self):
  src=root.parents[1]/'src'
  html=(src/'public/setup/control.html').read_text(encoding='utf-8')
  bridge=(src/'deployment/windows/Management-Bridge.ps1').read_text(encoding='utf-8-sig')
  host=(src/'deployment/windows/DesktopHost.cs').read_text(encoding='utf-8')
  self.assertTrue('id="backup-source"' in html and 'data-command="extract"' in html)
  self.assertTrue("'extract'" in bridge and '-Action Extract' in bridge)
  self.assertTrue('"extract"' in host)
 def test_windows_powershell_arabic_requires_utf8_bom(self):
  for p in root.glob('*.ps1'):
   body=p.read_bytes()
   if any(b>=128 for b in body):
    self.assertTrue(body.startswith(b'\xef\xbb\xbf'),p.name+' must be UTF-8 with BOM for Windows PowerShell 5.1')
 def test_post_password_navigation_uses_visible_workspace_link(self):
  s=(root/'wizard.ps1').read_text(encoding='utf-8-sig')
  self.assertTrue('ActivateVisibleLink' in s)
  self.assertTrue('workspace-link-invoked' in s)
  self.assertNotIn("Start-Process -FilePath $desktop",s)
 def test_no_bridge_recovery_in_recorded_entry_point(self):
  src=(root/'ui_run.py').read_text(encoding='utf-8')
  for name in ('bridge_setup(', 'authenticate_owner(', 'api_checks.py','bridge_recovery.py','test-management-bridge.py','db-recovery.ps1'):
   self.assertNotIn(name,src)
 def test_standalone_fastcgi_not_retired_without_supervisor(self):
  server=(root.parents[1]/'src/deployment/windows/Server.ps1').read_text(encoding='utf-8-sig')
  start=server.index('Start-Process "$rt\\php\\php-cgi.exe"')
  setting=server.find("$env:PHP_FCGI_MAX_REQUESTS='0'")
  self.assertGreaterEqual(setting,0,'Standalone FastCGI defaults to 500 requests then exits')
  self.assertLess(setting,start,'Set before launching child')
 def test_native_print_requires_real_pdf_dialog_and_file(self):
  browser=(root/'browser.py').read_text(encoding='utf-8')
  self.assertIn("locator('#print-document')",browser)
  self.assertIn("native-print-ui.ps1",browser)
  self.assertIn("VERIFIED_VIA_NATIVE_DIALOG",browser)
  self.assertNotIn('printable.pdf(',browser)
  self.assertNotIn('Page.printToPDF',browser)
  ps=(root/'native-print-ui.ps1').read_text(encoding='utf-8-sig')
  self.assertIn("Save as PDF",ps)
  self.assertIn("Microsoft Print to PDF",ps)
  self.assertIn("native-print-only",browser)
  self.assertIn("GetForegroundWindow",ps)
  self.assertIn("InvokePattern",ps)
if __name__=='__main__':unittest.main()
