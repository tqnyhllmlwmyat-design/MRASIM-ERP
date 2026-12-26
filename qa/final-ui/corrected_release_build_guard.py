"""One newly authorized corrected installer. Historical Build40/41 guard remains unchanged."""
from __future__ import annotations
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from release_build_guard import require, complete_list, assert_tracked_worktree_clean

REPOSITORY='tqnyhllmlwmyat-design/MRASIM-ERP'
BASE='bf3b5b46be3b88e9a123c60d41d5f1db966eb1ab'
OLD_REF='refs/heads/release/mrasim-independent-final'
REF='refs/heads/release/mrasim-corrected-final'
PREFLIGHT='qa/installer-corrected-final-preflight-v2'
WORKFLOW_ID=452408998
OLD_RUN=51891172823
EXACT_FILES={
    "qa/diagnose-build41-vc.ps1": "d6ae29b581110e7a61931c5c2916a954beae2ce7",
    "qa/final-ui/independent-setup-uia.ps1": "b3717c663ce224701708eae8344ce7d9cc7d8384",
    "qa/test-corrected-preparation-pinned.ps1": "6f6cb626ff3f581c9c2b00e5c699d46179acf57f",
    "qa/test-inno-current-attempt-fixture.ps1": "d1d47ad561fbdbc3e4060b4c21e4f6e94975fdad",
    "qa/test-installer-current-attempt.cs": "8fa27a9542fe6756e41700082491528ecf6ce859",
    "qa/test-installer-error-state.py": "dbe195a9235a21e1690f09a236aeb032e5f7bee1",
    "qa/test-installer-log-isolation.ps1": "07278108b0c475e5b729cde4d38ccfb98c4cabe2",
    "qa/test-native-authenticode-module.ps1": "67dd150066097371f32fe3c595af86fd768d29c3",
    "qa/test-offline-module-free-hash.ps1": "cb90c666f41b8decf40d620991cddfb94b64cf9a",
    "src/deployment/windows/Branch-Release-Guard.ps1": "ebf44d6ec11185028954a4198d74b9f1d8ad0ea9",
    "src/deployment/windows/Branch-Release.ps1": "bb82f2abd21a00bc142d9d5af4161258bc2026a4",
    "src/deployment/windows/Branch-Renewal-Actions.ps1": "f2a59b2bba5be8c1498a870cf9f74f98e25df57b",
    "src/deployment/windows/Branch-Seed-Stage.ps1": "3185670a45ddf697abeb7bb08c9c1681321bf1df",
    "src/deployment/windows/Branch-Staged-Actions.ps1": "b57aad0bf3f982b06591d218e2ed02f4c7528faa",
    "src/deployment/windows/Export-Android.ps1": "03f81e9d1fec0ed5ee091e67ffc0811aea9b94c5",
    "src/deployment/windows/Installer-Source-Inventory.json": "053bc1a588820a3f13ed4b6428b150e3950c3f4e",
    "src/deployment/windows/InstallerHost.cs": "19d3b74bd1df5fdcfd9f6c5cc51dc11c24c6944c",
    "src/deployment/windows/Management-Bridge.ps1": "dcc6dc2bd9f5621ab15aa1c8b7240829ef00e070",
    "src/deployment/windows/Prepare-Offline.ps1": "90f67108942ea28564653475d7dbe511ee2cbaae",
    "src/deployment/windows/Provision-Runtime.ps1": "18c6adf142308976954491bd2331a9e249e12823",
    "src/deployment/windows/Renew-BranchLease.ps1": "a04bddf38b52399d5897d623b833c63e89ea85fc",
    "src/deployment/windows/Runtime-Authenticode.ps1": "e38555988496beb3244857091fae290415395bd9",
    "src/deployment/windows/Runtime-FileSha256.ps1": "227e906441fdc2bd60443e64c8bcaedcb385b836",
    "src/deployment/windows/Stage-InstallerSource.ps1": "24e870496cd289ccdb55f0b5ff8e3d84fa43f941",
    "src/deployment/windows/setup.iss": "5d3e3dabde40c8960d7729d247b7d8274034ad96",
    "src/public/js/windows-install.js": "6c7f3daa27646937d02cda48ed4a52d8765c5d52"
}
PREFLIGHT_PATHS=frozenset([
    ".github/workflows/android-target-authority-qa.yml",
    ".github/workflows/android-webview-compatibility-qa.yml",
    ".github/workflows/api-security-qa.yml",
    ".github/workflows/branch-activation-grant-qa.yml",
    ".github/workflows/branch-attachment-replica-qa.yml",
    ".github/workflows/branch-attachment-spool-qa.yml",
    ".github/workflows/branch-authority-development.yml",
    ".github/workflows/branch-authority-state-qa.yml",
    ".github/workflows/branch-caddy-receiver-qa.yml",
    ".github/workflows/branch-central-enrollment-qa.yml",
    ".github/workflows/branch-central-fence-qa.yml",
    ".github/workflows/branch-central-fence-ui-qa.yml",
    ".github/workflows/branch-central-topology-qa.yml",
    ".github/workflows/branch-central-topology-ui-qa.yml",
    ".github/workflows/branch-credential-owner-ui-qa.yml",
    ".github/workflows/branch-fresh-seed-export-qa.yml",
    ".github/workflows/branch-fresh-seed-qa.yml",
    ".github/workflows/branch-global-policy-network-qa.yml",
    ".github/workflows/branch-global-policy-qa.yml",
    ".github/workflows/branch-identity-wizard-qa.yml",
    ".github/workflows/branch-lease-renewal-ui-qa.yml",
    ".github/workflows/branch-local-activation-proof-qa.yml",
    ".github/workflows/branch-local-credential-qa.yml",
    ".github/workflows/branch-local-lease-renewal-qa.yml",
    ".github/workflows/branch-local-runtime-activation-qa.yml",
    ".github/workflows/branch-offline-lease-issuer-qa.yml",
    ".github/workflows/branch-offline-lease-ui-qa.yml",
    ".github/workflows/branch-outbox-confidentiality-qa.yml",
    ".github/workflows/branch-renewal-entry-ui-qa.yml",
    ".github/workflows/branch-runtime-barrier-qa.yml",
    ".github/workflows/branch-runtime-bootstrap-qa.yml",
    ".github/workflows/branch-runtime-receiver-qa.yml",
    ".github/workflows/branch-runtime-sender-qa.yml",
    ".github/workflows/branch-seed-export-ui-qa.yml",
    ".github/workflows/branch-seed-import-wizard-qa.yml",
    ".github/workflows/branch-sync-status-ui-qa.yml",
    ".github/workflows/branch-sync-worker-qa.yml",
    ".github/workflows/branch-transport-ci.yml",
    ".github/workflows/branch-windows-runtime-qa.yml",
    ".github/workflows/center-lease-receiver-qa.yml",
    ".github/workflows/central-credential-signing-qa.yml",
    ".github/workflows/cloud-setup-qa.yml",
    ".github/workflows/dialog-feedback-ui-qa.yml",
    ".github/workflows/distributed-security-ui-qa.yml",
    ".github/workflows/final-release-build-guard-qa.yml",
    ".github/workflows/final-ui-contract-preflight.yml",
    ".github/workflows/fresh-lan-certificate-qa.yml",
    ".github/workflows/global-policy-sync-ui-qa.yml",
    ".github/workflows/installer-current-attempt-source-qa.yml",
    ".github/workflows/installer-inno-event-fixture-qa.yml",
    ".github/workflows/installer-log-isolation-source.yml",
    ".github/workflows/installer-pinned-runtime-source-qa.yml",
    ".github/workflows/installer-source-inventory-qa.yml",
    ".github/workflows/local-acceptance-wizard-qa.yml",
    ".github/workflows/native-branch-release-qa.yml",
    ".github/workflows/native-fresh-marker-qa.yml",
    ".github/workflows/native-local-activation-qa.yml",
    ".github/workflows/native-public-writer-qa.yml",
    ".github/workflows/native-release-renewal-integration-qa.yml",
    ".github/workflows/portal-session-revocation-qa.yml",
    ".github/workflows/staged-branch-credential-grant-qa.yml"
])
PREVIOUS_ARTIFACTS={
    17890437626:('mrasim-offline-web-v2-private-qa',1195581623,'59d2243d44b8602d5532c704eafbf8082f3b78322ed19916c010442762b25b66'),
    17890900011:('MRASIM-Verified-Delivery',730,'4315b832972e823c52585ab48046d3d3145b59a6991be2fa12511e5984c67106')
}
def branch(ref): return ref.removeprefix('refs/heads/')
def validate_source(parent,paths,blobs):
    require(parent==BASE,'Corrected release must have exact Build41 parent')
    product={p for p in EXACT_FILES if p.startswith('src/')}
    require(len(paths)==len(product) and set(paths)==product,'Corrected product changed paths differ from reviewed source')
    require(blobs==EXACT_FILES,'Corrected source/regression blob differs from reviewed candidate')
def source_from_git():
    assert_tracked_worktree_clean()
    ancestry=subprocess.check_output(['git','rev-list','--parents','-n','1','HEAD'],text=True).split()
    require(len(ancestry)==2 and ancestry[1]==BASE,'Corrected release must be a direct child of Build41')
    paths=subprocess.check_output(['git','diff','--no-renames','--name-only','-z',BASE,'HEAD','--','src/']).decode('utf-8').split('\0')
    if paths and paths[-1]=='':paths.pop()
    blobs={}
    for p in EXACT_FILES:
        line=subprocess.check_output(['git','ls-tree','HEAD','--',p],text=True).strip()
        m=re.fullmatch(r'100644 blob ([a-f0-9]{40})\t'+re.escape(p),line)
        require(m is not None,'Incorrect corrected source blob mode/path')
        blobs[p]=m.group(1)
    return ancestry[1],paths,blobs
def validate_previous(old,old_ref,artifacts):
    require(old_ref.get('object',{}).get('sha')==BASE,'Original Build41 release ref changed')
    fields={'id':OLD_RUN,'run_number':41,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(OLD_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
    require(all(old.get(k)==v for k,v in fields.items()),'Original Build41 delivery identity differs')
    require(set(artifacts)==set(PREVIOUS_ARTIFACTS),'Missing original delivery metadata')
    for id,(name,size,digest) in PREVIOUS_ARTIFACTS.items():
        a=artifacts[id];scope=a.get('workflow_run') or {}
        require(a.get('id')==id and a.get('name')==name and a.get('size_in_bytes')==size and a.get('digest')=='sha256:'+digest and a.get('expired') is False and scope.get('id')==OLD_RUN and scope.get('head_sha')==BASE and scope.get('head_branch')==branch(OLD_REF),'Original package/receipt evidence differs')
def validate_preflight(sha,history):
    rows=complete_list(history,'workflow_runs')
    require(len(rows)==len(PREFLIGHT_PATHS) and {r.get('path') for r in rows}==PREFLIGHT_PATHS,'Exact-head full engineering workflow inventory differs')
    seen=set()
    for r in rows:
        require(type(r.get('id')) is int and r['id'] not in seen,'Duplicate/missing preflight run id')
        seen.add(r['id'])
        fields={'head_sha':sha,'head_branch':PREFLIGHT,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
        require(all(r.get(k)==v for k,v in fields.items()),'Engineering preflight missing exact first-attempt success')
def validate_release(env,sha,tree,event,history,preflight):
    require(env.get('GITHUB_REPOSITORY')==REPOSITORY and env.get('GITHUB_REF')==REF and env.get('GITHUB_EVENT_NAME')=='push' and env.get('GITHUB_RUN_ATTEMPT')=='1','Corrected packaging restricted to authorized dedicated push first attempt')
    require(re.fullmatch(r'[a-f0-9]{40}',sha) and re.fullmatch(r'[a-f0-9]{40}',tree) and sha==env.get('GITHUB_SHA') and sha!=BASE,'Corrected immutable source identity differs')
    fields={'ref':REF,'before':BASE,'after':sha,'created':False,'deleted':False,'forced':False}
    require(all(event.get(k)==v and type(event.get(k)) is type(v) for k,v in fields.items()),'Corrected packaging requires one exact nonforce fast-forward')
    validate_preflight(sha,preflight)
    rows=complete_list(history,'workflow_runs')
    if not rows: raise LookupError('Current release push not yet visible')
    require(len(rows)==1,'Corrected release already has workflow history; no retry')
    r=rows[0]
    expected={'id':int(env['GITHUB_RUN_ID']),'run_number':int(env['GITHUB_RUN_NUMBER']),'workflow_id':WORKFLOW_ID,'head_sha':sha,'head_branch':branch(REF),'event':'push','run_attempt':1}
    require(all(r.get(k)==v for k,v in expected.items()) and r.get('status') in ('queued','in_progress') and r.get('conclusion') is None and r['run_number']>41,'Corrected release history not the one live run')
def main(source_only=False):
    env=os.environ
    require(env.get('GITHUB_REPOSITORY')==REPOSITORY,'Wrong repository')
    validate_source(*source_from_git())
    headers={'Authorization':'Bearer '+env['MRASIM_RELEASE_ACTIONS_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Corrected-Release'}
    base='https://api.github.com/repos/'+REPOSITORY
    def request(path,query=None):
        url=base+path+('?' + urllib.parse.urlencode(query) if query else '')
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=20) as res: return json.load(res)
    validate_previous(request('/actions/runs/'+str(OLD_RUN)),request('/git/ref/heads/'+branch(OLD_REF)),{i:request('/actions/artifacts/'+str(i)) for i in PREVIOUS_ARTIFACTS})
    print('PASS exact reviewed corrected product and regression blobs; previous immutable Build41 delivery preserved')
    if source_only:
        require(env.get('GITHUB_REF')=='refs/heads/'+PREFLIGHT and env.get('GITHUB_EVENT_NAME')=='push','Source-only preflight scope differs')
        return
    sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],text=True).strip()
    with open(env['GITHUB_EVENT_PATH'],encoding='utf-8') as f:event=json.load(f)
    query={'event':'push','branch':PREFLIGHT,'head_sha':sha,'per_page':100}
    checks=request('/actions/runs',query)
    for n in range(6):
        history=request('/actions/workflows/offline-web-v2-qa.yml/runs',{'event':'push','branch':branch(REF),'per_page':100})
        try:
            validate_release(env,sha,tree,event,history,checks)
            print('Approved all '+str(len(PREFLIGHT_PATHS))+' exact-head completed engineering workflows and one newly authorized corrected release')
            return
        except LookupError:
            if n==5:raise
            time.sleep(5)

if __name__=='__main__':
    try:main('--source-only' in sys.argv)
    except Exception as exc:
        print('Corrected final release guard failed: '+type(exc).__name__+': '+str(exc),file=sys.stderr);sys.exit(1)
