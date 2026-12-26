"""One authorized recovery after Build44 stopped before construction. No prior release mutation."""
from __future__ import annotations
import hashlib, io, json, os, re, subprocess, sys, time, urllib.parse, urllib.request, zipfile
from release_build_guard import require, complete_list, assert_tracked_worktree_clean
import expanded_final_release_guard as previous
import corrected_release_build_guard as b41
import native_runtime_release_guard as b42

REPOSITORY='tqnyhllmlwmyat-design/MRASIM-ERP'
BASE='a8b7f9ce7d6bf8d478c89cb931857dde9f8eff0f'
BASE_TREE='b923ab5e59766bf770e9b34e58a98e173190276c'
FAILED_REF='refs/heads/release/mrasim-expanded-final'
REF='refs/heads/release/mrasim-expanded-final-recovery'
PREFLIGHT='qa/official-build44-final-recovery-preflight'
WORKFLOW_ID=452408998
FAILED_RUN=51967885285
DIAGNOSTIC_ID=17919477751
DIAGNOSTIC_SIZE=398934
DIAGNOSTIC_SHA='42881b246ee6bd445a4d0dd2af27ed0053efa33bfc239884e01bc60be6677ddc'
JOBS={160675781910:'wizard-ui',160676065951:'api-acceptance',160676066172:'cloud-acceptance',160676066701:'branch-acceptance',160676067971:'record-ui-only-rebuilt',160676067997:'windows',160676068281:'android-identity-runtime',160676068571:'record-updated-installer',160676068691:'delivery-verification'}
PREFLIGHT_PATHS=frozenset({'.github/workflows/official-preconstruction-mirror-qa.yml','.github/workflows/official-recovery-release-guard-qa.yml'})
APPROVED={'src/tests/offline-drafts.mjs','.github/workflows/official-preconstruction-mirror-qa.yml','.github/workflows/official-recovery-release-guard-qa.yml','.github/workflows/offline-web-v2-qa.yml'}
EXACT_FILES={
    ".github/workflows/official-preconstruction-mirror-qa.yml": "5080ae189be43fe90f2208dcbfc13b43678065e7",
    ".github/workflows/official-recovery-release-guard-qa.yml": "867d23ef7750807beceeb66b46dbcd68edf9f94a",
    ".github/workflows/offline-web-v2-qa.yml": "740f9576b0afeac5ca56ca6015104885aed56181",
    "src/tests/offline-drafts.mjs": "b0ce4a0329daddbbf476f5b7bc58c54425425cea"
}
GUARD_FILES={'qa/final-ui/expanded_final_recovery_guard.py','qa/final-ui/test_expanded_final_recovery_guard.py'}

def branch(ref):return ref.removeprefix('refs/heads/')
def validate_source(parent,parent_tree,paths,blobs):
    require(parent==BASE and parent_tree==BASE_TREE,'Recovery must be a direct child of immutable failed source')
    require(set(EXACT_FILES)==APPROVED and len(paths)==len(APPROVED|GUARD_FILES) and set(paths)==APPROVED|GUARD_FILES,'Recovery may change only reviewed QA fixture and guarded workflow files')
    require(blobs==EXACT_FILES,'Recovery fixture or workflow differs from reviewed bytes')
def source_from_git():
    assert_tracked_worktree_clean()
    ancestry=subprocess.check_output(['git','rev-list','--parents','-n','1','HEAD'],text=True).split()
    require(len(ancestry)==2 and ancestry[1]==BASE,'Unexpected source parent')
    tree=subprocess.check_output(['git','rev-parse',BASE+'^{tree}'],text=True).strip()
    paths=subprocess.check_output(['git','diff','--no-renames','--name-only','-z',BASE,'HEAD','--']).decode().split('\0')
    if paths[-1]=='':paths.pop()
    blobs={}
    for p in APPROVED:
        line=subprocess.check_output(['git','ls-tree','HEAD','--',p],text=True).strip()
        m=re.fullmatch(r'100644 blob ([a-f0-9]{40})\t'+re.escape(p),line)
        require(m is not None,'Unexpected recovery file type')
        blobs[p]=m.group(1)
    return ancestry[1],tree,paths,blobs
def validate_diagnostic(a):
    scope=a.get('workflow_run') or {}
    require(a.get('id')==DIAGNOSTIC_ID and a.get('name')=='mrasim-desktop-ui-review' and a.get('size_in_bytes')==DIAGNOSTIC_SIZE and a.get('digest')=='sha256:'+DIAGNOSTIC_SHA and a.get('expired') is False and scope.get('id')==FAILED_RUN and scope.get('head_sha')==BASE and scope.get('head_branch')==branch(FAILED_REF),'Failed run diagnostic identity differs')
def validate_archive(raw):
    require(len(raw)==DIAGNOSTIC_SIZE and hashlib.sha256(raw).hexdigest()==DIAGNOSTIC_SHA,'Failed run diagnostic archive digest differs')
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names=z.namelist()
        require(len(names)==4 and set(names)=={'control-1440.png','control-430.png','install-1440.png','install-430.png'} and z.testzip() is None,'Failed run contains unexpected archive member or bad CRC')
        print('PASS exact four desktop diagnostics only; no installer/delivery receipt')
def validate_failed(run,failed_ref,history,jobs,artifacts,artifact):
    require(failed_ref.get('object',{}).get('sha')==BASE,'Failed release ref changed')
    fields={'id':FAILED_RUN,'run_number':44,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(FAILED_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'failure'}
    require(all(run.get(k)==v for k,v in fields.items()),'Failed Build44 run identity differs')
    rows=complete_list(history,'workflow_runs')
    require(len(rows)==1 and all(rows[0].get(k)==v for k,v in fields.items()),'Failed release already has unexpected run history')
    rows=complete_list(jobs,'jobs')
    require(len(rows)==len(JOBS) and {j.get('id'):j.get('name') for j in rows}==JOBS,'Unexpected failed release jobs')
    for j in rows:
        require(j.get('status')=='completed' and j.get('run_id')==FAILED_RUN and j.get('head_sha')==BASE and j.get('run_attempt',1)==1,'Unexpected failure job scope')
        if j['name']=='wizard-ui':
            require(j.get('conclusion')=='failure','Wizard did not fail before construction')
            steps=j.get('steps') or []
            by={s.get('number'):s for s in steps}
            require(by.get(7,{}).get('name')=='Verify newly authorized integrated final release and exact engineering preflight' and by[7].get('conclusion')=='success' and by.get(15,{}).get('name')=='Run node --test src/tests/offline-drafts.mjs src/tests/form-command-identity.mjs src/tests/supplier-portal-navigation.mjs' and by[15].get('status')=='completed' and by[15].get('conclusion')=='failure','Wrong exact preconstruction failure')
        else:
            require(j.get('conclusion')=='skipped' and not j.get('steps'),'Construction or other later job was entered')
    rows=complete_list(artifacts,'artifacts')
    require(len(rows)==1,'Failed run contains another artifact; recovery forbidden')
    validate_diagnostic(rows[0]);validate_diagnostic(artifact)
def validate_preflight(sha,history):
    rows=complete_list(history,'workflow_runs')
    require(len(rows)==len(PREFLIGHT_PATHS) and {r.get('path') for r in rows}==PREFLIGHT_PATHS and len({r.get('id') for r in rows})==len(rows),'Recovery exact preconstruction workflow inventory differs')
    for r in rows:
        fields={'head_sha':sha,'head_branch':PREFLIGHT,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
        require(all(r.get(k)==v for k,v in fields.items()),'Missing exact first-attempt recovery preflight success')
def validate_release(env,sha,tree,event,history,preflight):
    require(env.get('GITHUB_REPOSITORY')==REPOSITORY and env.get('GITHUB_REF')==REF and env.get('GITHUB_EVENT_NAME')=='push' and env.get('GITHUB_RUN_ATTEMPT')=='1','Recovery restricted to one authorized push')
    require(re.fullmatch(r'[a-f0-9]{40}',sha) and re.fullmatch(r'[a-f0-9]{40}',tree) and sha==env.get('GITHUB_SHA') and sha!=BASE,'Recovery immutable source identity differs')
    fields={'ref':REF,'before':BASE,'after':sha,'created':False,'deleted':False,'forced':False}
    require(all(event.get(k)==v and type(event.get(k)) is type(v) for k,v in fields.items()),'Recovery requires one exact nonforce fast-forward')
    validate_preflight(sha,preflight)
    rows=complete_list(history,'workflow_runs')
    if not rows:raise LookupError('Current recovery push not yet visible')
    require(len(rows)==1,'Recovery already has workflow history; no retry')
    r=rows[0]
    expected={'id':int(env['GITHUB_RUN_ID']),'run_number':45,'workflow_id':WORKFLOW_ID,'head_sha':sha,'head_branch':branch(REF),'event':'push','run_attempt':1}
    require(env['GITHUB_RUN_NUMBER']=='45' and all(r.get(k)==v for k,v in expected.items()) and r.get('status') in ('queued','in_progress') and r.get('conclusion') is None,'Current recovery not the one live first attempt')
def validate_refs(sha,release,preflight):
    require(release.get('object',{}).get('sha')==sha and preflight.get('object',{}).get('sha')==sha,'Recovery dedicated refs differ')
class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        require(urllib.parse.urlsplit(newurl).scheme=='https','Non-TLS artifact redirect')
        new=super().redirect_request(req,fp,code,msg,headers,newurl)
        if new is not None:new.remove_header('Authorization')
        return new
def main(source_only=False):
    env=os.environ
    require(env.get('GITHUB_REPOSITORY')==REPOSITORY,'Wrong repository')
    validate_source(*source_from_git())
    headers={'Authorization':'Bearer '+env['MRASIM_RELEASE_ACTIONS_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Final-Recovery'}
    base='https://api.github.com/repos/'+REPOSITORY
    def request(path,query=None):
        url=base+path+('?' + urllib.parse.urlencode(query) if query else '')
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=20) as res:return json.load(res)
    for guard in [b41,b42,previous]:
        guard.validate_previous(request('/actions/runs/'+str(guard.OLD_RUN)),request('/git/ref/heads/'+guard.branch(guard.OLD_REF)),{i:request('/actions/artifacts/'+str(i)) for i in guard.PREVIOUS_ARTIFACTS})
    require(request('/git/ref/heads/'+previous.PREFLIGHT).get('object',{}).get('sha')==BASE,'Original exact preflight ref changed')
    previous.validate_preflight(BASE,request('/actions/runs',{'event':'push','branch':previous.PREFLIGHT,'head_sha':BASE,'per_page':100}))
    validate_failed(request('/actions/runs/'+str(FAILED_RUN)),request('/git/ref/heads/'+branch(FAILED_REF)),request('/actions/workflows/offline-web-v2-qa.yml/runs',{'event':'push','branch':branch(FAILED_REF),'per_page':100}),request('/actions/runs/'+str(FAILED_RUN)+'/jobs',{'filter':'all','per_page':100}),request('/actions/runs/'+str(FAILED_RUN)+'/artifacts',{'per_page':100}),request('/actions/artifacts/'+str(DIAGNOSTIC_ID)))
    opener=urllib.request.build_opener(SafeRedirect())
    with opener.open(urllib.request.Request(base+'/actions/artifacts/'+str(DIAGNOSTIC_ID)+'/zip',headers=headers),timeout=30) as res:raw=res.read(DIAGNOSTIC_SIZE+1)
    validate_archive(raw)
    print('PASS exact QA-only recovery, prior three package deliveries preserved, all82 original preflight workflows, failed Build44 before construction')
    if source_only:
        require(env.get('GITHUB_REF')=='refs/heads/'+PREFLIGHT and env.get('GITHUB_EVENT_NAME')=='push','Source-only recovery scope differs')
        return
    sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],text=True).strip()
    with open(env['GITHUB_EVENT_PATH'],encoding='utf-8') as f:event=json.load(f)
    checks=request('/actions/runs',{'event':'push','branch':PREFLIGHT,'head_sha':sha,'per_page':100})
    validate_refs(sha,request('/git/ref/heads/'+branch(REF)),request('/git/ref/heads/'+PREFLIGHT))
    for n in range(6):
        history=request('/actions/workflows/offline-web-v2-qa.yml/runs',{'event':'push','branch':branch(REF),'per_page':100})
        try:
            validate_release(env,sha,tree,event,history,checks)
            print('Approved one newly authorized recovery after exact preconstruction mirror and guard')
            return
        except LookupError:
            if n==5:raise
            time.sleep(5)
if __name__=='__main__':
    try:main('--source-only' in sys.argv)
    except Exception as exc:
        print('Final recovery guard failed: '+type(exc).__name__+': '+str(exc),file=sys.stderr);sys.exit(1)
