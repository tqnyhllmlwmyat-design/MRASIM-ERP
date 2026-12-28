import unittest
from package_gate import verify_run,WORKFLOW,WINDOWS,UI_GROUPS,BASE_GROUPS,verify_trigger_only,TRIGGER_ONLY_CHANGES

class PackageGateTests(unittest.TestCase):
    def setUp(self):
        self.sha='a'*40;self.branch='qa/synthetic'
        self.run={'head_sha':self.sha,'head_branch':self.branch,'status':'completed','path':WORKFLOW}
        self.jobs=[{'name':WINDOWS,'conclusion':'success'}]
    def check(self): verify_run(self.run,self.jobs,self.sha,self.branch,{WINDOWS})
    def test_exact_pass(self): self.check()
    def test_wrong_sha_rejected(self):
        self.run['head_sha']='b'*40
        with self.assertRaisesRegex(RuntimeError,'revision'): self.check()
    def test_wrong_branch_rejected(self):
        self.run['head_branch']='wrong'
        with self.assertRaisesRegex(RuntimeError,'branch'): self.check()
    def test_wrong_workflow_rejected(self):
        self.run['path']='other.yml'
        with self.assertRaisesRegex(RuntimeError,'workflow'): self.check()
    def test_running_rejected(self):
        self.run['status']='in_progress'
        with self.assertRaisesRegex(RuntimeError,'running'): self.check()
    def test_skipped_native_rejected(self):
        self.jobs[0]['conclusion']='skipped'
        with self.assertRaisesRegex(RuntimeError,'unsuccessful'): self.check()
    def test_missing_native_rejected(self):
        self.jobs=[]
        with self.assertRaisesRegex(RuntimeError,'missing'): self.check()
    def test_trigger_workflow_only(self):
        verify_trigger_only(TRIGGER_ONLY_CHANGES)
    def test_trigger_product_change_rejected(self):
        with self.assertRaisesRegex(RuntimeError,'product'): verify_trigger_only({'src/app/Auth.php'})
    def test_evidence_inventory(self):
        self.assertEqual(len(UI_GROUPS),7);self.assertEqual(len(BASE_GROUPS),20)
        self.assertEqual(len(UI_GROUPS|BASE_GROUPS|{WINDOWS}),28)

if __name__=='__main__': unittest.main()
