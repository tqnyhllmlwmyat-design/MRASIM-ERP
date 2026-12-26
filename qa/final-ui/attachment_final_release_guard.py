"""One newly authorized attachment correction after successful Build45 delivery."""
from __future__ import annotations
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from release_build_guard import require, complete_list, assert_tracked_worktree_clean
import expanded_final_recovery_guard as recovery
import expanded_final_release_guard as expanded
import corrected_release_build_guard as b41
import native_runtime_release_guard as b42
REPOSITORY='tqnyhllmlwmyat-design/MRASIM-ERP'
BASE='633bc936f79bd5fb68a3e1cf16acb0f0173bc2b3'
BASE_TREE='7de7f2bef2eddefc8df70c96a0ff30dc1213275c'
OLD_REF='refs/heads/release/mrasim-expanded-final-recovery'
REF='refs/heads/release/mrasim-attachment-final'
PREFLIGHT='qa/installer-attachment-final-preflight'
WORKFLOW_ID=452408998
OLD_RUN=51969787040
PREVIOUS_ARTIFACTS={
17920869082:('mrasim-offline-web-v2-private-qa',1196465429,'9d51f474fdef9a68b66b4086079b2e0dbdd7baae610faaf86a0846f47cef860c'),
17920827343:('MRASIM-Verified-Delivery',737,'9cec85d66d399c54226cd0aa9610a127cf7e2ff1ef0b142c83386aad09c95a0f')}
OVERLAY_RUN=51975693301
OVERLAY_SHA='13f21a1405b4552c4f75cf66f3e17e1f36e5d4ae'
OVERLAY_BRANCH='qa/final-installed-expanded-remote-source-overlay'
OVERLAY_WORKFLOW=469335781
OVERLAY_ARTIFACTS={
17922669565:('MRASIM-Engineering-Source-Overlay-Remote-external-SameHostFixtures',15942093,'9a1ab50dfd05d20a2c5a4b9a7657fdd753836af1b6f78435935f3726d6412167'),
17922493307:('MRASIM-Engineering-Source-Overlay-Remote-intent-SameHostFixtures',16532830,'6e588ebe511970dc9ddff1be9f664e2295b7df86e1324c94e5cbc3c02d005726')}
PRODUCT='src/sync/BranchAttachmentDelivery.php'
PRODUCT_BLOB='5e04ea3d3acca61a298b3925eb19a4f3ad42be5f'
EXACT_FILES={
    ".github/workflows/attachment-final-release-guard-qa.yml": "3f963db48e8cb2ded449c806252f9e0da603fe7f",
    ".github/workflows/branch-attachment-replica-qa.yml": "3b7ae60250b93e68d9164db4d5d088bd35c6c7f7",
    ".github/workflows/branch-attachment-spool-qa.yml": "10fcd2354aeed401ce492890e07b062fa60e7ebf",
    ".github/workflows/branch-external-access-combined-qa.yml": "ada9b5601e6fd14bc64726454f963138b39ceff9",
    ".github/workflows/branch-global-policy-network-qa.yml": "b7505508128bc93a0c6e9264a3180a145fec7d63",
    ".github/workflows/branch-global-policy-qa.yml": "816ed6684321b942c91cb0f3025b3edb153df511",
    ".github/workflows/branch-intent-network-qa.yml": "6bc4949b41e66825edff539bd87b714766529ee3",
    ".github/workflows/branch-runtime-bootstrap-qa.yml": "09865e913ee857057bc556e41a50e480e4628706",
    ".github/workflows/branch-runtime-receiver-qa.yml": "4cfbade2860d4651401265703e0807f682811d78",
    ".github/workflows/branch-runtime-sender-qa.yml": "40a1064da807e2c74d8b5aedebc5d96f04a2843f",
    ".github/workflows/branch-sync-worker-qa.yml": "c17c946d0987e8332f46635019aa56baa4a24640",
    ".github/workflows/branch-windows-runtime-qa.yml": "e1c59e56de1b620a1c2c6f620a31d7e62168089d",
    ".github/workflows/center-lease-receiver-qa.yml": "c8bf35a1752104418def3e61807415eb414ddabf",
    ".github/workflows/distributed-security-ui-qa.yml": "e5b6b8a42e495c4b4b5ac7eefe5b1017b189a467",
    ".github/workflows/expanded-external-visible-source-qa.yml": "45a7278343d042050557b9b80f34752e988e0206",
    ".github/workflows/expanded-intent-visible-source-qa.yml": "3abf46b60e9c4f76859980ed3d2bdccc0ffa3e47",
    ".github/workflows/global-policy-sync-ui-qa.yml": "d956d50e187c9d9018fa49533e39ae3372dc222d",
    ".github/workflows/installer-source-inventory-qa.yml": "169d1ac8177987d5d748054a685c909be86f4150",
    ".github/workflows/official-preconstruction-mirror-qa.yml": "d62e846e56a19c21d5819c99ae69d36978b66443",
    ".github/workflows/offline-web-v2-qa.yml": "81499b3c1a0319a19b59641eece5ef5aaf263398",
    ".github/workflows/windows-attachment-ca-path-qa.yml": "fd4ca0824d2810366759d4232ce299cbb51b2e1e",
    "qa/test-windows-attachment-ca-path.php": "d8ea601090771a03e579f25ddc2f21ecd8761a7b",
    "src/sync/BranchAttachmentDelivery.php": "5e04ea3d3acca61a298b3925eb19a4f3ad42be5f"
}
PREFLIGHT_PATHS=frozenset([
    ".github/workflows/attachment-final-release-guard-qa.yml",
    ".github/workflows/branch-attachment-replica-qa.yml",
    ".github/workflows/branch-attachment-spool-qa.yml",
    ".github/workflows/branch-external-access-combined-qa.yml",
    ".github/workflows/branch-global-policy-network-qa.yml",
    ".github/workflows/branch-global-policy-qa.yml",
    ".github/workflows/branch-intent-network-qa.yml",
    ".github/workflows/branch-runtime-bootstrap-qa.yml",
    ".github/workflows/branch-runtime-receiver-qa.yml",
    ".github/workflows/branch-runtime-sender-qa.yml",
    ".github/workflows/branch-sync-worker-qa.yml",
    ".github/workflows/branch-windows-runtime-qa.yml",
    ".github/workflows/center-lease-receiver-qa.yml",
    ".github/workflows/distributed-security-ui-qa.yml",
    ".github/workflows/expanded-external-visible-source-qa.yml",
    ".github/workflows/expanded-intent-visible-source-qa.yml",
    ".github/workflows/global-policy-sync-ui-qa.yml",
    ".github/workflows/installer-source-inventory-qa.yml",
    ".github/workflows/official-preconstruction-mirror-qa.yml",
    ".github/workflows/windows-attachment-ca-path-qa.yml"
])
GUARD_FILES={'qa/final-ui/attachment_final_release_guard.py','qa/final-ui/test_attachment_final_release_guard.py'}

def branch(ref):return ref.removeprefix('refs/heads/')
def validate_source(parent,parent_tree,paths,blobs):
    require(parent==BASE and parent_tree==BASE_TREE,'Attachment correction requires exact successful Build45 parent')
    require(len(paths)==len(set(EXACT_FILES)|GUARD_FILES) and set(paths)==set(EXACT_FILES)|GUARD_FILES and blobs==EXACT_FILES,'Attachment correction differs from reviewed paths/blobs')
    require({p for p in paths if p.startswith('src/')}=={PRODUCT} and blobs.get(PRODUCT)==PRODUCT_BLOB,'Production change is not the single reviewed canonical CA hunk')
def source_from_git():
    assert_tracked_worktree_clean()
    ancestry=subprocess.check_output(['git','rev-list','--parents','-n','1','HEAD'],text=True).split()
    require(len(ancestry)==2 and ancestry[1]==BASE,'Unexpected attachment source parent')
    tree=subprocess.check_output(['git','rev-parse',BASE+'^{tree}'],text=True).strip()
    paths=subprocess.check_output(['git','diff','--no-renames','--name-only','-z',BASE,'HEAD','--']).decode().split('\0')
    if paths[-1]=='':paths.pop()
    blobs={}
    for p in EXACT_FILES:
        line=subprocess.check_output(['git','ls-tree','HEAD','--',p],text=True).strip()
        m=re.fullmatch(r'100644 blob ([a-f0-9]{40})\t'+re.escape(p),line)
        require(m is not None,'Unexpected reviewed path type')
        blobs[p]=m.group(1)
    return ancestry[1],tree,paths,blobs
def validate_artifacts(meta,expected,run,sha,ref):
    require(set(meta)==set(expected),'Required exact artifact inventory differs')
    for id,(name,size,digest) in expected.items():
        a=meta[id];scope=a.get('workflow_run') or {}
        require(a.get('id')==id and a.get('name')==name and a.get('size_in_bytes')==size and a.get('digest')=='sha256:'+digest and a.get('expired') is False and scope.get('id')==run and scope.get('head_sha')==sha and scope.get('head_branch')==ref,'Immutable artifact metadata differs')
def validate_build45(run,oldref,history,artifacts):
    require(oldref.get('object',{}).get('sha')==BASE,'Successful Build45 ref changed')
    fields={'id':OLD_RUN,'run_number':45,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(OLD_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
    require(all(run.get(k)==v for k,v in fields.items()),'Build45 successful delivery differs')
    rows=complete_list(history,'workflow_runs')
    require(len(rows)==1 and all(rows[0].get(k)==v for k,v in fields.items()),'Build45 release history differs')
    validate_artifacts(artifacts,PREVIOUS_ARTIFACTS,OLD_RUN,BASE,branch(OLD_REF))
def validate_overlay(run,jobs,artifacts,blob):
    fields={'id':OVERLAY_RUN,'run_number':3,'workflow_id':OVERLAY_WORKFLOW,'head_sha':OVERLAY_SHA,'head_branch':OVERLAY_BRANCH,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
    require(all(run.get(k)==v for k,v in fields.items()) and blob==PRODUCT_BLOB,'Exact actual Build45 source overlay evidence differs')
    rows=complete_list(jobs,'jobs')
    require(len(rows)==2 and {j.get('id') for j in rows}=={160700419385,160700419711},'Overlay requires both actual visible jobs')
    for j in rows:
        prefix='actual-installed-remote-partial (external,' if j['id']==160700419385 else 'actual-installed-remote-partial (intent,'
        require(j.get('name','').startswith(prefix) and j.get('run_id')==OVERLAY_RUN and j.get('head_sha')==OVERLAY_SHA and j.get('status')=='completed' and j.get('conclusion')=='success','Overlay lane not exact actual success')
    validate_artifacts(artifacts,OVERLAY_ARTIFACTS,OVERLAY_RUN,OVERLAY_SHA,OVERLAY_BRANCH)
def validate_preflight(sha,history):
    rows=complete_list(history,'workflow_runs')
    require(len(rows)==len(PREFLIGHT_PATHS) and {r.get('path') for r in rows}==PREFLIGHT_PATHS and len({r.get('id') for r in rows})==len(rows),'Exact attachment affected regression workflow inventory differs')
    for r in rows:
        fields={'head_sha':sha,'head_branch':PREFLIGHT,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
        require(all(r.get(k)==v for k,v in fields.items()),'Missing exact first-attempt affected regression success')
def validate_refs(sha,release,preflight):
    require(release.get('object',{}).get('sha')==sha and preflight.get('object',{}).get('sha')==sha,'Dedicated attachment release and preflight refs differ')
def validate_release(env,sha,tree,event,history,preflight):
    require(env.get('GITHUB_REPOSITORY')==REPOSITORY and env.get('GITHUB_REF')==REF and env.get('GITHUB_EVENT_NAME')=='push' and env.get('GITHUB_RUN_ATTEMPT')=='1','Attachment package restricted to one authorized push')
    require(re.fullmatch(r'[a-f0-9]{40}',sha) and re.fullmatch(r'[a-f0-9]{40}',tree) and sha==env.get('GITHUB_SHA') and sha!=BASE,'Attachment immutable source identity differs')
    fields={'ref':REF,'before':BASE,'after':sha,'created':False,'deleted':False,'forced':False}
    require(all(event.get(k)==v and type(event.get(k)) is type(v) for k,v in fields.items()),'Attachment release requires one exact nonforce fast-forward')
    validate_preflight(sha,preflight)
    rows=complete_list(history,'workflow_runs')
    if not rows:raise LookupError('Current authorized push not yet visible')
    require(len(rows)==1,'Attachment release already has run history; no retry')
    r=rows[0];expected={'id':int(env['GITHUB_RUN_ID']),'run_number':46,'workflow_id':WORKFLOW_ID,'head_sha':sha,'head_branch':branch(REF),'event':'push','run_attempt':1}
    require(env['GITHUB_RUN_NUMBER']=='46' and all(r.get(k)==v for k,v in expected.items()) and r.get('status') in ('queued','in_progress') and r.get('conclusion') is None,'Attachment release is not one live first attempt')
def main(source_only=False):
    env=os.environ;require(env.get('GITHUB_REPOSITORY')==REPOSITORY,'Wrong repository')
    validate_source(*source_from_git())
    headers={'Authorization':'Bearer '+env['MRASIM_RELEASE_ACTIONS_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Attachment-Final'}
    base='https://api.github.com/repos/'+REPOSITORY
    def request(path,query=None):
        url=base+path+('?' + urllib.parse.urlencode(query) if query else '')
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=20) as res:return json.load(res)
    for guard in [b41,b42,expanded]:
        guard.validate_previous(request('/actions/runs/'+str(guard.OLD_RUN)),request('/git/ref/heads/'+guard.branch(guard.OLD_REF)),{i:request('/actions/artifacts/'+str(i)) for i in guard.PREVIOUS_ARTIFACTS})
    require(request('/git/ref/heads/'+expanded.PREFLIGHT).get('object',{}).get('sha')==recovery.BASE,'Original engineering preflight ref changed')
    expanded.validate_preflight(recovery.BASE,request('/actions/runs',{'event':'push','branch':expanded.PREFLIGHT,'head_sha':recovery.BASE,'per_page':100}))
    recovery.validate_failed(request('/actions/runs/'+str(recovery.FAILED_RUN)),request('/git/ref/heads/'+recovery.branch(recovery.FAILED_REF)),request('/actions/workflows/offline-web-v2-qa.yml/runs',{'event':'push','branch':recovery.branch(recovery.FAILED_REF),'per_page':100}),request('/actions/runs/'+str(recovery.FAILED_RUN)+'/jobs',{'filter':'all','per_page':100}),request('/actions/runs/'+str(recovery.FAILED_RUN)+'/artifacts',{'per_page':100}),request('/actions/artifacts/'+str(recovery.DIAGNOSTIC_ID)))
    opener=urllib.request.build_opener(recovery.SafeRedirect())
    with opener.open(urllib.request.Request(base+'/actions/artifacts/'+str(recovery.DIAGNOSTIC_ID)+'/zip',headers=headers),timeout=30) as res:raw=res.read(recovery.DIAGNOSTIC_SIZE+1)
    recovery.validate_archive(raw)
    require(request('/git/ref/heads/'+recovery.PREFLIGHT).get('object',{}).get('sha')==BASE,'Successful Build45 preconstruction ref changed')
    recovery.validate_preflight(BASE,request('/actions/runs',{'event':'push','branch':recovery.PREFLIGHT,'head_sha':BASE,'per_page':100}))
    validate_build45(request('/actions/runs/'+str(OLD_RUN)),request('/git/ref/heads/'+branch(OLD_REF)),request('/actions/workflows/offline-web-v2-qa.yml/runs',{'event':'push','branch':branch(OLD_REF),'per_page':100}),{i:request('/actions/artifacts/'+str(i)) for i in PREVIOUS_ARTIFACTS})
    blob=request('/contents/qa/final-installed-remote/overlay/BranchAttachmentDelivery.php',{'ref':OVERLAY_SHA}).get('sha')
    validate_overlay(request('/actions/runs/'+str(OVERLAY_RUN)),request('/actions/runs/'+str(OVERLAY_RUN)+'/jobs',{'filter':'all','per_page':100}),{i:request('/actions/artifacts/'+str(i)) for i in OVERLAY_ARTIFACTS},blob)
    print('PASS exact single reviewed CA path correction tested on actual Build45 both remote visible lanes; prior41-43/45 deliveries and failed44/82 original preflights preserved')
    if source_only:
        require(env.get('GITHUB_REF')=='refs/heads/'+PREFLIGHT and env.get('GITHUB_EVENT_NAME')=='push','Source-only attachment preflight scope differs')
        return
    sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],text=True).strip()
    with open(env['GITHUB_EVENT_PATH'],encoding='utf-8') as f:event=json.load(f)
    checks=request('/actions/runs',{'event':'push','branch':PREFLIGHT,'head_sha':sha,'per_page':100})
    validate_refs(sha,request('/git/ref/heads/'+branch(REF)),request('/git/ref/heads/'+PREFLIGHT))
    for n in range(6):
        history=request('/actions/workflows/offline-web-v2-qa.yml/runs',{'event':'push','branch':branch(REF),'per_page':100})
        try:
            validate_release(env,sha,tree,event,history,checks)
            print('Approved one exact corrected attachment installer after all '+str(len(PREFLIGHT_PATHS))+' affected/preconstruction checks')
            return
        except LookupError:
            if n==5:raise
            time.sleep(5)
if __name__=='__main__':
    try:main('--source-only' in sys.argv)
    except Exception as exc:
        print('Attachment final release guard failed: '+type(exc).__name__+': '+str(exc),file=sys.stderr);sys.exit(1)
