import unittest
from pathlib import Path
from release_build_guard import verify, RELEASE_REF, RELEASE_ANCHOR

class ReleaseBuildGuard(unittest.TestCase):
    def setUp(self):
        self.commit='a'*40; self.tree='b'*40
        self.env={'GITHUB_REF':RELEASE_REF,'GITHUB_EVENT_NAME':'push','GITHUB_RUN_ATTEMPT':'1','MRASIM_RELEASE_COMMIT':self.commit,'MRASIM_RELEASE_TREE':self.tree,'GITHUB_SHA':self.commit,'GITHUB_RUN_ID':'88','GITHUB_RUN_NUMBER':'18'}
        self.event={'ref':RELEASE_REF,'before':RELEASE_ANCHOR,'after':self.commit,'created':False,'deleted':False,'forced':False}
        self.current={'id':88,'run_number':18,'head_sha':self.commit,'head_branch':RELEASE_REF.removeprefix('refs/heads/'),'event':'push'}
    def check(self, records=None):
        if records is None: records=[self.current]
        return verify(self.env,self.commit,self.tree,self.event,{'total_count':len(records),'workflow_runs':records})
    def test_exact_first_controlled_push(self): self.assertTrue(self.check())
    def test_future_queued_push_does_not_block_current(self): self.assertTrue(self.check([self.current,dict(self.current,id=99,run_number=19)]))
    def test_earlier_push_blocks_even_if_cancelled(self):
        with self.assertRaises(ValueError): self.check([dict(self.current,id=87,run_number=17,status='completed',conclusion='cancelled'),self.current])
    def test_wrong_pin(self):
        self.env['GITHUB_SHA']='c'*40
        with self.assertRaises(ValueError): self.check()
    def test_rerun_or_manual_dispatch_refused(self):
        self.env['GITHUB_RUN_ATTEMPT']='2'
        with self.assertRaises(ValueError): self.check()
        self.env['GITHUB_RUN_ATTEMPT']='1'; self.env['GITHUB_EVENT_NAME']='workflow_dispatch'
        with self.assertRaises(ValueError): self.check()
    def test_current_missing_refused(self):
        with self.assertRaises(LookupError): self.check([])
    def test_incomplete_history_refused(self):
        with self.assertRaises(ValueError): verify(self.env,self.commit,self.tree,self.event,{'total_count':2,'workflow_runs':[self.current]})
    def test_foreign_history_refused(self):
        with self.assertRaises(ValueError): self.check([self.current,dict(self.current,head_branch='main')])
    def test_created_or_forced_branch_refused(self):
        for field in ['created','forced','deleted']:
            self.event[field]=True
            with self.assertRaises(ValueError): self.check()
            self.event[field]=False
    def test_wrong_anchor_refused(self):
        self.event['before']='c'*40
        with self.assertRaises(ValueError): self.check()
    def test_workflow_guard_and_delivery_scope(self):
        source=(Path(__file__).resolve().parents[2]/'.github/workflows/offline-web-v2-qa.yml').read_text()
        self.assertIn('release/mrasim-independent-final]',source)
        self.assertNotIn('feature/independent-branch-sync',source)
        self.assertEqual(source.count('python qa/final-ui/release_build_guard.py'),2)
        self.assertEqual(source.count('& .\\src\\deployment\\windows\\Build-Installer.ps1'),1)
        self.assertIn("github.ref == 'refs/heads/release/mrasim-independent-final' ||",source)
        self.assertIn("'finalRecordedUIAcceptance':'NOT_PERFORMED_BY_THIS_BUILD'",source)
        self.assertIn("tree=(git rev-parse 'HEAD^{tree}')",source)
        self.assertIn("meta['digest']=='sha256:'",source)
        self.assertIn("record-ui-only-rebuilt:\n    if: github.ref == 'refs/heads/fix/ui-only-acceptance-b36'",source)
