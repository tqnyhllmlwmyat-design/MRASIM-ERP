import unittest
from independent_pin_push_guard import verify_push, verify_delivery_receipt, PIN_PATH, REF, RELEASE_REF
class PinPushGuardTest(unittest.TestCase):
    def setUp(self):
        self.child="a"*40;self.parent="b"*40
        self.env={"GITHUB_EVENT_NAME":"push","GITHUB_REF":REF,"GITHUB_RUN_ATTEMPT":"1","GITHUB_SHA":self.child}
        self.event={"before":self.parent,"after":self.child,"ref":REF,"created":False,"forced":False,"commits":[{"id":self.child}],"head_commit":{"id":self.child,"added":[PIN_PATH],"modified":[],"removed":[]}}
        self.pin={"recorder_commit":self.parent}
    def verify(self):return verify_push(self.event,self.env,[self.child,self.parent],["A\t"+PIN_PATH],[self.child],self.pin)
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
if __name__=="__main__":unittest.main()
