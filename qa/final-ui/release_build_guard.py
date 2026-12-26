"""Controlled, single-attempt immutable release package gate. No package operation here."""
from __future__ import annotations
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request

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

def main():
    env = os.environ
    repo=env['GITHUB_REPOSITORY']
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        raise ValueError('Invalid repository')
    commit = subprocess.check_output(['git','rev-parse','HEAD'], text=True).strip()
    tree = subprocess.check_output(['git','rev-parse','HEAD^{tree}'], text=True).strip()
    with open(env['GITHUB_EVENT_PATH'],encoding='utf-8') as f: event=json.load(f)
    query=urllib.parse.urlencode({'branch':RELEASE_REF.removeprefix('refs/heads/'),'event':'push','head_sha':commit,'per_page':100})
    url='https://api.github.com/repos/'+repo+'/actions/workflows/offline-web-v2-qa.yml/runs?'+query
    headers={'Authorization':'Bearer '+env['MRASIM_RELEASE_ACTIONS_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Release-Pin'}
    for attempt in range(6):
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers), timeout=15) as res:
            history=json.load(res)
        try:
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
