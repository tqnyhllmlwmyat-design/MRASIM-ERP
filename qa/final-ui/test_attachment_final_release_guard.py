import copy, unittest
from attachment_final_release_guard import *
class AttachmentFinalTests(unittest.TestCase):
    def setUp(self):
        self.sha='a'*40;self.tree='b'*40
        self.env={'GITHUB_REPOSITORY':REPOSITORY,'GITHUB_REF':REF,'GITHUB_EVENT_NAME':'push','GITHUB_RUN_ATTEMPT':'1','GITHUB_SHA':self.sha,'GITHUB_RUN_ID':'999','GITHUB_RUN_NUMBER':'46'}
        self.event={'ref':REF,'before':BASE,'after':self.sha,'created':False,'deleted':False,'forced':False}
        self.run={'id':999,'run_number':46,'workflow_id':WORKFLOW_ID,'head_sha':self.sha,'head_branch':branch(REF),'event':'push','run_attempt':1,'status':'in_progress','conclusion':None}
        self.history={'total_count':1,'workflow_runs':[self.run]}
        self.preflight={'total_count':len(PREFLIGHT_PATHS),'workflow_runs':[{'id':100+i,'path':p,'head_sha':self.sha,'head_branch':PREFLIGHT,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'} for i,p in enumerate(sorted(PREFLIGHT_PATHS))]}
        self.old={'id':OLD_RUN,'run_number':45,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(OLD_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
        self.oldref={'object':{'sha':BASE}};self.oldhistory={'total_count':1,'workflow_runs':[self.old]}
        self.previous={i:{'id':i,'name':n,'size_in_bytes':size,'digest':'sha256:'+sha,'expired':False,'workflow_run':{'id':OLD_RUN,'head_sha':BASE,'head_branch':branch(OLD_REF)}} for i,(n,size,sha) in PREVIOUS_ARTIFACTS.items()}
        self.overlay={'id':OVERLAY_RUN,'run_number':3,'workflow_id':OVERLAY_WORKFLOW,'head_sha':OVERLAY_SHA,'head_branch':OVERLAY_BRANCH,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
        self.jobs={'total_count':2,'jobs':[{'id':i,'name':'actual-installed-remote-partial ('+n+', fixture)','run_id':OVERLAY_RUN,'head_sha':OVERLAY_SHA,'status':'completed','conclusion':'success'} for i,n in [(160700419385,'external'),(160700419711,'intent')]]}
        self.overlay_artifacts={i:{'id':i,'name':n,'size_in_bytes':size,'digest':'sha256:'+sha,'expired':False,'workflow_run':{'id':OVERLAY_RUN,'head_sha':OVERLAY_SHA,'head_branch':OVERLAY_BRANCH}} for i,(n,size,sha) in OVERLAY_ARTIFACTS.items()}
    def current(self):validate_release(self.env,self.sha,self.tree,self.event,self.history,self.preflight)
    def previous_ok(self):validate_build45(self.old,self.oldref,self.oldhistory,self.previous)
    def overlay_ok(self):validate_overlay(self.overlay,self.jobs,self.overlay_artifacts,PRODUCT_BLOB)
    def test_exact_source(self):validate_source(BASE,BASE_TREE,list(set(EXACT_FILES)|GUARD_FILES),EXACT_FILES)
    def test_extra_product(self):
        paths=list(set(EXACT_FILES)|GUARD_FILES|{'src/app/Auth.php'})
        with self.assertRaises(Exception):validate_source(BASE,BASE_TREE,paths,EXACT_FILES)
    def test_wrong_blob(self):
        m=dict(EXACT_FILES);m[PRODUCT]='0'*40
        with self.assertRaises(Exception):validate_source(BASE,BASE_TREE,list(set(EXACT_FILES)|GUARD_FILES),m)
    def test_wrong_parent(self):
        with self.assertRaises(Exception):validate_source('0'*40,BASE_TREE,list(set(EXACT_FILES)|GUARD_FILES),EXACT_FILES)
    def test_previous_success(self):self.previous_ok()
    def test_previous_wrong_digest(self):
        self.previous[17920869082]['digest']='sha256:'+'0'*64
        with self.assertRaises(Exception):self.previous_ok()
    def test_previous_wrong_ref(self):
        self.oldref['object']['sha']='0'*40
        with self.assertRaises(Exception):self.previous_ok()
    def test_previous_history_retry(self):
        self.oldhistory['total_count']=2;self.oldhistory['workflow_runs'].append(dict(self.old,id=123))
        with self.assertRaises(Exception):self.previous_ok()
    def test_overlay_both(self):self.overlay_ok()
    def test_overlay_wrong_blob(self):
        with self.assertRaises(Exception):validate_overlay(self.overlay,self.jobs,self.overlay_artifacts,'0'*40)
    def test_overlay_failed_external(self):
        self.jobs['jobs'][0]['conclusion']='failure'
        with self.assertRaises(Exception):self.overlay_ok()
    def test_overlay_missing_intent(self):
        self.jobs['total_count']=1;self.jobs['jobs'].pop()
        with self.assertRaises(Exception):self.overlay_ok()
    def test_overlay_wrong_artifact(self):
        self.overlay_artifacts[17922493307]['expired']=True
        with self.assertRaises(Exception):self.overlay_ok()
    def test_exact_current(self):self.current()
    def test_missing_preflight(self):
        self.preflight['total_count']-=1;self.preflight['workflow_runs'].pop()
        with self.assertRaises(Exception):self.current()
    def test_failed_preflight(self):
        self.preflight['workflow_runs'][0]['conclusion']='failure'
        with self.assertRaises(Exception):self.current()
    def test_current_retry(self):
        self.env['GITHUB_RUN_ATTEMPT']='2'
        with self.assertRaises(Exception):self.current()
    def test_extra_current(self):
        self.history['total_count']=2;self.history['workflow_runs'].append(dict(self.run,id=1000))
        with self.assertRaises(Exception):self.current()
    def test_wrong_event(self):
        self.event['before']='0'*40
        with self.assertRaises(Exception):self.current()
    def test_current_refs(self):
        validate_refs(self.sha,{'object':{'sha':self.sha}},{'object':{'sha':self.sha}})
        with self.assertRaises(Exception):validate_refs(self.sha,self.oldref,{'object':{'sha':self.sha}})
if __name__=='__main__':unittest.main()
