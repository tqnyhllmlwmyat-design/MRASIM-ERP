"""One newly authorized native runtime corrected installer. All historical guards unchanged."""
from __future__ import annotations
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from release_build_guard import require, complete_list, assert_tracked_worktree_clean
import corrected_release_build_guard as build42_guard

REPOSITORY='tqnyhllmlwmyat-design/MRASIM-ERP'
BASE='67c2b9b22f35f53a7c5493754dad8ca3031c77de'
OLD_REF='refs/heads/release/mrasim-corrected-final'
REF='refs/heads/release/mrasim-native-runtime-final'
PREFLIGHT='qa/installer-native-runtime-final-preflight'
WORKFLOW_ID=452408998
OLD_RUN=51931417077
EXACT_FILES={
    "qa/test-branch-sync-worker.py": "2af029cb9116182032e0cf3bc3564d729cd86691",
    "qa/test-corrected-preparation-pinned.ps1": "bce0408243fde532178209261858dfe4147d3925",
    "qa/test-native-module-boundary-child.ps1": "170e900391e9fe9556d2f5c3cb0492068b533d38",
    "qa/test-native-module-boundary.ps1": "003aeba481ef8512a4eb7f6c4b5d7b57be5870de",
    "qa/test-native-module-wizard-overlay.ps1": "3d08604ca6d47b667547134a1ef0a58181dbe6d9",
    "qa/test-native-shell-startinfo.cs": "30f0542896c42cd981a186c951e7d98f0dc03b18",
    "qa/test-native-source-wizard.ps1": "0320a4349a9b3e6ee2f2bde7b57b5ad10c0ad4e2",
    "src/deployment/windows/Branch-Renewal-Actions.ps1": "c5776d5a6d17e3f55a913838ecc8840ac44a2743",
    "src/deployment/windows/Branch-Sync-Worker.ps1": "a2c6858dcb572e2c757666195fe230024c618294",
    "src/deployment/windows/Complete-Setup.ps1": "ec3fc94b97af58415d6980ab6d3351bbba4781df",
    "src/deployment/windows/DesktopHost.cs": "714b61302412eaec570ec727f697ca814eec5485",
    "src/deployment/windows/Discovery.ps1": "b1b53c2262e099c7f1cf7040e40bdf6231c301a7",
    "src/deployment/windows/Ensure-LocalCertificate.ps1": "9b11674c6266bd6fdb8d17fb79b3a49676f9f9fd",
    "src/deployment/windows/Export-Android.ps1": "25c90e2318b0401b51fca4011f62f23d58a07863",
    "src/deployment/windows/First-Run.ps1": "299cc64344de2639623e0cfbabb1c1ed92c76db6",
    "src/deployment/windows/Installer-Source-Inventory.json": "03d583aa8553032e4d1fe4078392dcc3401744cc",
    "src/deployment/windows/InstallerHost.cs": "11e04522b49bf50fa15669ab409cfba5699bc341",
    "src/deployment/windows/Invoke-Provision.ps1": "6d4ea445e67336471808c0eec44e6f15f3226b33",
    "src/deployment/windows/Launch.ps1": "7e4243cd57953438e528bbadd4e9059389448291",
    "src/deployment/windows/Local-Backup.ps1": "5a53ef9f43ca368293255f14be58413c465f0ca8",
    "src/deployment/windows/Management-Bridge.ps1": "a2ed7a62affd1f7420c658fed04be7dac49e573f",
    "src/deployment/windows/Prepare-Offline.ps1": "813c576336f5b492dd5cc9619a098ef3d0206ce7",
    "src/deployment/windows/Provision-Runtime.ps1": "225c2016eb3ce4e3b392918eef8940676d9da070",
    "src/deployment/windows/Renew-BranchLease.ps1": "75f4f640e282e0014afae85429dabfd7428e8fdd",
    "src/deployment/windows/Restore-NewServer.ps1": "afdec93b114c7506f4b3747b1bc4651fcad2d62a",
    "src/deployment/windows/Runtime-NativePowerShell.ps1": "cf3187beca62fa139e3cfff7294132ff96352835",
    "src/deployment/windows/Scheduled-Backup.ps1": "9a7ef05c39ee97fb4bb2202a4b281e32bba165ac",
    "src/deployment/windows/Server.ps1": "a0163b8c6fc14003a04ae117658c35ad28718fd5",
    "src/deployment/windows/Setup-Bridge.ps1": "d9a164069fca63309c6b69ccbfe6b4c6366ff71f",
    "src/deployment/windows/Stage-InstallerSource.ps1": "26034f55e9a91169b839f4fee76ef00b3d8650a8",
    "src/deployment/windows/Startup-Splash.ps1": "e7fecd2000981c01662d2f0d770e1ee242da306d",
    "src/deployment/windows/Stop-ManagedServer.ps1": "c8964aa7c8056ec731ae120befc44b4724f252a8"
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
    ".github/workflows/native-module-boundary-source-qa.yml",
    ".github/workflows/native-module-wizard-overlay-qa.yml",
    ".github/workflows/native-public-writer-qa.yml",
    ".github/workflows/native-release-renewal-integration-qa.yml",
    ".github/workflows/portal-session-revocation-qa.yml",
    ".github/workflows/staged-branch-credential-grant-qa.yml"
])
PREVIOUS_ARTIFACTS={
    17905678207:('mrasim-offline-web-v2-private-qa',1195530699,'cfb37a7352bfd136890114fe25aff88cea871b63d2a020413afa7180bda2cb11'),
    17906138554:('MRASIM-Verified-Delivery',730,'bfa0351ce116155fa563c605192245818b2321b824d4587be7edadb5fa8b2461')
}
def branch(ref): return ref.removeprefix('refs/heads/')
def validate_source(parent,paths,blobs):
    require(parent==BASE,'Corrected release must have exact Build42 parent')
    product={p for p in EXACT_FILES if p.startswith('src/')}
    require(len(paths)==len(product) and set(paths)==product,'Corrected product changed paths differ from reviewed source')
    require(blobs==EXACT_FILES,'Corrected source/regression blob differs from reviewed candidate')
def source_from_git():
    assert_tracked_worktree_clean()
    ancestry=subprocess.check_output(['git','rev-list','--parents','-n','1','HEAD'],text=True).split()
    require(len(ancestry)==2 and ancestry[1]==BASE,'Corrected release must be a direct child of Build42')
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
    require(old_ref.get('object',{}).get('sha')==BASE,'Original Build42 release ref changed')
    fields={'id':OLD_RUN,'run_number':42,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(OLD_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
    require(all(old.get(k)==v for k,v in fields.items()),'Original Build42 delivery identity differs')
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
    require(all(r.get(k)==v for k,v in expected.items()) and r.get('status') in ('queued','in_progress') and r.get('conclusion') is None and r['run_number']>42,'Corrected release history not the one live run')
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
    build42_guard.validate_previous(request('/actions/runs/'+str(build42_guard.OLD_RUN)),request('/git/ref/heads/'+build42_guard.branch(build42_guard.OLD_REF)),{i:request('/actions/artifacts/'+str(i)) for i in build42_guard.PREVIOUS_ARTIFACTS})
    print('PASS exact reviewed corrected product and regression blobs; both previous immutable Build41 and Build42 deliveries preserved')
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
