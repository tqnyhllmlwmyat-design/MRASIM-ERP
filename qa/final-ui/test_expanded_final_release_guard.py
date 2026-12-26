import copy, unittest
from expanded_final_release_guard import *

class ExpandedFinalReleaseTests(unittest.TestCase):
    def setUp(self):
        self.sha='a'*40;self.tree='b'*40
        self.env={'GITHUB_REPOSITORY':REPOSITORY,'GITHUB_REF':REF,'GITHUB_EVENT_NAME':'push','GITHUB_RUN_ATTEMPT':'1','GITHUB_SHA':self.sha,'GITHUB_RUN_ID':'999','GITHUB_RUN_NUMBER':'44'}
        self.event={'ref':REF,'before':BASE,'after':self.sha,'created':False,'deleted':False,'forced':False}
        self.run={'id':999,'run_number':44,'workflow_id':WORKFLOW_ID,'head_sha':self.sha,'head_branch':branch(REF),'event':'push','run_attempt':1,'status':'in_progress','conclusion':None}
        self.history={'total_count':1,'workflow_runs':[self.run]}
        rows=[{'id':i,'path':p,'head_sha':self.sha,'head_branch':PREFLIGHT,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'} for i,p in enumerate(sorted(PREFLIGHT_PATHS),100)]
        self.checks={'total_count':len(rows),'workflow_runs':rows}
        self.old={'id':OLD_RUN,'run_number':43,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(OLD_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
        self.old_ref={'object':{'sha':BASE}}
        self.artifacts={i:{'id':i,'name':name,'size_in_bytes':size,'digest':'sha256:'+digest,'expired':False,'workflow_run':{'id':OLD_RUN,'head_sha':BASE,'head_branch':branch(OLD_REF)}} for i,(name,size,digest) in PREVIOUS_ARTIFACTS.items()}
    def verify(self):validate_release(self.env,self.sha,self.tree,self.event,self.history,self.checks)
    def reject(self):
        with self.assertRaises(ValueError):self.verify()
    def test_full_approved_scope(self):self.verify()
    def test_wrong_ref_and_manual_rerun(self):
        for key,val in [('GITHUB_REF',OLD_REF),('GITHUB_EVENT_NAME','workflow_dispatch'),('GITHUB_RUN_ATTEMPT','2'),('GITHUB_SHA','c'*40)]:
            with self.subTest(key=key):
                old=self.env[key];self.env[key]=val;self.reject();self.env[key]=old
    def test_wrong_push_history(self):
        for key,val in [('before','c'*40),('after','c'*40),('created',True),('forced',True),('deleted',True)]:
            old=self.event[key];self.event[key]=val;self.reject();self.event[key]=old
    def test_any_previous_release_run_refused(self):
        self.history['total_count']=2;self.history['workflow_runs'].append(dict(self.run,id=998,status='completed',conclusion='failure'));self.reject()
    def test_missing_current_fails_retryable(self):
        self.history={'total_count':0,'workflow_runs':[]}
        with self.assertRaises(LookupError):self.verify()
    def test_current_rerun_refused(self):
        self.run['run_attempt']=2;self.reject()
    def test_incomplete_preflight(self):
        self.checks['workflow_runs'].pop();self.checks['total_count']-=1;self.reject()
    def test_preflight_mismatch(self):
        r=self.checks['workflow_runs'][0]
        for k,v in [('head_sha','c'*40),('head_branch','qa/other'),('event','workflow_dispatch'),('run_attempt',2),('status','queued'),('conclusion','failure'),('path','.github/workflows/offline-web-v2-qa.yml')]:
            old=r[k];r[k]=v;self.reject();r[k]=old
    def test_extra_preflight_run_rejected(self):
        self.checks['workflow_runs'].append(dict(self.checks['workflow_runs'][0],id=1234));self.checks['total_count']+=1;self.reject()
    def test_duplicate_preflight_id_rejected(self):
        self.checks['workflow_runs'][1]['id']=self.checks['workflow_runs'][0]['id'];self.reject()
    def test_exact_source(self):
        paths=list(EXACT_FILES)+['qa/final-ui/expanded_final_release_guard.py','qa/final-ui/test_expanded_final_release_guard.py']
        validate_source(BASE,paths,EXACT_FILES)
        for parent,changed,blobs in [('0'*40,paths,EXACT_FILES),(BASE,paths+['src/other'],EXACT_FILES),(BASE,paths,{**EXACT_FILES,paths[0]:'0'*40})]:
            with self.assertRaises(ValueError):validate_source(parent,changed,blobs)
    def test_keep_old_delivery(self):
        validate_previous(self.old,self.old_ref,self.artifacts)
        self.old_ref['object']['sha']='0'*40
        with self.assertRaises(ValueError):validate_previous(self.old,self.old_ref,self.artifacts)
    def test_old_receipt_mismatch(self):
        self.artifacts[17911026829]['digest']='sha256:'+'0'*64
        with self.assertRaises(ValueError):validate_previous(self.old,self.old_ref,self.artifacts)

    def test_current_exact_refs(self):
        validate_refs(self.sha,{'object':{'sha':self.sha}},{'object':{'sha':self.sha}})
        for release,preflight in [('0'*40,self.sha),(self.sha,'0'*40)]:
            with self.assertRaises(ValueError):validate_refs(self.sha,{'object':{'sha':release}},{'object':{'sha':preflight}})
    def test_unreviewed_qa_path_refused(self):
        paths=list(EXACT_FILES)+['qa/final-ui/expanded_final_release_guard.py','qa/final-ui/test_expanded_final_release_guard.py']
        with self.assertRaises(ValueError):validate_source(BASE,paths+['qa/unreviewed.py'],EXACT_FILES)
