"""Controlled, single-attempt immutable release package gate. No package operation here."""
from __future__ import annotations
import hashlib, json, os, re, subprocess, sys, time, urllib.parse, urllib.request

RELEASE_REF = 'refs/heads/release/mrasim-independent-final'
RELEASE_ANCHOR = '44c41b3a5895b6261536269cc552e59671a39454'
SHA = re.compile(r'^[a-f0-9]{40}$')

def verify(env, checkout_sha, checkout_tree, event, runs):
    if env.get('GITHUB_REF') != RELEASE_REF:
        raise ValueError('Not the dedicated final release ref')
    if env.get('GITHUB_EVENT_NAME') != 'push' or env.get('GITHUB_RUN_ATTEMPT') != '1':
        raise ValueError('Final packaging requires a first-attempt controlled push')
    approved = env.get('GITHUB_SHA', '')
    if not SHA.fullmatch(approved) or not SHA.fullmatch(checkout_tree) or approved != checkout_sha:
        raise ValueError('Final release checkout differs from immutable push pin')
    if event.get('ref') != RELEASE_REF or event.get('before') != RELEASE_ANCHOR or event.get('after') != approved or event.get('created') is not False or event.get('deleted') is not False or event.get('forced') is not False:
        raise ValueError('Release must be one non-forced fast-forward from the pinned Build39 anchor')
    current_id = int(env['GITHUB_RUN_ID'])
    current_number = int(env['GITHUB_RUN_NUMBER'])
    if type(runs.get('total_count')) is not int or type(runs.get('workflow_runs')) is not list:
        raise ValueError('Missing workflow history')
    if runs['total_count'] != len(runs['workflow_runs']):
        raise ValueError('Incomplete workflow history; do not package')
    seen = False
    for run in runs['workflow_runs']:
        if run.get('head_sha') != approved or run.get('head_branch') != RELEASE_REF.removeprefix('refs/heads/') or run.get('event') != 'push':
            raise ValueError('Workflow history is not exact release scope')
        if type(run.get('id')) is not int or type(run.get('run_number')) is not int:
            raise ValueError('Invalid workflow history identity')
        if run['id'] == current_id and run['run_number'] == current_number:
            if seen:
                raise ValueError('Duplicate current run in workflow history')
            seen = True
        elif run['run_number'] <= current_number:
            raise ValueError('This exact source already has a prior release push; no duplicate build')
    if not seen:
        raise LookupError('Current push not yet visible in workflow history')
    return True


# One exceptional corrective push, after a known failed pre-construction run.
RECOVERY_PREDECESSOR = '922e8a6a835cc73aeccb7605ce6eac4bc215515a'
FAILED_RUN_ID = 51887353062
FAILED_RUN_NUMBER = 40
FAILED_WORKFLOW_ID = 452408998
FAILED_WINDOWS_JOB_ID = 160421729700
RECOVERY_MANIFEST = 'qa/final-ui/recovery_source_manifest.json'
RECOVERY_ONLINE = 'src/deployment/windows/setup-online.iss'
# Independent allowlist, not derived from the self-declared manifest.
RECOVERY_FILES = frozenset({
    RECOVERY_MANIFEST, RECOVERY_ONLINE,
    '.github/workflows/offline-web-v2-qa.yml',
    '.github/workflows/installer-source-inventory-qa.yml',
    '.github/workflows/final-release-build-guard-qa.yml',
    'qa/final-ui/release_build_guard.py',
    'qa/final-ui/test_release_recovery_guard.py',
    'qa/final-ui/recovery_official_preflight.py',
    'qa/test-windows-script-encoding.ps1',
    'qa/test-windows-script-encoding-regression.ps1',
})
FAILED_JOBS = {
    160420525992: ('wizard-ui','success'),
    160420777059: ('api-acceptance / api-regressions','success'),
    160421108767: ('cloud-acceptance / cloud','success'),
    160421392344: ('branch-acceptance / independent-mysql','success'),
    FAILED_WINDOWS_JOB_ID: ('windows','failure'),
    160421852227: ('record-updated-installer','skipped'),
    160421852725: ('record-ui-only-rebuilt','skipped'),
    160421852731: ('delivery-verification','skipped'),
    160421852909: ('android-identity-runtime','skipped'),
}
FAILED_ARTIFACTS = {
    17888775354: ('branch-transport-qa',2758,'44f1c5ed9e047790face5052c6aa5bba9197d7da567fa3393cc9fb9e1e75912f'),
    17888422394: ('mrasim-api-security-qa',3949,'52f44e2e6d0249d404647bf3d5040b538d9561472be9a01b678261fbc1a1e930'),
    17888415938: ('mrasim-desktop-ui-review',386814,'cdaffe0560612eab6425b953ad7105ba00beb64f7aca3580100e5e68a05d8a10'),
    17888216784: ('mrasim-cloud-setup-qa',672,'1b6f587ab9eafbf461a7dc7d69804a0c6fc44c3ca802154850568524491fa453'),
}
def require(condition, message):
    if not condition:
        raise ValueError(message)

def complete_list(obj, key):
    require(type(obj.get('total_count')) is int and type(obj.get(key)) is list
            and obj['total_count'] == len(obj[key]), 'Incomplete official '+key+' metadata')
    return obj[key]

def recovery_run_fields(run, sha, run_id, number):
    expected={'id':run_id,'run_number':number,'workflow_id':FAILED_WORKFLOW_ID,
              'head_sha':sha,'head_branch':RELEASE_REF.removeprefix('refs/heads/'),
              'event':'push','run_attempt':1}
    require(all(run.get(k)==v for k,v in expected.items()), 'Unexpected exact recovery run identity')

def verify_failed_run(old_run, jobs, artifacts):
    recovery_run_fields(old_run,RECOVERY_PREDECESSOR,FAILED_RUN_ID,FAILED_RUN_NUMBER)
    require(old_run.get('status')=='completed' and old_run.get('conclusion')=='failure',
            'Prior release run is not the pinned failed run')
    rows=complete_list(jobs,'jobs')
    require(len(rows)==len(FAILED_JOBS) and {j.get('id') for j in rows}==set(FAILED_JOBS),
            'Unexpected prior release job inventory')
    for job in rows:
        expected=FAILED_JOBS[job['id']]
        require((job.get('name'),job.get('conclusion'))==expected and job.get('status')=='completed',
                'Prior release job result differs')
        require(job.get('run_id',FAILED_RUN_ID)==FAILED_RUN_ID and
                job.get('run_attempt',1)==1 and job.get('head_sha',RECOVERY_PREDECESSOR)==RECOVERY_PREDECESSOR,
                'Prior release job scope differs')
    win=next(j for j in rows if j['id']==FAILED_WINDOWS_JOB_ID)
    steps=win.get('steps')
    require(type(steps) is list and all(type(s.get('number')) is int for s in steps)
            and len({s['number'] for s in steps})==len(steps), 'Missing or duplicate prior Windows steps')
    by_number={s['number']:s for s in steps}
    gate=by_number.get(5,{})
    require(gate.get('name')=='Reject invalid encoding and syntax in every tracked Windows script'
            and gate.get('status')=='completed' and gate.get('conclusion')=='failure',
            'Prior release did not fail at the exact pre-construction encoding gate')
    construct=by_number.get(18,{})
    require(construct.get('name')=='Build and test Windows offline package'
            and construct.get('status')=='completed' and construct.get('conclusion')=='skipped',
            'Prior installer construction was not proven skipped')
    require(by_number.get(17,{}).get('name')=='Recheck controlled release pin before entering installer construction'
            and by_number.get(19,{}).get('name')=='Verify Windows visual evidence'
            and all(by_number.get(n,{}).get('status')=='completed' and
                    by_number.get(n,{}).get('conclusion')=='skipped' for n in range(6,20)),
            'Prior post-gate Windows execution was not all skipped')
    # All official artifacts are these four exact diagnostics. Any additional,
    # changed, expired, missing, or installer-named artifact is ambiguous.
    rows=complete_list(artifacts,'artifacts')
    require(len(rows)==len(FAILED_ARTIFACTS) and {a.get('id') for a in rows}==set(FAILED_ARTIFACTS),
            'Prior release artifacts are not the exact diagnostic-only inventory')
    for a in rows:
        name,size,digest=FAILED_ARTIFACTS[a['id']]
        scope=a.get('workflow_run') or {}
        require(a.get('name')==name and a.get('size_in_bytes')==size and
                a.get('digest')=='sha256:'+digest and a.get('expired') is False and
                scope.get('id')==FAILED_RUN_ID and scope.get('head_sha')==RECOVERY_PREDECESSOR and
                scope.get('head_branch')==RELEASE_REF.removeprefix('refs/heads/'),
                'Prior diagnostic artifact scope/content digest changed')


def read_official_artifacts(request, diagnostics=False):
    # The run-scoped list establishes membership; individual official metadata
    # independently supplies each exact digest and run scope if the list omits
    # optional nested workflow_run fields. Never infer identity from filename.
    listing=request('/actions/runs/'+str(FAILED_RUN_ID)+'/artifacts',{'per_page':100})
    rows=complete_list(listing,'artifacts')
    require(len(rows)==len(FAILED_ARTIFACTS) and {a.get('id') for a in rows}==set(FAILED_ARTIFACTS),
            'Prior release artifact membership differs')
    verified=[]
    for listed in rows:
        detail=request('/actions/artifacts/'+str(listed['id']))
        fields=('id','name','size_in_bytes','digest','expired')
        if diagnostics:
            print('Official diagnostic artifact metadata: '+json.dumps(
                {'listed':{k:listed.get(k) for k in (*fields,'workflow_run')},
                 'detail':{k:detail.get(k) for k in (*fields,'workflow_run')}},sort_keys=True))
        require(all(detail.get(k) is not None for k in fields)
                and all(listed.get(k) in (None,detail[k]) for k in fields)
                and listed.get('id')==detail['id'],'Official artifact list and details differ')
        scopes=[x['workflow_run'] for x in (listed,detail) if isinstance(x.get('workflow_run'),dict)]
        require(bool(scopes) and all(scope.get('id')==FAILED_RUN_ID and
                scope.get('head_sha')==RECOVERY_PREDECESSOR and
                scope.get('head_branch')==RELEASE_REF.removeprefix('refs/heads/') for scope in scopes),
                'Official artifact details lack exact failed-run scope')
        verified.append({**detail,'workflow_run':scopes[0]})
    return {'total_count':len(verified),'artifacts':verified}

def strict_manifest(raw):
    def unique(items):
        result={}
        for key,value in items:
            require(key not in result,'Duplicate recovery manifest key')
            result[key]=value
        return result
    return json.loads(raw.decode('utf-8'),object_pairs_hook=unique)

def verify_recovery_source(parent, changed, manifest, file_bytes, old_online):
    require(parent==RECOVERY_PREDECESSOR,'Recovery must be a direct child of pinned failed source')
    require(len(changed)==len(RECOVERY_FILES) and set(changed)==RECOVERY_FILES,
            'Recovery changed paths differ from independent allowlist')
    require(type(manifest) is dict and set(manifest)=={'v','purpose','predecessor','failed_run_id','failed_windows_job_id','files'}
            and manifest['v']==1 and manifest['purpose']=='MRASIM_PRECONSTRUCTION_ENCODING_RECOVERY'
            and manifest['predecessor']==RECOVERY_PREDECESSOR and manifest['failed_run_id']==FAILED_RUN_ID
            and manifest['failed_windows_job_id']==FAILED_WINDOWS_JOB_ID,
            'Recovery source manifest identity differs')
    expected=RECOVERY_FILES-{RECOVERY_MANIFEST}
    hashes=manifest['files']
    require(type(hashes) is dict and set(hashes)==expected and set(file_bytes)==expected,
            'Recovery manifest file set differs from independent allowlist')
    for path in expected:
        require(isinstance(file_bytes[path],bytes) and isinstance(hashes[path],str) and
                re.fullmatch(r'[a-f0-9]{64}',hashes[path]) is not None and
                hashlib.sha256(file_bytes[path]).hexdigest()==hashes[path],
                'Recovery source file digest mismatch')
    require(isinstance(old_online,bytes) and not old_online.startswith(b'\xef\xbb\xbf') and
            file_bytes[RECOVERY_ONLINE]==b'\xef\xbb\xbf'+old_online and
            any(ord(ch)>127 for ch in old_online.decode('utf-8','strict')),
            'Online installer script must be exactly the old UTF-8 bytes plus one BOM')

def verify_recovery(env, checkout_sha, checkout_tree, event, runs, old_run, jobs, artifacts,
                    parent, changed, manifest, file_bytes, old_online):
    require(env.get('GITHUB_REF')==RELEASE_REF and env.get('GITHUB_EVENT_NAME')=='push'
            and env.get('GITHUB_RUN_ATTEMPT')=='1','Recovery requires first-attempt dedicated release push')
    approved=env.get('GITHUB_SHA','')
    require(SHA.fullmatch(approved) is not None and SHA.fullmatch(checkout_tree) is not None and
            approved==checkout_sha and approved!=RECOVERY_PREDECESSOR,'Recovery immutable source pin mismatch')
    require(event.get('ref')==RELEASE_REF and event.get('before')==RECOVERY_PREDECESSOR
            and event.get('after')==approved and event.get('created') is False
            and event.get('deleted') is False and event.get('forced') is False,
            'Recovery requires one nonforced next push from pinned failed release')
    verify_recovery_source(parent,changed,manifest,file_bytes,old_online)
    verify_failed_run(old_run,jobs,artifacts)
    current_id=int(env['GITHUB_RUN_ID']);current_number=int(env['GITHUB_RUN_NUMBER'])
    rows=complete_list(runs,'workflow_runs')
    old=[r for r in rows if r.get('id')==FAILED_RUN_ID]
    current=[r for r in rows if r.get('id')==current_id]
    require(len(old)==1 and len(current)<=1 and current_id!=FAILED_RUN_ID
            and current_number>FAILED_RUN_NUMBER,'Recovery run history identity differs')
    recovery_run_fields(old[0],RECOVERY_PREDECESSOR,FAILED_RUN_ID,FAILED_RUN_NUMBER)
    require(old[0].get('status')=='completed' and old[0].get('conclusion')=='failure',
            'Pinned failed run history differs')
    if len(rows)==1 and not current:
        raise LookupError('Current corrective push not yet visible in release history')
    require(len(rows)==2 and len(current)==1,'Additional release workflow history: no further recovery')
    recovery_run_fields(current[0],approved,current_id,current_number)
    require(current[0].get('status') in ('queued','in_progress') and current[0].get('conclusion') is None,
            'Corrective run is not the live first attempt')
    return True

def assert_tracked_worktree_clean(cwd=None):
    # Ignore untracked runtime/report outputs, but never package a tracked
    # working-tree/index change that is absent from the approved commit.
    status=subprocess.run(['git','diff','--quiet','HEAD','--'],cwd=cwd,check=False).returncode
    require(status==0,'Tracked working tree differs from approved HEAD')

def git_changed_paths(parent, cwd=None):
    # Disabling rename detection ensures both removed and added paths are
    # represented. A rename into an allowed path cannot hide a removal.
    raw=subprocess.check_output(['git','diff','--no-renames','--name-only','-z',parent,'HEAD'],cwd=cwd).decode('utf-8')
    paths=raw.split('\0')
    if paths and paths[-1]=='':paths.pop()
    return paths

def recovery_source_from_git():
    assert_tracked_worktree_clean()
    ancestry=subprocess.check_output(['git','rev-list','--parents','-n','1','HEAD'],text=True).split()
    require(len(ancestry)==2 and ancestry[1]==RECOVERY_PREDECESSOR,'Recovery requires exact single commit parent')
    changed=git_changed_paths(RECOVERY_PREDECESSOR)
    require(len(changed)==len(RECOVERY_FILES) and set(changed)==RECOVERY_FILES,'Recovery path allowlist rejected')
    values={}
    for path in RECOVERY_FILES:
        entry=subprocess.check_output(['git','ls-tree','HEAD','--',path],text=True).strip()
        require(entry.startswith('100644 blob ') and entry.endswith('\t'+path),'Recovery file mode/type differs')
        values[path]=subprocess.check_output(['git','show','HEAD:'+path])
    manifest=strict_manifest(values.pop(RECOVERY_MANIFEST))
    old_online=subprocess.check_output(['git','show',RECOVERY_PREDECESSOR+':'+RECOVERY_ONLINE])
    return ancestry[1],changed,manifest,values,old_online

def main():
    env = os.environ
    repo=env['GITHUB_REPOSITORY']
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        raise ValueError('Invalid repository')
    commit = subprocess.check_output(['git','rev-parse','HEAD'], text=True).strip()
    tree = subprocess.check_output(['git','rev-parse','HEAD^{tree}'], text=True).strip()
    assert_tracked_worktree_clean()
    with open(env['GITHUB_EVENT_PATH'],encoding='utf-8') as f: event=json.load(f)
    headers={'Authorization':'Bearer '+env['MRASIM_RELEASE_ACTIONS_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Release-Pin'}
    base='https://api.github.com/repos/'+repo
    def request(path,query=None):
        url=base+path+('?' + urllib.parse.urlencode(query) if query else '')
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=15) as res:
            return json.load(res)
    recovery=event.get('before')==RECOVERY_PREDECESSOR
    query={'branch':RELEASE_REF.removeprefix('refs/heads/'),'event':'push','per_page':100}
    if recovery:
        source=recovery_source_from_git()
        old_run=request('/actions/runs/'+str(FAILED_RUN_ID))
        jobs=request('/actions/runs/'+str(FAILED_RUN_ID)+'/attempts/1/jobs',{'per_page':100})
        artifacts=read_official_artifacts(request)
    else:
        query['head_sha']=commit
    for attempt in range(6):
        history=request('/actions/workflows/offline-web-v2-qa.yml/runs',query)
        try:
            if recovery:
                verify_recovery(env,commit,tree,event,history,old_run,jobs,artifacts,*source)
                print('Approved exact corrective source: old construction skipped, four diagnostic artifacts only, one first-attempt recovery')
            else:
                verify(env,commit,tree,event,history)
                print('Approved exact immutable release commit/tree and first controlled push')
            return
        except LookupError:
            if attempt == 5: raise
            time.sleep(5)

if __name__ == '__main__':
    try: main()
    except Exception as exc:
        print('Final release guard failed: '+type(exc).__name__+': '+str(exc),file=sys.stderr)
        sys.exit(1)
