import copy, os, unittest
from expanded_final_recovery_guard import *
class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.sha='a'*40; self.tree='b'*40
        self.env={'GITHUB_REPOSITORY':REPOSITORY,'GITHUB_REF':REF,'GITHUB_EVENT_NAME':'push','GITHUB_RUN_ATTEMPT':'1','GITHUB_SHA':self.sha,'GITHUB_RUN_ID':'999','GITHUB_RUN_NUMBER':'45'}
        self.event={'ref':REF,'before':BASE,'after':self.sha,'created':False,'deleted':False,'forced':False}
        self.current={'id':999,'run_number':45,'workflow_id':WORKFLOW_ID,'head_sha':self.sha,'head_branch':branch(REF),'event':'push','run_attempt':1,'status':'in_progress','conclusion':None}
        self.history={'total_count':1,'workflow_runs':[self.current]}
        self.preflight={'total_count':2,'workflow_runs':[{'id':100+i,'path':p,'head_sha':self.sha,'head_branch':PREFLIGHT,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'} for i,p in enumerate(sorted(PREFLIGHT_PATHS))]}
        self.old={'id':FAILED_RUN,'run_number':44,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(FAILED_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'failure'}
        self.oldref={'object':{'sha':BASE}}
        self.oldhistory={'total_count':1,'workflow_runs':[self.old]}
        steps=[{'number':7,'name':'Verify newly authorized integrated final release and exact engineering preflight','conclusion':'success'},
               {'number':15,'name':'Run node --test src/tests/offline-drafts.mjs src/tests/form-command-identity.mjs src/tests/supplier-portal-navigation.mjs','status':'completed','conclusion':'failure'}]
        self.jobs={'total_count':len(JOBS),'jobs':[{'id':i,'name':n,'run_id':FAILED_RUN,'head_sha':BASE,'run_attempt':1,'status':'completed','conclusion':'failure' if n=='wizard-ui' else 'skipped','steps':steps if n=='wizard-ui' else []} for i,n in JOBS.items()]}
        self.artifact={'id':DIAGNOSTIC_ID,'name':'mrasim-desktop-ui-review','size_in_bytes':DIAGNOSTIC_SIZE,'digest':'sha256:'+DIAGNOSTIC_SHA,'expired':False,'workflow_run':{'id':FAILED_RUN,'head_sha':BASE,'head_branch':branch(FAILED_REF)}}
        self.artifacts={'total_count':1,'artifacts':[self.artifact]}
    def failed(self):validate_failed(self.old,self.oldref,self.oldhistory,self.jobs,self.artifacts,self.artifact)
    def current_ok(self):validate_release(self.env,self.sha,self.tree,self.event,self.history,self.preflight)
    def test_exact_source(self):validate_source(BASE,BASE_TREE,list(APPROVED|GUARD_FILES),EXACT_FILES)
    def test_source_extra_product(self):
        with self.assertRaises(Exception):validate_source(BASE,BASE_TREE,list(APPROVED|GUARD_FILES|{'src/app/Auth.php'}),EXACT_FILES)
    def test_source_bad_blob(self):
        m=copy.deepcopy(EXACT_FILES);m['src/tests/offline-drafts.mjs']='e'*40
        with self.assertRaises(Exception):validate_source(BASE,BASE_TREE,list(APPROVED|GUARD_FILES),m)
    def test_failed_run(self):self.failed()
    def test_wrong_old_ref(self):
        self.oldref['object']['sha']='0'*40
        with self.assertRaises(Exception):self.failed()
    def test_wrong_old_failure_step(self):
        self.jobs['jobs'][0]['steps'][1]['conclusion']='success'
        with self.assertRaises(Exception):self.failed()
    def test_windows_entered(self):
        next(j for j in self.jobs['jobs'] if j['name']=='windows')['steps']=[{'number':20,'conclusion':'success'}]
        with self.assertRaises(Exception):self.failed()
    def test_windows_not_skipped(self):
        next(j for j in self.jobs['jobs'] if j['name']=='windows')['conclusion']='failure'
        with self.assertRaises(Exception):self.failed()
    def test_delivery_not_skipped(self):
        next(j for j in self.jobs['jobs'] if j['name']=='delivery-verification')['conclusion']='success'
        with self.assertRaises(Exception):self.failed()
    def test_artifact_extra(self):
        self.artifacts['total_count']=2;self.artifacts['artifacts'].append({'id':123,'name':'package'})
        with self.assertRaises(Exception):self.failed()
    def test_artifact_digest(self):
        self.artifact['digest']='sha256:'+'0'*64
        with self.assertRaises(Exception):self.failed()
    def test_wrong_archive(self):
        with self.assertRaises(Exception):validate_archive(b'not artifact')
    def test_prior_run_extra(self):
        self.oldhistory['total_count']=2;self.oldhistory['workflow_runs'].append(dict(self.old,id=999))
        with self.assertRaises(Exception):self.failed()
    def test_valid_current(self):self.current_ok()
    def test_current_retry_forbidden(self):
        self.env['GITHUB_RUN_ATTEMPT']='2'
        with self.assertRaises(Exception):self.current_ok()
    def test_current_wrong_parent(self):
        self.event['before']='0'*40
        with self.assertRaises(Exception):self.current_ok()
    def test_current_extra_workflow(self):
        self.history['total_count']=2;self.history['workflow_runs'].append(dict(self.current,id=1000))
        with self.assertRaises(Exception):self.current_ok()
    def test_missing_preconstruction(self):
        self.preflight['total_count']=1;self.preflight['workflow_runs'].pop()
        with self.assertRaises(Exception):self.current_ok()
    def test_failed_or_old_preconstruction(self):
        for status in ['failure',None]:
            self.preflight['workflow_runs'][0]['conclusion']=status
            with self.assertRaises(Exception):self.current_ok()
    def test_current_refs(self):
        validate_refs(self.sha,{'object':{'sha':self.sha}},{'object':{'sha':self.sha}})
        with self.assertRaises(Exception):validate_refs(self.sha,self.oldref,{'object':{'sha':self.sha}})
if __name__=='__main__':unittest.main()
