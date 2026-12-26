"""Read-only exact failed run proof and direct corrective child validation.
Executed by the engineering-only guard workflow, never by a package trigger.
"""
import os, re, json, urllib.request, urllib.parse
from release_build_guard import FAILED_RUN_ID, verify_failed_run, read_official_artifacts, recovery_source_from_git, verify_recovery_source
def main():
    repo=os.environ['GITHUB_REPOSITORY']
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+',repo):
        raise ValueError('Invalid repository')
    hdr={'Authorization':'Bearer '+os.environ['MRASIM_RELEASE_ACTIONS_TOKEN'],
         'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Recovery-Preflight'}
    base='https://api.github.com/repos/'+repo
    run='/actions/runs/'+str(FAILED_RUN_ID)
    def read(path,query=None):
        url=base+path+('?' + urllib.parse.urlencode(query) if query else '')
        with urllib.request.urlopen(urllib.request.Request(url,headers=hdr),timeout=15) as response:
            return json.load(response)
    verify_failed_run(read(run),read(run+'/attempts/1/jobs',{'per_page':100}),read_official_artifacts(read,diagnostics=True))
    print('PASS official failed release 51887353062 exact Windows construction skipped and four diagnostic artifacts only; no delivery')
    verify_recovery_source(*recovery_source_from_git())
    print('PASS exact corrective child allowlist, manifest digests, and online installer BOM-only bytes')
if __name__=='__main__':main()
