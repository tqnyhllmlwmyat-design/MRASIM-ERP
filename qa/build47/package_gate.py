"""Fail closed before a private Build 47 offline installer is constructed.

The previous upstream run proved unaffected groups. The independent run proves
changed browser lanes. The current commit must pass native preflight. Do not use
this evidence chain after additional product changes; run full QA instead.
"""
import json, os, re, subprocess, urllib.request

REPO='tqnyhllmlwmyat-design/MRASIM-ERP'
BRANCH='qa/build47-pre-exe-independent-fix'
WORKFLOW='.github/workflows/build47-modular-sql-qa.yml'
BASE_SHA='c78c5538e9c775faa67dfefcdf846755b49fdee4'
UI_SHA='11dc954be8caddbfea52cc95a759fa6b6619cd73'
BASE_RUN=52381542949
UI_RUN=52384223278
WINDOWS='Windows native source and Android signing pre-EXE'
APPROVED_NATIVE_SHA='2a060975c6a82b2bd9396c55d80b8d2385b37c4c'
APPROVED_NATIVE_RUN='52387800297'
TRIGGER_ONLY_CHANGES={WORKFLOW,'qa/build47/package_gate.py','qa/build47/test_package_gate.py','BUILD47_INTEGRATION_STATUS.md','BUILD47_LOCAL_CHECKPOINT_MANIFEST.json'}
UI_GROUPS={'php-lint','js-csp','wizard-ui',*(f'Live {g} QA ({d})' for g in ('desktop','mobile') for d in ('mysql','sqlite'))}
BASE_GROUPS={'sqlite-schema','original-api-security / api-regressions','original-cloud-setup / cloud','original-branch-transport / independent-mysql',*(f'Pinned Build 46 upgrade ({d})' for d in ('mysql','sqlite')),*(f'Live {g} QA ({d})' for g in ('api','crm','booking','operations','finance','maintenance','schema') for d in ('mysql','sqlite'))}
UI_CHANGES={WORKFLOW,'BUILD47_INTEGRATION_STATUS.md','BUILD47_LOCAL_CHECKPOINT_MANIFEST.json','qa/build47/ui_qa.py','qa/build47/wizard_ui_qa.py','src/deployment/windows/Installer-Source-Inventory.json','src/public/js/shared.js','src/public/modular/css/mrasim-mobile-nav.css'}
PREP_CHANGES={WORKFLOW,'.github/workflows/offline-web-v2-qa.yml','BUILD47_INTEGRATION_STATUS.md','BUILD47_LOCAL_CHECKPOINT_MANIFEST.json','qa/build47/windows_pre_exe.ps1','qa/build47/package_gate.py','qa/build47/test_package_gate.py','src/deployment/windows/Test-Windows.ps1'}

def require(condition,message):
    if not condition: raise RuntimeError(message)

def verify_run(run,jobs,sha,branch,required,complete=True):
    require(run.get('head_sha')==sha,'Wrong source revision')
    require(run.get('head_branch')==branch,'Wrong source branch')
    require((run.get('path') or '').split('@')[0]==WORKFLOW,'Wrong workflow')
    if complete: require(run.get('status')=='completed','Preflight still running')
    byname={job['name']:job for job in jobs}
    missing=sorted(name for name in required if byname.get(name,{}).get('conclusion')!='success')
    require(not missing,'Required jobs missing or unsuccessful: '+', '.join(missing))

def changed_paths(before,after):
    subprocess.run(['git','merge-base','--is-ancestor',before,after],check=True)
    return set(subprocess.check_output(['git','diff','--name-only',before,after],text=True).splitlines())

def verify_trigger_only(changes):
    require(changes <= TRIGGER_ONLY_CHANGES,'Build trigger changes tested product or QA source')

def main():
    require(os.environ['GITHUB_REPOSITORY']==REPO,'Wrong repository')
    require(os.environ['GITHUB_REF']==f'refs/heads/{BRANCH}','Package gate is independent branch only')
    sha=os.environ['GITHUB_SHA']; require(re.fullmatch(r'[a-f0-9]{40}',sha),'Invalid source SHA')
    require(subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()==sha,'Checkout does not match source')
    run_id=os.environ['VERIFIED_WINDOWS_RUN'];require(run_id.isdecimal(),'Provide a completed native preflight Run ID')
    native_sha=sha
    if os.environ.get('MRASIM_APPROVED_PUSH')=='1':
        require(os.environ.get('GITHUB_EVENT_NAME')=='push','Push approval used on wrong event')
        require(run_id==APPROVED_NATIVE_RUN,'Wrong approved native run')
        native_sha=APPROVED_NATIVE_SHA
        # The user authorized this explicit trigger. No change to src/ or executable QA is allowed.
        require(subprocess.check_output(['git','rev-parse','HEAD^'],text=True).strip()==native_sha,'Build trigger must be direct child of verified source')
        verify_trigger_only(changed_paths(native_sha,sha))
        require(subprocess.check_output(['git','rev-parse',native_sha+':src'],text=True).strip()==subprocess.check_output(['git','rev-parse','HEAD:src'],text=True).strip(),'Product source tree changed after acceptance')
    token=os.environ['MRASIM_RELEASE_ACTIONS_TOKEN']
    def get(path):
        req=urllib.request.Request(f'https://api.github.com/repos/{REPO}/actions/{path}',headers={'Accept':'application/vnd.github+json','Authorization':'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Build47-package-gate'})
        with urllib.request.urlopen(req,timeout=30) as response: return json.load(response)
    def evidence(number):
        return get(f'runs/{number}'),get(f'runs/{number}/jobs?per_page=100&filter=latest')['jobs']
    current,jobs=evidence(run_id)
    # A fresh complete all-groups run may replace the exact prior evidence chain.
    want=UI_GROUPS|BASE_GROUPS|{WINDOWS}
    if current.get('conclusion')=='success' and want <= {j['name'] for j in jobs if j.get('conclusion')=='success'}:
        verify_run(current,jobs,native_sha,BRANCH,want)
        print('PASS: all current source preflight groups succeeded')
    else:
        verify_run(current,jobs,native_sha,BRANCH,{WINDOWS})
        base,basejobs=evidence(BASE_RUN);ui,uijobs=evidence(UI_RUN)
        verify_run(base,basejobs,BASE_SHA,'release/mrasim-build47-modular-sql',BASE_GROUPS)
        verify_run(ui,uijobs,UI_SHA,BRANCH,UI_GROUPS,complete=False)
        require(changed_paths(BASE_SHA,UI_SHA)<=UI_CHANGES,'Independent UI fix has unexpected changes')
        require(changed_paths(UI_SHA,sha)<=PREP_CHANGES,'Product changes invalidate previous acceptance evidence; run all groups')
        print('PASS: exact baseline, independent UI and current native preflight evidence chain')
    print(f'Accepted source: {sha}; native preflight run: {run_id}; package remains private QA candidate')

if __name__=='__main__': main()
