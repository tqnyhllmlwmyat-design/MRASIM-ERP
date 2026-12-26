import hashlib,pathlib,subprocess,tempfile,unittest
from plan_blob import materialize, REL
class ExactPlanBlob(unittest.TestCase):
    def test_actual_checkout_matches_exact_git_blob(self):
        root=pathlib.Path(__file__).resolve().parents[2]
        raw=subprocess.check_output(['git','show','HEAD:'+REL],cwd=root)
        expected=hashlib.sha256(raw).hexdigest()
        self.assertEqual(materialize(root,expected).read_bytes(),raw)
        with self.assertRaises(ValueError):materialize(root,'0'*64)
