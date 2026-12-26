import unittest,hashlib,tempfile,pathlib
from unittest.mock import patch
from independent_pin_push_guard import verify_push, verify_delivery_receipt, materialize_exact_plan, PIN_PATH, REF, RELEASE_REF, verify_exact_package, verify_exact_run, EXPECTED_CANDIDATE
class PinPushGuardTest(unittest.TestCase):
    def setUp(self):
        self.child="a"*40;self.parent="b"*40
        self.env={"GITHUB_EVENT_NAME":"push","GITHUB_REF":REF,"GITHUB_RUN_ATTEMPT":"1","GITHUB_SHA":self.child}
        self.event={"before":self.parent,"after":self.child,"ref":REF,"created":False,"forced":False,"commits":[{"id":self.child}],"head_commit":{"id":self.child,"added":[PIN_PATH],"modified":[],"removed":[]}}
        self.pin={"recorder_commit":self.parent}
    def verify(self):return verify_push(self.event,self.env,[self.child,self.parent],["A\t"+PIN_PATH],[self.child],self.pin)
    def test_exact_git_plan_and_only_checkout_crlf(self):
        raw=b'{"a": 1,\n"b": 2}\n';expected=hashlib.sha256(raw).hexdigest()
        with tempfile.TemporaryDirectory() as d, patch("independent_pin_push_guard.subprocess.check_output",return_value=raw) as show:
            p=pathlib.Path(d)/"plan.json";p.write_bytes(raw.replace(b"\n",b"\r\n"))
            self.assertEqual(materialize_exact_plan(expected,p),p);self.assertEqual(p.read_bytes(),raw)
            self.assertEqual(materialize_exact_plan(expected,p),p);show.assert_called_with(["git","show","HEAD:qa/final-ui/acceptance-plan.json"])
            p.write_bytes(raw+b"x")
            with self.assertRaisesRegex(ValueError,"beyond exact CRLF"):materialize_exact_plan(expected,p)
            self.assertEqual(p.read_bytes(),raw+b"x");p.write_bytes(raw)
            with self.assertRaisesRegex(ValueError,"Git plan blob changed"):materialize_exact_plan("0"*64,p)
            self.assertEqual(p.read_bytes(),raw)
    def test_exact_pin_push(self):self.assertEqual(self.verify(),self.parent)
    def test_optional_webhook_file_arrays_absent(self):
        self.event["head_commit"]={"id":self.child}
        self.assertEqual(self.verify(),self.parent)
    def test_forced_or_created(self):
        self.event["forced"]=True
        with self.assertRaises(ValueError):self.verify()
        self.event["forced"]=False;self.event["created"]=True
        with self.assertRaises(ValueError):self.verify()
    def test_rerun_dispatch_and_self_referential_pin(self):
        self.env["GITHUB_RUN_ATTEMPT"]="2"
        with self.assertRaises(ValueError):self.verify()
        self.env["GITHUB_RUN_ATTEMPT"]="1";self.env["GITHUB_EVENT_NAME"]="workflow_dispatch"
        with self.assertRaises(ValueError):self.verify()
        self.env["GITHUB_EVENT_NAME"]="push";self.pin["recorder_commit"]=self.child
        with self.assertRaises(ValueError):self.verify()
    def test_other_file_or_prior_pin(self):
        self.event["head_commit"]["modified"]=["qa/final-ui/record-independent-branch.py"]
        with self.assertRaises(ValueError):self.verify()
        self.event["head_commit"]["modified"]=[]
        with self.assertRaises(ValueError):verify_push(self.event,self.env,[self.child,self.parent],["A\t"+PIN_PATH],[self.child,"c"*40],self.pin)
    def test_exact_delivery_and_wrong_receipt_denied(self):
        c={"build_commit":"a"*40,"build_tree":"b"*40,"build_run_id":42,"artifact_id":43,"artifact_name":"mrasim-offline-web-v2-private-qa","zip_bytes":50,"zip_sha256":"1"*64,"exe_bytes":40,"exe_sha256":"2"*64}
        r={"commit":c["build_commit"],"tree":c["build_tree"],"ref":RELEASE_REF,"runId":"42","runAttempt":1,"installer":{"name":"MRASIM_Setup_Offline_QA.exe","bytes":40,"sha256":"2"*64},"package":{"artifactId":"43","name":c["artifact_name"],"bytes":50,"sha256":"1"*64},"engineeringInstalledUiOperationsPassed":True,"finalRecordedUIAcceptance":"NOT_PERFORMED_BY_THIS_BUILD","physicalDeviceAcceptance":"NOT_VERIFIED","syntheticTestDataPackaged":False}
        verify_delivery_receipt(r,c);r["package"]["sha256"]="3"*64
        with self.assertRaises(ValueError):verify_delivery_receipt(r,c)
    def test_exact_build46_positive_old_build45_and_wrong_source_denied(self):
        old={"build_run_id":51969787040,"build_commit":"633bc936f79bd5fb68a3e1cf16acb0f0173bc2b3","build_tree":"7de7f2bef2eddefc8df70c96a0ff30dc1213275c","artifact_id":17920869082,"artifact_name":"mrasim-offline-web-v2-private-qa","zip_sha256":"9d51f474fdef9a68b66b4086079b2e0dbdd7baae610faaf86a0846f47cef860c","zip_bytes":1196465429,"exe_sha256":"c28b23e329ae4b3b78be1ed32e5b03c4f783a7db9046bf7694f17f5c190645c6","exe_bytes":1149532160,"metadata_member":"offline-review/offline-installer-build.json","exe_member":"offline-review/MRASIM_Setup_Offline_QA.exe"}
        c=dict(EXPECTED_CANDIDATE)
        verify_exact_package(c)
        with self.assertRaises(ValueError):verify_exact_package(old)
        for key in ('build_commit','build_tree','zip_sha256','exe_sha256','build_run_id','artifact_id'):
            bad=dict(c);bad[key]=old[key]
            with self.assertRaises(ValueError):verify_exact_package(bad)
        run=dict(id=c['build_run_id'],head_sha=c['build_commit'],head_branch='release/mrasim-attachment-final',event='push',run_attempt=1,status='completed',conclusion='success')
        verify_exact_run(run,c)
        for key,value in [('head_branch','release/mrasim-expanded-final-recovery'),('head_sha',old['build_commit']),('id',old['build_run_id']),('run_attempt',2)]:
            bad=dict(run);bad[key]=value
            with self.assertRaises(ValueError):verify_exact_run(bad,c)
if __name__=="__main__":unittest.main()
