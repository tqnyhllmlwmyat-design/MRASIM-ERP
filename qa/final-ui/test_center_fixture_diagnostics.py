"""Unit-only sanitized fixture preparation diagnostics, never runs MySQL or installed UI."""
import json,unittest
from center_fixture_diagnostics import safe_mysql_diagnostic
class FixtureDiagnostics(unittest.TestCase):
    def test_errno_and_reason_no_raw_credentials(self):
        value=safe_mysql_diagnostic('initialize',1,'[ERROR] [MY-013236] --initialize specified but the data directory has files in it. password=Secret! <private path>')
        self.assertEqual(value,{'stage':'initialize','exit_code':1,'category':'datadir_not_empty','mysql_codes':['MY-013236']})
        self.assertNotIn('Secret',json.dumps(value))
    def test_known_auth_and_unknown_redacted(self):
        a=safe_mysql_diagnostic('schema-user',1,'ERROR 1045 (28000): Access denied for user secret@localhost password=Secret!')
        self.assertEqual(a['category'],'access_denied')
        self.assertNotIn('secret',json.dumps(a))
        a=safe_mysql_diagnostic('ready-probe',1,'unknown secret data user key')
        self.assertEqual(a['category'],'unclassified')
        self.assertNotIn('secret',json.dumps(a))
    def test_caching_sha2_full_auth_requires_secure_connection(self):
        a=safe_mysql_diagnostic('uuid-probe',1,"ERROR 2061 (HY000): Authentication plugin 'caching_sha2_password' reported error: Authentication requires secure connection. private user secret")
        self.assertEqual(a['category'],'auth_requires_secure')
        self.assertNotIn('secret',json.dumps(a))
    def test_no_output_and_safe_stage(self):
        self.assertEqual(safe_mysql_diagnostic('ready-probe',None,'')['category'],'no_output')
        with self.assertRaises(ValueError):safe_mysql_diagnostic('password secret',1,'')
        with self.assertRaises(ValueError):safe_mysql_diagnostic('initialize','secret','')
if __name__=='__main__':unittest.main()
