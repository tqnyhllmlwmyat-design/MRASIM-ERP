import copy, hashlib, json, subprocess, tempfile, unittest
from pathlib import Path
from release_build_guard import (
    verify_recovery, verify_failed_run, read_official_artifacts, verify_recovery_source, strict_manifest,
    assert_tracked_worktree_clean, git_changed_paths,
    RECOVERY_FILES, RECOVERY_MANIFEST, RECOVERY_ONLINE, RECOVERY_PREDECESSOR,
    RELEASE_REF, FAILED_RUN_ID, FAILED_RUN_NUMBER, FAILED_WORKFLOW_ID,
    FAILED_WINDOWS_JOB_ID, FAILED_JOBS, FAILED_ARTIFACTS,
)

class ControlledRecoveryGuard(unittest.TestCase):
    def setUp(self):
        self.commit='a'*40; self.tree='b'*40
        self.env={'GITHUB_REF':RELEASE_REF,'GITHUB_EVENT_NAME':'push','GITHUB_RUN_ATTEMPT':'1',
                  'GITHUB_SHA':self.commit,'GITHUB_RUN_ID':'888','GITHUB_RUN_NUMBER':'41'}
        self.event={'ref':RELEASE_REF,'before':RECOVERY_PREDECESSOR,'after':self.commit,
                    'created':False,'deleted':False,'forced':False}
        def run(id,number,sha,status,conclusion):
            return {'id':id,'run_number':number,'workflow_id':FAILED_WORKFLOW_ID,'head_sha':sha,
                    'head_branch':RELEASE_REF.removeprefix('refs/heads/'),'event':'push','run_attempt':1,
                    'status':status,'conclusion':conclusion}
        self.old=run(FAILED_RUN_ID,FAILED_RUN_NUMBER,RECOVERY_PREDECESSOR,'completed','failure')
        self.current=run(888,41,self.commit,'in_progress',None)
        self.history={'total_count':2,'workflow_runs':[self.current,copy.deepcopy(self.old)]}
        self.jobs={'total_count':len(FAILED_JOBS),'jobs':[]}
        for id,(name,conclusion) in FAILED_JOBS.items():
            job={'id':id,'name':name,'status':'completed','conclusion':conclusion,'run_id':FAILED_RUN_ID,'run_attempt':1,'head_sha':RECOVERY_PREDECESSOR}
            if id==FAILED_WINDOWS_JOB_ID:
                names={5:'Reject invalid encoding and syntax in every tracked Windows script',
                       17:'Recheck controlled release pin before entering installer construction',
                       18:'Build and test Windows offline package',19:'Verify Windows visual evidence'}
                job['steps']=[{'number':i,'name':names.get(i,'Skipped step '+str(i)),
                               'status':'completed','conclusion':'failure' if i==5 else 'skipped'} for i in range(5,20)]
            self.jobs['jobs'].append(job)
        self.artifacts={'total_count':len(FAILED_ARTIFACTS),'artifacts':[
            {'id':id,'name':name,'size_in_bytes':size,'digest':'sha256:'+digest,'expired':False,
             'workflow_run':{'id':FAILED_RUN_ID,'head_sha':RECOVERY_PREDECESSOR,'head_branch':RELEASE_REF.removeprefix('refs/heads/')}}
            for id,(name,size,digest) in FAILED_ARTIFACTS.items()]}
        self.parent=RECOVERY_PREDECESSOR;self.changed=sorted(RECOVERY_FILES)
        self.old_online='[Setup]\nTest=\u0627\n'.encode('utf-8')
        self.values={p:p.encode('utf-8') for p in RECOVERY_FILES-{RECOVERY_MANIFEST}}
        self.values[RECOVERY_ONLINE]=b'\xef\xbb\xbf'+self.old_online
        self.manifest={'v':1,'purpose':'MRASIM_PRECONSTRUCTION_ENCODING_RECOVERY','predecessor':RECOVERY_PREDECESSOR,
                       'failed_run_id':FAILED_RUN_ID,'failed_windows_job_id':FAILED_WINDOWS_JOB_ID,
                       'files':{p:hashlib.sha256(b).hexdigest() for p,b in self.values.items()}}
    def verify(self):
        return verify_recovery(self.env,self.commit,self.tree,self.event,self.history,self.old,self.jobs,self.artifacts,
                               self.parent,self.changed,self.manifest,self.values,self.old_online)
    def win(self):
        return next(j for j in self.jobs['jobs'] if j['id']==FAILED_WINDOWS_JOB_ID)
    def step(self,n):
        return next(s for s in self.win()['steps'] if s['number']==n)
    def fail(self):
        with self.assertRaises(ValueError): self.verify()
    def test_exact_corrective_first_attempt(self): self.assertTrue(self.verify())
    def test_wrong_old_conclusion(self):
        self.old['conclusion']='success';self.fail()
    def test_old_run_already_retried(self):
        self.old['run_attempt']=2;self.fail()
    def test_wrong_old_workflow(self):
        self.old['workflow_id']+=1;self.fail()
    def test_wrong_failed_gate(self):
        self.step(5)['conclusion']='success';self.fail()
    def test_wrong_gate_name(self):
        self.step(5)['name']='Other gate';self.fail()
    def test_prior_construction_started(self):
        self.step(18)['conclusion']='success';self.fail()
    def test_prior_construction_cancelled(self):
        self.step(18)['conclusion']='cancelled';self.fail()
    def test_missing_construction_metadata(self):
        self.win()['steps'].remove(self.step(18));self.fail()
    def test_post_gate_step_not_skipped(self):
        self.step(17)['conclusion']='success';self.fail()
    def test_delivery_not_skipped(self):
        next(j for j in self.jobs['jobs'] if j['name']=='delivery-verification')['conclusion']='success';self.fail()
    def test_missing_old_job(self):
        self.jobs['jobs'].pop();self.jobs['total_count']-=1;self.fail()
    def test_extra_old_artifact_even_diagnostic(self):
        self.artifacts['artifacts'].append(dict(self.artifacts['artifacts'][0],id=123));self.artifacts['total_count']+=1;self.fail()
    def test_package_named_artifact_rejected(self):
        self.artifacts['artifacts'][0]['name']='mrasim-offline-web-v2-private-qa';self.fail()
    def test_changed_artifact_digest(self):
        self.artifacts['artifacts'][0]['digest']='sha256:'+'0'*64;self.fail()
    def test_expired_or_missing_artifact(self):
        self.artifacts['artifacts'][0]['expired']=True;self.fail()
    def test_additional_release_workflow_rejected(self):
        self.history['workflow_runs'].append(dict(self.current,id=889,run_number=42,head_sha='c'*40))
        self.history['total_count']+=1;self.fail()
    def test_current_not_yet_visible_retries_without_bypass(self):
        self.history={'total_count':1,'workflow_runs':[copy.deepcopy(self.old)]}
        with self.assertRaises(LookupError):self.verify()
    def test_incomplete_official_metadata(self):
        self.history['total_count']=99;self.fail()
    def test_wrong_release_ref(self):
        self.env['GITHUB_REF']='refs/heads/main';self.fail()
    def test_rerun_manually_dispatched_or_created(self):
        for key,value in [('GITHUB_RUN_ATTEMPT','2'),('GITHUB_EVENT_NAME','workflow_dispatch')]:
            with self.subTest(key=key):
                original=self.env[key];self.env[key]=value;self.fail();self.env[key]=original
        for field in ('created','forced','deleted'):
            self.event[field]=True;self.fail();self.event[field]=False
    def test_next_recovery_attempt_rejected(self):
        self.event['before']=self.commit;self.fail()
    def test_wrong_source_parent(self):
        self.parent='f'*40;self.fail()
    def test_altered_after_ref(self):
        self.event['after']='c'*40;self.fail()
    def test_bom_plus_other_bytes_rejected_even_with_manifest_hash(self):
        self.values[RECOVERY_ONLINE]+=b'\n'
        self.manifest['files'][RECOVERY_ONLINE]=hashlib.sha256(self.values[RECOVERY_ONLINE]).hexdigest()
        self.fail()
    def test_missing_bom_even_with_manifest_hash(self):
        self.values[RECOVERY_ONLINE]=self.old_online
        self.manifest['files'][RECOVERY_ONLINE]=hashlib.sha256(self.old_online).hexdigest()
        self.fail()
    def test_manifest_missing_path(self):
        self.manifest['files'].pop(RECOVERY_ONLINE);self.fail()
    def test_manifest_extra_path(self):
        self.manifest['files']['src/evil.php']='0'*64;self.fail()
    def test_manifest_changed_hash(self):
        self.manifest['files'][RECOVERY_ONLINE]='0'*64;self.fail()
    def test_manifest_self_declared_extra_path_cannot_allow_source(self):
        self.changed.append('src/evil.php');self.values['src/evil.php']=b'new'
        self.manifest['files']['src/evil.php']=hashlib.sha256(b'new').hexdigest();self.fail()
    def test_duplicate_manifest_key_rejected(self):
        with self.assertRaises(ValueError): strict_manifest(b'{"v":1,"v":2}')
    def test_missing_required_manifest_file(self):
        self.changed.remove(RECOVERY_MANIFEST);self.fail()
    def test_run_scoped_list_and_individual_exact_details(self):
        listed=copy.deepcopy(self.artifacts)
        for row in listed['artifacts']:row.pop('workflow_run')
        def request(path,query=None):
            if path.endswith('/artifacts'):return listed
            id=int(path.rsplit('/',1)[1])
            return next(a for a in self.artifacts['artifacts'] if a['id']==id)
        verify_failed_run(self.old,self.jobs,read_official_artifacts(request))
    def test_official_detail_scope_missing_rejected(self):
        listed=copy.deepcopy(self.artifacts)
        for row in listed['artifacts']:row.pop('workflow_run')
        def request(path,query=None):
            if path.endswith('/artifacts'):return listed
            id=int(path.rsplit('/',1)[1]);row=copy.deepcopy(next(a for a in listed['artifacts'] if a['id']==id));return row
        with self.assertRaises(ValueError):read_official_artifacts(request)
    def test_official_detail_differs_from_list_rejected(self):
        def request(path,query=None):
            if path.endswith('/artifacts'):return self.artifacts
            id=int(path.rsplit('/',1)[1]);row=copy.deepcopy(next(a for a in self.artifacts['artifacts'] if a['id']==id));row['size_in_bytes']+=1;return row
        with self.assertRaises(ValueError):read_official_artifacts(request)
class RecoveryGitSourceInvariant(unittest.TestCase):
    def git(self, path, *args):
        return subprocess.check_output(['git','-C',str(path),*args],stderr=subprocess.DEVNULL).decode().strip()
    def init(self,path):
        self.git(path,'init','-q')
        self.git(path,'config','user.email','qa@example.invalid')
        self.git(path,'config','user.name','QA')
        (path/'old-source.php').write_bytes(b'<?php // original tracked source\n')
        self.git(path,'add','old-source.php')
        self.git(path,'commit','-qm','synthetic initial source')
        return self.git(path,'rev-parse','HEAD')
    def test_no_renames_captures_removed_and_added_paths(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d);parent=self.init(path)
            (path/'old-source.php').rename(path/'allowed-target.php')
            self.git(path,'add','-A');self.git(path,'commit','-qm','synthetic rename')
            self.assertEqual(set(git_changed_paths(parent,path)),{'old-source.php','allowed-target.php'})
    def test_clean_untracked_runtime_allowed_but_dirty_source_refused(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d);self.init(path)
            (path/'runtime-output.tmp').write_bytes(b'synthetic output')
            assert_tracked_worktree_clean(path)
            (path/'old-source.php').write_bytes(b'<?php // unapproved edit\n')
            with self.assertRaises(ValueError):assert_tracked_worktree_clean(path)
            self.git(path,'add','old-source.php')
            with self.assertRaises(ValueError):assert_tracked_worktree_clean(path)
