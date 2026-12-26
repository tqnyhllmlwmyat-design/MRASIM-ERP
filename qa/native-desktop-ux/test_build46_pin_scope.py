"""Static positive Build46/negative stale Build45 pin and run scope."""
import unittest
from pin_fetch import verify_exact_package,verify_exact_run,EXPECTED_CANDIDATE
OLD_CANDIDATE={
    "build_run_id": 51969787040,
    "build_commit": "633bc936f79bd5fb68a3e1cf16acb0f0173bc2b3",
    "build_tree": "7de7f2bef2eddefc8df70c96a0ff30dc1213275c",
    "artifact_id": 17920869082,
    "artifact_name": "mrasim-offline-web-v2-private-qa",
    "zip_sha256": "9d51f474fdef9a68b66b4086079b2e0dbdd7baae610faaf86a0846f47cef860c",
    "zip_bytes": 1196465429,
    "exe_sha256": "c28b23e329ae4b3b78be1ed32e5b03c4f783a7db9046bf7694f17f5c190645c6",
    "exe_bytes": 1149532160,
    "metadata_member": "offline-review/offline-installer-build.json",
    "exe_member": "offline-review/MRASIM_Setup_Offline_QA.exe"
}
class ExactBuild46(unittest.TestCase):
    def test_new_exact_and_old_refused(self):
        c=dict(EXPECTED_CANDIDATE)
        verify_exact_package(c)
        with self.assertRaises(AssertionError):verify_exact_package(OLD_CANDIDATE)
        for key in ('build_commit','build_tree','zip_sha256','exe_sha256','build_run_id','artifact_id'):
            wrong=dict(c);wrong[key]=OLD_CANDIDATE[key]
            with self.assertRaises(AssertionError):verify_exact_package(wrong)
    def test_exact_run_ref_and_old_refused(self):
        c=dict(EXPECTED_CANDIDATE)
        r=dict(id=c['build_run_id'],head_sha=c['build_commit'],head_branch='release/mrasim-attachment-final',event='push',run_attempt=1,status='completed',conclusion='success')
        verify_exact_run(r,c)
        for key,value in [('head_branch','release/mrasim-expanded-final-recovery'),('head_sha',OLD_CANDIDATE['build_commit']),('id',OLD_CANDIDATE['build_run_id']),('run_attempt',2)]:
            wrong=dict(r);wrong[key]=value
            with self.assertRaises(AssertionError):verify_exact_run(wrong,c)
if __name__=='__main__':unittest.main(verbosity=2)
